/**
 * Independent, deterministic admission of a practice opponent.
 *
 * This module deliberately does not import the planner, the live room, or
 * training. It consumes a sealed experiment plan and terminal engine reports.
 * Keep the sealed plan outside training and never alter it after seeing games.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export type EvaluationSeat = 1 | 2;
export type SHA256 = string;
/** V4 evaluated models bind their allocator and residual schema in the
 * manifest itself. Older model/role descriptors do not have this field. */
export interface LegacyCorrectedV4Descriptor {
  version:'practice-legacy-corrected-intent-residual-v4';
  featureVersion:'practice-legacy-corrected-intent-v4';
  roleAllocation:'legacy';
  cap:number;
  artifactSplitManifestSha256:SHA256;
  selectionSplitManifestSha256?:SHA256;
}
export interface TargetAwareGenerationDescriptor {
  version:'practice-target-aware-generation-policy-v1';
  featureVersion:'practice-target-aware-generation-v1';
  roleAllocation:'legacy';combatGeneration:'target-aware-v1';
  artifactSplitManifestSha256:SHA256;designEvidenceSha256:SHA256;
  strategySha256:SHA256;candidatesSha256:SHA256;policySha256:SHA256;
}
export interface EvaluatedModel {
  id: string;
  fingerprint: SHA256;
  rulesVersion: string;
  legacyCorrectedV4?:LegacyCorrectedV4Descriptor;
  targetAwareGeneration?:TargetAwareGenerationDescriptor;
}
export interface EvaluatedRoster {
  id: string;
  fingerprint: SHA256;
  faction: string;
  detachment: string;
}
export interface EvaluationScenario {
  id: string;
  /** Parent game identifiers (including all ancestors of derived positions). */
  parentGameIds: readonly string[];
  rosters: readonly [EvaluatedRoster, EvaluatedRoster];
  mission: { id: string; fingerprint: SHA256 };
  layout: { id: string; fingerprint: SHA256 };
  /** Seed of the engine/random setup, not the policy's PRNG. */
  seed: number;
  /** Optional stratified setup seeds precommitted from the opening roll-offs only. */
  openingSeeds?: Readonly<Record<EvaluationSeat, number>>;
}
export interface EvaluationLineage {
  parentGameIds: readonly string[];
  /** Canonical roster-pair/mission/layout fingerprints, regardless of seed. */
  scenarioKeys: readonly SHA256[];
}
export interface EvaluationBudget {
  decisionMs: number;
  maxSimulationsPerDecision: number;
  maxDecisionsPerGame: number;
  maxGameMs: number;
}
export interface PilotScenario {
  scenarioKey: SHA256;
  parentGameIds: readonly string[];
  /** Four completed pilot assignments, grouped by original scenario. */
  gameScores: readonly [number, number, number, number];
  resultsFingerprint: SHA256;
}
export interface PilotSizing {
  pilotScenarios: number;
  scenarioMean: number;
  sampleStandardDeviation: number;
  sizingStandardDeviation: number;
  targetEffect: number;
  minimumScenarios: number;
  requiredScenarios: number;
  approxPower: 0.8;
  confidence: 0.95;
}
export interface AdmissionCriterion {
  /** Minimum detected effect = wins + 0.5 draws per game minus 0.5. */
  targetEffect: number;
  minimumScenarios: number;
  bootstrapSamples: number;
  bootstrapSeed: number;
  p95DecisionMs: number;
  maxFallbackRate: number;
}
export interface EvaluationManifestInput {
  id: string;
  rulesVersion: string;
  candidate: EvaluatedModel;
  incumbent: EvaluatedModel;
  budget: EvaluationBudget;
  scenarios: readonly EvaluationScenario[];
  trainingLineage: EvaluationLineage;
  validationLineage: EvaluationLineage;
  pilot: readonly PilotScenario[];
  criterion: AdmissionCriterion;
  /** Rule compatibility, observation secrecy, legal executor and full game
   * correctness evidence precommitted before closed evaluation. */
  correctnessEvidenceFingerprint: SHA256;
}
export interface EvaluationAssignment {
  id: string;
  scenarioId: string;
  scenarioKey: SHA256;
  seed: number;
  candidateSeat: EvaluationSeat;
  firstSeat: EvaluationSeat;
  candidateArmy: 0 | 1;
  /** Rosters in engine order, seat 1 then seat 2. */
  seatRosters: readonly [EvaluatedRoster, EvaluatedRoster];
  candidate: EvaluatedModel;
  incumbent: EvaluatedModel;
  budget: EvaluationBudget;
}
export interface EvaluationManifest extends EvaluationManifestInput {
  schema: 'techlab-closed-evaluation/v1';
  sizing: PilotSizing;
  assignments: readonly EvaluationAssignment[];
  fingerprint: SHA256;
}

export interface DecisionTiming {
  durationMs: number;
  simulations: number;
  fallback: boolean;
}
export interface EvaluationPlayerResult {
  model: EvaluatedModel;
  seat: EvaluationSeat;
  budget: EvaluationBudget;
  /** Engine-derived terminal scores. Explicit other VP include e.g. paint VP
   * if enabled by the scenario; total must equal the component sum. */
  primaryVp: number;
  secondaryVp: number;
  otherVp: number;
  totalVp: number;
  /** If the runner does not have an engine-audited metric, use null. */
  preventedScoringOpportunities: number | null;
  decisions: readonly DecisionTiming[];
  sentIllegalCommands: number;
  commandErrors: number;
}
export interface EvaluationGameResult {
  assignmentId: string;
  manifestFingerprint: SHA256;
  scenarioKey: SHA256;
  rulesVersion: string;
  seed: number;
  firstSeat: EvaluationSeat;
  candidateArmy: 0 | 1;
  status: 'completed' | 'stalled' | 'timeout' | 'error';
  /** Terminal match state from engine, not a policy's prediction. */
  engineFinished: boolean;
  elapsedMs: number;
  candidate: EvaluationPlayerResult;
  incumbent: EvaluationPlayerResult;
  error?: string;
  terminalStateFingerprint: SHA256;
  replayFile: string;
  replayFingerprint: SHA256;
  /** Set by the independent executor/replay adapter after exact replay and
   * verified digest. Never derive this flag from a policy's self-report. */
  replayVerified: boolean;
}
export interface HumanGameResult {
  participantAlias: string;
  /** Participant's self-reported experience or a documented rating. */
  experience: string;
  candidateModel: EvaluatedModel;
  rulesVersion: string;
  scenarioId: string;
  candidateSeat: EvaluationSeat;
  firstSeat: EvaluationSeat;
  candidateVp: number;
  humanVp: number;
  conditions: string;
  replayFingerprint: SHA256;
}
export interface OutcomeSummary {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Uncentered match score. */
  matchScore: number | null;
  meanVpDifference: number | null;
  meanCandidatePrimary: number | null;
  meanCandidateSecondary: number | null;
  meanIncumbentPrimary: number | null;
  meanIncumbentSecondary: number | null;
  meanCandidatePreventedScoring: number | null;
  meanIncumbentPreventedScoring: number | null;
}
export interface TimingSummary {
  decisions: number;
  p95Ms: number | null;
  averageMs: number | null;
  maxMs: number | null;
  fallbackDecisions: number;
  fallbackRate: number | null;
  totalSimulations: number;
}
export interface AdmissionIssue {
  code: string;
  /** Assignment id is preserved so an excluded match can be reproduced. */
  assignmentId?: string;
  detail: string;
}
export interface EvaluationReport {
  schema: 'techlab-closed-report/v1';
  manifestFingerprint: SHA256;
  resultsFingerprint: SHA256;
  verdict: 'promote' | 'inconclusive' | 'rejected' | 'invalid';
  scheduledGames: number;
  validCompletedGames: number;
  completedScenarios: number;
  summary: OutcomeSummary;
  /** Primary measure: mean paired scenario score minus 0.5. */
  advantage: number | null;
  confidence95: readonly [number, number] | null;
  candidateTiming: TimingSummary;
  incumbentTiming: TimingSummary;
  byArmy: Readonly<Record<string, OutcomeSummary>>;
  byFaction: Readonly<Record<string, OutcomeSummary>>;
  byDetachment: Readonly<Record<string, OutcomeSummary>>;
  diversity: { factions: readonly string[]; detachments: readonly string[]; rosterFingerprints: readonly SHA256[]; missionFingerprints: readonly SHA256[]; layoutFingerprints: readonly SHA256[] };
  byOpponentArmy: Readonly<Record<string, OutcomeSummary>>;
  byFirst: Readonly<Record<string, OutcomeSummary>>;
  bySeat: Readonly<Record<string, OutcomeSummary>>;
  byMission: Readonly<Record<string, OutcomeSummary>>;
  byLayout: Readonly<Record<string, OutcomeSummary>>;
  byMatchup: readonly { label: string; summary: OutcomeSummary }[];
  /** Candidate's worst matchups first; not removed from aggregate. */
  scenarioScores: readonly { scenarioId: string; scenarioKey: SHA256; advantage: number; meanVpDifference: number }[];
  issues: readonly AdmissionIssue[];
  fingerprint: SHA256;
}
const seats: readonly EvaluationSeat[] = [1, 2];
const opposite = (seat: EvaluationSeat): EvaluationSeat => seat === 1 ? 2 : 1;
const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
const averageOrNull = (values: readonly number[]): number | null => values.length ? mean(values) : null;
// Object keys are canonical; array order is meaningful unless explicitly sorted.
export function canonicalEvaluationJSON(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Non-finite value in evaluation artifact');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return '[' + value.map(canonicalEvaluationJSON).join(',') + ']';
  if (typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype)
    throw new Error('Evaluation artifact must be plain JSON');
  const o = value as Record<string, unknown>;
  return '{' + Object.keys(o).filter(key => o[key] !== undefined).sort()
    .map(key => JSON.stringify(key) + ':' + canonicalEvaluationJSON(o[key])).join(',') + '}';
}
export const evaluationFingerprint = (value: unknown): SHA256 =>
  createHash('sha256').update(canonicalEvaluationJSON(value)).digest('hex');
export const artifactFingerprint = (bytes: Uint8Array | string): SHA256 =>
  createHash('sha256').update(bytes).digest('hex');
const validHash = (hash: unknown): hash is SHA256 => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash);
const nonEmpty = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.trim() === s;
const finiteNonnegative = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const safeNonnegative = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const safePositive = (n: unknown): n is number => safeNonnegative(n) && n > 0;
function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const nested of Object.values(value)) deepFreeze(nested);
    Object.freeze(value);
  }
  return value;
}
const immutableJSON = <T>(value: T): T => deepFreeze(JSON.parse(canonicalEvaluationJSON(value)) as T);
const same = (a: unknown, b: unknown): boolean => {
  try { return canonicalEvaluationJSON(a) === canonicalEvaluationJSON(b); }
  catch { return false; }
};
const lexical = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
function requireModel(model: EvaluatedModel, rulesVersion: string) {
  if (!nonEmpty(model.id) || !validHash(model.fingerprint) || model.rulesVersion !== rulesVersion)
    throw new Error('Model version/checksum is missing or incompatible');
  if(model.targetAwareGeneration!==undefined){
    const t=model.targetAwareGeneration;
    if(model.legacyCorrectedV4!==undefined||!t||typeof t!=='object'||Array.isArray(t)||
      Object.keys(t).sort().join(',')!=='artifactSplitManifestSha256,candidatesSha256,combatGeneration,designEvidenceSha256,featureVersion,policySha256,roleAllocation,strategySha256,version'||
      t.version!=='practice-target-aware-generation-policy-v1'||t.featureVersion!=='practice-target-aware-generation-v1'||
      t.roleAllocation!=='legacy'||t.combatGeneration!=='target-aware-v1'||
      ![t.artifactSplitManifestSha256,t.designEvidenceSha256,t.strategySha256,t.candidatesSha256,t.policySha256].every(validHash))
      throw Error('Invalid deterministic target-aware generation manifest descriptor');
  }
  if(model.legacyCorrectedV4!==undefined){
    const v=model.legacyCorrectedV4;
    if(!v||typeof v!=='object'||Array.isArray(v)||
      !['artifactSplitManifestSha256,cap,featureVersion,roleAllocation,version','artifactSplitManifestSha256,cap,featureVersion,roleAllocation,selectionSplitManifestSha256,version'].includes(Object.keys(v).sort().join(','))||
      v.version!=='practice-legacy-corrected-intent-residual-v4'||v.featureVersion!=='practice-legacy-corrected-intent-v4'||
      v.roleAllocation!=='legacy'||![.5,1,2].includes(v.cap)||!validHash(v.artifactSplitManifestSha256)||
      v.selectionSplitManifestSha256!==undefined&&!validHash(v.selectionSplitManifestSha256))
      throw new Error('Invalid legacy corrected V4 manifest model descriptor');
  }
}
function checkBudget(budget: EvaluationBudget) {
  if (!safePositive(budget.decisionMs) || !safeNonnegative(budget.maxSimulationsPerDecision) ||
      !safePositive(budget.maxDecisionsPerGame) || !safePositive(budget.maxGameMs))
    throw new Error('Invalid equal decision/game budget');
}
function checkUnique(list: readonly string[], label: string) {
  if (list.length !== new Set(list).size || !list.every(nonEmpty)) throw new Error('Duplicate/invalid ' + label);
}
/** Identify scenario independent of participant, seat, first turn and seed.
 * Both roster-content digests are included; swapping A and B is still a
 * duplicate. Mission and layout digests must cover full configuration. */
export function evaluationScenarioKey(scenario: EvaluationScenario): SHA256 {
  return evaluationFingerprint({
    rosters: scenario.rosters.map(roster => roster.fingerprint).sort(),
    mission: scenario.mission.fingerprint,
    layout: scenario.layout.fingerprint,
  });
}
function ensureScenario(scenario: EvaluationScenario) {
  if (!nonEmpty(scenario.id) || !safeNonnegative(scenario.seed) || scenario.seed > 0xFFFFFFFF ||
      scenario.rosters.length !== 2 || !scenario.parentGameIds.length ||
      !nonEmpty(scenario.mission.id) || !validHash(scenario.mission.fingerprint) ||
      !nonEmpty(scenario.layout.id) || !validHash(scenario.layout.fingerprint))
    throw new Error('Invalid scenario identity/seed/lineage');
  if (scenario.openingSeeds && (scenario.openingSeeds[1] === scenario.openingSeeds[2] ||
      ![scenario.openingSeeds[1], scenario.openingSeeds[2]].every(v => safeNonnegative(v) && v <= 0xffffffff)))
    throw new Error('Invalid distinct first-seat setup seeds');
  checkUnique(scenario.parentGameIds, 'scenario parent game');
  for (const roster of scenario.rosters) {
    if (!nonEmpty(roster.id) || !validHash(roster.fingerprint) ||
        !nonEmpty(roster.faction) || !nonEmpty(roster.detachment))
      throw new Error('Roster metadata/fingerprint missing');
  }
}
function ensureLineage(lineage: EvaluationLineage, name: string) {
  checkUnique(lineage.parentGameIds, name + ' parent game');
  checkUnique(lineage.scenarioKeys, name + ' scenario key');
  if (!lineage.scenarioKeys.every(validHash)) throw new Error('Invalid ' + name + ' scenario key');
}
/**
 * Approximate sample size for an independent-scenario mean test, two-sided
 * alpha .05, 80% power at the *predeclared* target effect. Pilot uncertainty
 * is real: with small/same-value pilot, use at least .10 SD rather than zero.
 * Never reduce the resulting count to fit a convenience budget.
 */
export function sizeClosedSeries(
  pilot: readonly PilotScenario[], targetEffect: number, minimumScenarios: number,
): PilotSizing {
  if (pilot.length < 2 || !Number.isFinite(targetEffect) || targetEffect <= 0 || targetEffect > 0.5 ||
      !safePositive(minimumScenarios) || minimumScenarios < 2)
    throw new Error('Require >=2 independent pilot scenarios, target effect in (0, .5], and minimum >=2');
  checkUnique(pilot.map(s => s.scenarioKey), 'pilot scenario');
  const parentIds = pilot.flatMap(s => [...s.parentGameIds]);
  checkUnique(parentIds, 'pilot parent game');
  for (const s of pilot) {
    if (!validHash(s.scenarioKey) || !validHash(s.resultsFingerprint) || !s.parentGameIds.length ||
        s.gameScores.length !== 4 || !s.gameScores.every(v => v === 0 || v === .5 || v === 1))
      throw new Error('Pilot scenario must contain all four scored assignments');
  }
  const values = pilot.map(s => mean(s.gameScores) - .5);
  const scenarioMean = mean(values);
  const sd = Math.sqrt(values.reduce((sum, v) => sum + (v - scenarioMean) ** 2, 0) / (values.length - 1));
  const sizingSd = Math.max(.10, sd);
  const requiredScenarios = Math.max(minimumScenarios, Math.ceil(((1.959964 + .841621) * sizingSd / targetEffect) ** 2));
  if (!Number.isSafeInteger(requiredScenarios)) throw new Error('Closed series size outside safe range');
  return {
    pilotScenarios: pilot.length, scenarioMean, sampleStandardDeviation: sd, sizingStandardDeviation: sizingSd,
    targetEffect, minimumScenarios, requiredScenarios, approxPower: .8, confidence: .95,
  };
}
function requireCriterion(criterion: AdmissionCriterion, budget: EvaluationBudget) {
  if (!safePositive(criterion.bootstrapSamples) || criterion.bootstrapSamples < 2000 || criterion.bootstrapSamples > 1000000 ||
      !safeNonnegative(criterion.bootstrapSeed) || criterion.bootstrapSeed > 0xFFFFFFFF ||
      !safePositive(criterion.p95DecisionMs) || criterion.p95DecisionMs > budget.decisionMs ||
      !finiteNonnegative(criterion.maxFallbackRate) || criterion.maxFallbackRate > 1)
    throw new Error('Invalid predeclared admission thresholds/bootstrap/budget');
}
function checkClosedLineage(input: EvaluationManifestInput) {
  ensureLineage(input.trainingLineage, 'training');
  ensureLineage(input.validationLineage, 'validation');
  const pilotParents = input.pilot.flatMap(p => [...p.parentGameIds]);
  // Parent histories must be strictly independent across partitions.
  // Previously observed roster/mission/layout combinations are forbidden in
  // the closed set. Train/validation/pilot may test the same combination
  // with distinct independent parents; that is not a new closed scenario.
  const ownersByParent = new Map<string, string>();
  const previouslyUsedKeys = new Set<string>();
  const registerParents = (owner: string, parents: readonly string[]) => {
    for (const id of parents) {
      if (ownersByParent.has(id)) throw new Error('Data leakage/duplicate parent ' + id + ' in ' + ownersByParent.get(id) + ' and ' + owner);
      ownersByParent.set(id, owner);
    }
  };
  registerParents('training', input.trainingLineage.parentGameIds);
  registerParents('validation', input.validationLineage.parentGameIds);
  registerParents('pilot', pilotParents);
  for (const key of [...input.trainingLineage.scenarioKeys, ...input.validationLineage.scenarioKeys, ...input.pilot.map(p => p.scenarioKey)])
    previouslyUsedKeys.add(key);
  for (const scenario of input.scenarios) {
    registerParents('closed:' + scenario.id, scenario.parentGameIds);
    const key = evaluationScenarioKey(scenario);
    if (previouslyUsedKeys.has(key)) throw new Error('Data leakage/duplicate closed scenario ' + key);
    previouslyUsedKeys.add(key);
  }
}
/** Four assignments per independent scenario: both roster choices × both
 * first-player outcomes. Orthogonal seat assignment balances both room
 * seats within each scenario too. All four retain the sealed scenario seed. */
export function buildEvaluationAssignments(input: Pick<EvaluationManifestInput, 'candidate' | 'incumbent' | 'budget' | 'scenarios'>): EvaluationAssignment[] {
  return input.scenarios.flatMap((scenario, index) => {
    const scenarioKey = evaluationScenarioKey(scenario);
    return ([0, 1] as const).flatMap(candidateArmy => [false, true].map(candidateFirst => {
      const candidateSeat: EvaluationSeat = (candidateArmy ^ Number(candidateFirst) ^ (index % 2)) ? 2 : 1;
      const firstSeat = candidateFirst ? candidateSeat : opposite(candidateSeat);
      const seatRosters: [EvaluatedRoster, EvaluatedRoster] = candidateSeat === 1
        ? [scenario.rosters[candidateArmy], scenario.rosters[1 - candidateArmy]]
        : [scenario.rosters[1 - candidateArmy], scenario.rosters[candidateArmy]];
      return {
        id: scenario.id + ':army' + candidateArmy + ':first' + Number(candidateFirst),
        scenarioId: scenario.id, scenarioKey, seed: scenario.openingSeeds?.[firstSeat] ?? scenario.seed, candidateSeat, firstSeat,
        candidateArmy, seatRosters, candidate: input.candidate, incumbent: input.incumbent, budget: input.budget,
      };
    }));
  });
}
export function createEvaluationManifest(input: EvaluationManifestInput): EvaluationManifest {
  if (!nonEmpty(input.id) || !nonEmpty(input.rulesVersion) || !validHash(input.correctnessEvidenceFingerprint))
    throw new Error('Missing immutable manifest ID, rules version or correctness evidence');
  requireModel(input.candidate, input.rulesVersion);
  requireModel(input.incumbent, input.rulesVersion);
  if(input.incumbent.legacyCorrectedV4!==undefined||input.incumbent.targetAwareGeneration!==undefined)throw Error('Unexpected learned V4 incumbent descriptor');
  if (input.candidate.fingerprint === input.incumbent.fingerprint || input.candidate.id === input.incumbent.id)
    throw new Error('Candidate and incumbent must be distinct versions');
  checkBudget(input.budget);
  requireCriterion(input.criterion, input.budget);
  const sizing = sizeClosedSeries(input.pilot, input.criterion.targetEffect, input.criterion.minimumScenarios);
  if (input.scenarios.length < sizing.requiredScenarios)
    throw new Error('Insufficient independent scenarios: need ' + sizing.requiredScenarios + ', have ' + input.scenarios.length);
  checkUnique(input.scenarios.map(s => s.id), 'closed scenario ID');
  input.scenarios.forEach(ensureScenario);
  checkClosedLineage(input);
  const value = { schema: 'techlab-closed-evaluation/v1' as const, ...input, sizing, assignments: buildEvaluationAssignments(input) };
  return immutableJSON({ ...value, fingerprint: evaluationFingerprint(value) });
}
export function verifyEvaluationManifest(manifest: EvaluationManifest): boolean {
  try {
    const { schema, sizing, assignments, fingerprint, ...input } = manifest;
    const rebuilt = createEvaluationManifest(input);
    return schema === rebuilt.schema && fingerprint === rebuilt.fingerprint &&
      same(sizing, rebuilt.sizing) && same(assignments, rebuilt.assignments) && same(manifest, rebuilt);
  } catch { return false; }
}
/** Mulberry32 local analysis RNG, cannot consume engine or planner randomness. */
function random32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function quantile(sorted: readonly number[], p: number): number {
  const x = p * (sorted.length - 1);
  const lo = Math.floor(x), hi = Math.ceil(x);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (x - lo);
}
/** Unit of resampling is the scenario cluster, not individual games. */
export function bootstrapScenarioInterval(values: readonly number[], samples: number, seed: number): [number, number] {
  if (values.length < 2 || !safePositive(samples) || !safeNonnegative(seed) || seed > 0xFFFFFFFF ||
      values.some(v => !Number.isFinite(v) || v < -.5 || v > .5))
    throw new Error('Invalid grouped bootstrap input');
  const random = random32(seed);
  const draws: number[] = [];
  for (let k = 0; k < samples; k++) {
    let sum = 0;
    for (let i = 0; i < values.length; i++) sum += values[Math.floor(random() * values.length)];
    draws.push(sum / values.length);
  }
  draws.sort((a, b) => a - b);
  return [quantile(draws, .025), quantile(draws, .975)];
}
function score(g: EvaluationGameResult): number {
  return g.candidate.totalVp > g.incumbent.totalVp ? 1 : g.candidate.totalVp === g.incumbent.totalVp ? .5 : 0;
}
const vpDiff = (g: EvaluationGameResult): number => g.candidate.totalVp - g.incumbent.totalVp;
function measuredMean(vals: readonly (number | null)[]) {
  return vals.length && vals.every(v => v !== null) ? mean(vals as readonly number[]) : null;
}
function summarize(games: readonly EvaluationGameResult[]): OutcomeSummary {
  return {
    games: games.length,
    wins: games.filter(g => score(g) === 1).length,
    draws: games.filter(g => score(g) === .5).length,
    losses: games.filter(g => score(g) === 0).length,
    matchScore: averageOrNull(games.map(score)),
    meanVpDifference: averageOrNull(games.map(vpDiff)),
    meanCandidatePrimary: averageOrNull(games.map(g => g.candidate.primaryVp)),
    meanCandidateSecondary: averageOrNull(games.map(g => g.candidate.secondaryVp)),
    meanIncumbentPrimary: averageOrNull(games.map(g => g.incumbent.primaryVp)),
    meanIncumbentSecondary: averageOrNull(games.map(g => g.incumbent.secondaryVp)),
    meanCandidatePreventedScoring: measuredMean(games.map(g => g.candidate.preventedScoringOpportunities)),
    meanIncumbentPreventedScoring: measuredMean(games.map(g => g.incumbent.preventedScoringOpportunities)),
  };
}
function timing(games: readonly EvaluationGameResult[], actor: 'candidate' | 'incumbent'): TimingSummary {
  const decisions = games.flatMap(g => [...g[actor].decisions]);
  const ms = decisions.map(d => d.durationMs).sort((a, b) => a - b);
  const fallbackDecisions = decisions.filter(d => d.fallback).length;
  return {
    decisions: decisions.length, p95Ms: ms.length ? ms[Math.ceil(.95 * ms.length) - 1] : null,
    averageMs: averageOrNull(ms), maxMs: ms.at(-1) ?? null, fallbackDecisions,
    fallbackRate: decisions.length ? fallbackDecisions / decisions.length : null,
    totalSimulations: decisions.reduce((sum, d) => sum + d.simulations, 0),
  };
}
function byGroup(
  games: readonly EvaluationGameResult[],
  key: (g: EvaluationGameResult) => string,
): Record<string, OutcomeSummary> {
  const map = new Map<string, EvaluationGameResult[]>();
  for (const g of games) {
    const k = key(g);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(g);
  }
  return Object.fromEntries([...map.keys()].sort().map(k => [k, summarize(map.get(k)!)]));
}
function assignmentIssues(
  manifest: EvaluationManifest, assignment: EvaluationAssignment, result: EvaluationGameResult,
): AdmissionIssue[] {
  const issues: AdmissionIssue[] = [];
  const add = (code: string, detail: string) => issues.push({ code, assignmentId: assignment.id, detail });
  if (result.status !== 'completed' || result.engineFinished !== true)
    add('incomplete', result.status + ': ' + (result.error ?? 'engine not terminal'));
  if (result.manifestFingerprint !== manifest.fingerprint || result.rulesVersion !== manifest.rulesVersion ||
      result.scenarioKey !== assignment.scenarioKey || result.seed !== assignment.seed ||
      result.firstSeat !== assignment.firstSeat || result.candidateArmy !== assignment.candidateArmy)
    add('assignment-mismatch', 'Manifest/rules/scenario/seed/first turn/army changed');
  if (!finiteNonnegative(result.elapsedMs) || result.elapsedMs > assignment.budget.maxGameMs)
    add('game-budget', 'Invalid or exceeded game time budget');
  if (!nonEmpty(result.replayFile) || !validHash(result.replayFingerprint) ||
      !validHash(result.terminalStateFingerprint) || result.replayVerified !== true)
    add('replay-integrity', 'Missing replay, verified exact replay checksum or terminal state checksum');
  for (const actor of ['candidate', 'incumbent'] as const) {
    const side = result[actor];
    const expectedSeat = actor === 'candidate' ? assignment.candidateSeat : opposite(assignment.candidateSeat);
    if (!side || !same(side.model, assignment[actor]) || side.seat !== expectedSeat) {
      add('participant-mismatch', actor + ' version or seat changed');
      continue;
    }
    if (!same(side.budget, assignment.budget)) add('unequal-budget', actor + ' used non-sealed budget');
    if (![side.primaryVp, side.secondaryVp, side.otherVp, side.totalVp].every(safeNonnegative) ||
        side.totalVp !== side.primaryVp + side.secondaryVp + side.otherVp ||
        (side.preventedScoringOpportunities !== null && !safeNonnegative(side.preventedScoringOpportunities)))
      add('invalid-score', actor + ' terminal score/components invalid');
    if (!safeNonnegative(side.sentIllegalCommands) || side.sentIllegalCommands !== 0 ||
        !safeNonnegative(side.commandErrors) || side.commandErrors !== 0)
      add('illegal-command', actor + ' sent illegal commands or engine errors');
    if (!Array.isArray(side.decisions) || !side.decisions.length ||
        side.decisions.length > assignment.budget.maxDecisionsPerGame ||
        side.decisions.some(d => !finiteNonnegative(d.durationMs) || d.durationMs > assignment.budget.decisionMs ||
          !safeNonnegative(d.simulations) || d.simulations > assignment.budget.maxSimulationsPerDecision ||
          typeof d.fallback !== 'boolean'))
      add('decision-budget', actor + ' missing or exceeded decision/simulation budget');
  }
  return issues;
}
/** Closed report. Any missing, duplicate, changed, illegal, nonterminal or
 * nonverified assignment invalidates the series; no replacement games or
 * cherry-picking. The report still retains diagnostic partial aggregates,
 * but no confidence interval for an incomplete series. */
export function evaluateManifest(
  manifest: EvaluationManifest, results: readonly EvaluationGameResult[],
): EvaluationReport {
  if (!verifyEvaluationManifest(manifest)) throw new Error('Manifest integrity failed: do not evaluate or promote');
  const assignments = new Map(manifest.assignments.map(a => [a.id, a]));
  const scenarioById = new Map(manifest.scenarios.map(s => [s.id, s]));
  const groups = new Map<string, EvaluationGameResult[]>();
  const issues: AdmissionIssue[] = [];
  const good: EvaluationGameResult[] = [];
  const allById = new Map<string, EvaluationGameResult[]>();
  const replayPaths = new Set<string>();
  const replayHashes = new Set<string>();
  for (const result of results) {
    const key = result.assignmentId;
    if (result.status === 'completed') {
      if (replayPaths.has(result.replayFile) || replayHashes.has(result.replayFingerprint))
        issues.push({ code: 'duplicate-replay', assignmentId: key, detail: 'Replay artifact reused between assignments' });
      replayPaths.add(result.replayFile);
      replayHashes.add(result.replayFingerprint);
    }
    if (!assignments.has(key)) issues.push({ code: 'unexpected', assignmentId: key, detail: 'Result not in sealed plan' });
    const values = allById.get(key) ?? [];
    values.push(result);
    allById.set(key, values);
  }
  for (const assignment of manifest.assignments) {
    const matches = allById.get(assignment.id) ?? [];
    if (matches.length !== 1) {
      issues.push({ code: matches.length ? 'duplicate' : 'missing', assignmentId: assignment.id,
        detail: matches.length ? 'Multiple results for one sealed assignment' : 'Scheduled game missing' });
      continue;
    }
    const result = matches[0];
    const errors = assignmentIssues(manifest, assignment, result);
    if (errors.length) { issues.push(...errors); continue; }
    good.push(result);
    const group = groups.get(assignment.scenarioId) ?? [];
    group.push(result); groups.set(assignment.scenarioId, group);
  }
  const candidateTiming = timing(good, 'candidate');
  const incumbentTiming = timing(good, 'incumbent');
  for (const [actor, timingSummary] of [['candidate', candidateTiming], ['incumbent', incumbentTiming]] as const) {
    if (timingSummary.p95Ms !== null && timingSummary.p95Ms > manifest.criterion.p95DecisionMs)
      issues.push({ code: 'p95', detail: actor + ' misses predeclared p95 latency gate' });
    if (timingSummary.fallbackRate !== null && timingSummary.fallbackRate > manifest.criterion.maxFallbackRate)
      issues.push({ code: 'fallback-rate', detail: actor + ' misses predeclared fallback-rate gate' });
  }
  const scenarioScores = manifest.scenarios.flatMap(scenario => {
    const games = groups.get(scenario.id) ?? [];
    return games.length !== 4 ? [] : [{
      scenarioId: scenario.id, scenarioKey: evaluationScenarioKey(scenario),
      advantage: mean(games.map(score)) - .5, meanVpDifference: mean(games.map(vpDiff)),
    }];
  });
  // Performance gates can reject a *statistically complete* series, but
  // missing/invalid games must not yield an apparently valid confidence CI.
  const complete = !issues.some(i => i.code === 'duplicate-replay') && good.length === manifest.assignments.length && results.length === manifest.assignments.length &&
    scenarioScores.length === manifest.scenarios.length;
  const advantage = complete ? mean(scenarioScores.map(s => s.advantage)) : null;
  const confidence95 = complete
    ? bootstrapScenarioInterval(scenarioScores.map(s => s.advantage), manifest.criterion.bootstrapSamples, manifest.criterion.bootstrapSeed)
    : null;
  const verdict: EvaluationReport['verdict'] = !complete || issues.some(i => i.code !== 'p95' && i.code !== 'fallback-rate')
    ? 'invalid' : issues.length ? 'rejected' : confidence95![0] > 0 ? 'promote'
      : confidence95![1] < 0 ? 'rejected' : 'inconclusive';
  const scenario = (g: EvaluationGameResult) => scenarioById.get(assignments.get(g.assignmentId)!.scenarioId)!;
  const armyLabel = (army: EvaluatedRoster) => army.faction + ' / ' + army.detachment + ' [' + army.id + '@' + army.fingerprint.slice(0, 12) + ']';
  const army = (g: EvaluationGameResult) => scenario(g).rosters[g.candidateArmy];
  const opponent = (g: EvaluationGameResult) => scenario(g).rosters[1 - g.candidateArmy];
  const report = {
    schema: 'techlab-closed-report/v1' as const, manifestFingerprint: manifest.fingerprint,
    resultsFingerprint: evaluationFingerprint([...results].sort((a, b) =>
      lexical(a.assignmentId, b.assignmentId) || lexical(canonicalEvaluationJSON(a), canonicalEvaluationJSON(b)))),
    verdict, scheduledGames: manifest.assignments.length, validCompletedGames: good.length,
    completedScenarios: scenarioScores.length,
    summary: summarize(good), advantage, confidence95, candidateTiming, incumbentTiming,
    byArmy: byGroup(good, g => armyLabel(army(g))),
    byFaction: byGroup(good, g => army(g).faction),
    byDetachment: byGroup(good, g => army(g).faction + ' / ' + army(g).detachment),
    diversity: {
      factions: [...new Set(manifest.scenarios.flatMap(s => s.rosters.map(r => r.faction)))].sort(),
      detachments: [...new Set(manifest.scenarios.flatMap(s => s.rosters.map(r => r.faction + ' / ' + r.detachment)))].sort(),
      rosterFingerprints: [...new Set(manifest.scenarios.flatMap(s => s.rosters.map(r => r.fingerprint)))].sort(),
      missionFingerprints: [...new Set(manifest.scenarios.map(s => s.mission.fingerprint))].sort(),
      layoutFingerprints: [...new Set(manifest.scenarios.map(s => s.layout.fingerprint))].sort(),
    },
    byOpponentArmy: byGroup(good, g => armyLabel(opponent(g))),
    byFirst: byGroup(good, g => g.firstSeat === g.candidate.seat ? 'candidate-first' : 'incumbent-first'),
    bySeat: byGroup(good, g => String(g.candidate.seat)),
    byMission: byGroup(good, g => scenario(g).mission.id),
    byLayout: byGroup(good, g => scenario(g).layout.id),
    byMatchup: Object.entries(byGroup(good, g => armyLabel(army(g)) + ' vs ' + armyLabel(opponent(g))))
      .map(([label, summary]) => ({ label, summary }))
      .sort((a, b) => a.summary.matchScore! - b.summary.matchScore! || a.summary.meanVpDifference! - b.summary.meanVpDifference! || lexical(a.label, b.label)),
    scenarioScores, issues: issues.sort((a, b) => lexical(a.assignmentId ?? '', b.assignmentId ?? '') || lexical(a.code, b.code) || lexical(a.detail, b.detail)),
  };
  return immutableJSON({ ...report, fingerprint: evaluationFingerprint(report) });
}
/** Verify independently from the original sealed plan and immutable raw game
 * records, never from a claimed advantage/verdict in the submitted report. */
export function recheckEvaluation(
  manifest: EvaluationManifest, results: readonly EvaluationGameResult[], report: EvaluationReport,
): boolean {
  try { return same(evaluateManifest(manifest, results), report); } catch { return false; }
}

export interface VerifiedModelVersion {
  model: EvaluatedModel;
  evidenceFingerprint: SHA256;
  kind: 'baseline-correctness' | 'closed-admission';
}
export interface ModelRegistry {
  rulesVersion: string;
  active: EvaluatedModel;
  accepted: readonly VerifiedModelVersion[];
}
/** Baseline is a correctness admission only, never superiority evidence. */
export function initializeModelRegistry(baseline: EvaluatedModel, correctnessEvidenceFingerprint: SHA256): ModelRegistry {
  requireModel(baseline, baseline.rulesVersion);
  if (!validHash(correctnessEvidenceFingerprint)) throw new Error('Baseline correctness evidence required');
  return immutableJSON({ rulesVersion: baseline.rulesVersion, active: baseline,
    accepted: [{ model: baseline, evidenceFingerprint: correctnessEvidenceFingerprint, kind: 'baseline-correctness' }] });
}
/** A failed or insufficient series is intentionally a no-op. Stale manifests,
 * incompatible rules and tampered reports are rejected. */
export function promoteEvaluatedModel(
  registry: ModelRegistry, manifest: EvaluationManifest, results: readonly EvaluationGameResult[], report: EvaluationReport,
): ModelRegistry {
  if (registry.rulesVersion !== manifest.rulesVersion || !same(registry.active, manifest.incumbent) ||
      !recheckEvaluation(manifest, results, report))
    throw new Error('Stale or incompatible registry/manifest/report');
  if (report.verdict !== 'promote') return registry;
  const existing = registry.accepted.find(v => v.model.id === manifest.candidate.id);
  if (existing && !same(existing.model, manifest.candidate)) throw new Error('Model version ID was reused');
  return immutableJSON({ ...registry, active: manifest.candidate,
    accepted: existing ? registry.accepted : [...registry.accepted, {
      model: manifest.candidate, evidenceFingerprint: report.fingerprint, kind: 'closed-admission',
    }] });
}
export function rollbackEvaluatedModel(registry: ModelRegistry, modelId: string): ModelRegistry {
  const model = registry.accepted.find(v => v.model.id === modelId)?.model;
  if (!model || model.rulesVersion !== registry.rulesVersion) throw new Error('Unknown or incompatible accepted model');
  return immutableJSON({ ...registry, active: model });
}
export interface PracticeSessionModelPin {
  sessionId: string;
  model: EvaluatedModel;
}
export function pinPracticeSessionModel(registry: ModelRegistry, sessionId: string): PracticeSessionModelPin {
  if (!nonEmpty(sessionId)) throw new Error('Session ID required');
  return immutableJSON({ sessionId, model: registry.active });
}
export function summarizeHumanEvaluation(results: readonly HumanGameResult[]) {
  for (const game of results) {
    if (!nonEmpty(game.participantAlias) || !nonEmpty(game.experience) || !nonEmpty(game.scenarioId) ||
        !nonEmpty(game.conditions) || !validHash(game.replayFingerprint) ||
        !safeNonnegative(game.candidateVp) || !safeNonnegative(game.humanVp) ||
        !seats.includes(game.candidateSeat) || !seats.includes(game.firstSeat))
      throw new Error('Invalid human-game evidence');
    requireModel(game.candidateModel, game.rulesVersion);
  }
  return immutableJSON({
    games: results.length, participants: [...new Set(results.map(g => g.participantAlias))].length,
    experience: [...new Set(results.map(g => g.experience))].sort(),
    modelAndRules: [...new Set(results.map(g => g.candidateModel.id + ' / ' + g.rulesVersion))].sort(),
    wins: results.filter(g => g.candidateVp > g.humanVp).length,
    draws: results.filter(g => g.candidateVp === g.humanVp).length,
    losses: results.filter(g => g.candidateVp < g.humanVp).length,
    meanVpDifference: averageOrNull(results.map(g => g.candidateVp - g.humanVp)),
    limitation: results.length
      ? 'Separate observed human games only; general competitive/tournament level is not established by this sample.'
      : 'No real human matches; strength against human players has not been demonstrated.',
  });
}

/** Independent process: node apps/server/practice/evaluation.ts recheck manifest.json results.json [report.json]
 * Replay file contents are hashed again, relative to the current working directory.
 * Exact replay and legality itself are supplied by the independent engine adapter. */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , command, manifestPath, resultsPath, reportPath] = process.argv;
  if (command !== 'recheck' || !manifestPath || !resultsPath) {
    console.error('Usage: node evaluation.ts recheck manifest.json results.json [report.json]');
    process.exitCode = 2;
  } else {
    try {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as EvaluationManifest;
      const results = JSON.parse(readFileSync(resultsPath, 'utf8')) as EvaluationGameResult[];
      for (const result of results) {
        if (!result.replayFile || artifactFingerprint(readFileSync(result.replayFile)) !== result.replayFingerprint)
          throw new Error('Replay artifact checksum mismatch for ' + result.assignmentId);
      }
      const report = evaluateManifest(manifest, results);
      if (reportPath && !recheckEvaluation(manifest, results, JSON.parse(readFileSync(reportPath, 'utf8'))))
        throw new Error('Submitted report differs from independently recomputed report');
      console.log(JSON.stringify(report, null, 2));
      if (report.verdict === 'invalid') process.exitCode = 1;
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    }
  }
}
