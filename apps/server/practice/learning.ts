/**
 * Offline opponent learning. No game Snapshot/room/session crosses this boundary.
 * A caller must build the features from the acting seat's observation and
 * independent hypothetical continuations, never from hidden state or actual
 * future dice. Only versioned finite feature vectors are exported.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const PRACTICE_FEATURE_VERSION = 'practice-features-v2' as const;
export const PRACTICE_FEATURE_NAMES = [
  'scoreDiff', 'primaryDiff', 'secondaryDiff', 'projectedVpDiff',
  'controlDiff', 'cpDiff', 'materialDiff', 'mobilityDiff', 'synergyDiff',
  'lossRisk', 'roleFit', 'taskFeasibility', 'enemyReplyRisk', 'roundsRemaining',
] as const;
export type PracticeFeatureName = typeof PRACTICE_FEATURE_NAMES[number];
export type PracticeFeatures = Record<PracticeFeatureName, number>;
export type PracticeSplit = 'train' | 'validation' | 'closed';

function record(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(label + ': expected object');
  return value as Record<string, unknown>;
}
function keys(value: unknown, expected: readonly string[], optional: readonly string[] = [], label = 'object') {
  const obj = record(value, label);
  for (const k of Object.keys(obj)) if (!expected.includes(k) && !optional.includes(k)) throw new Error(label + ': unexpected field ' + k);
  for (const k of expected) if (!Object.prototype.hasOwnProperty.call(obj, k)) throw new Error(label + ': missing field ' + k);
  return obj;
}
function finite(value: unknown, label: string): number {
  // Deliberate bound makes normalization/products finite even for corrupt data.
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e9) throw new Error(label + ': expected finite bounded number');
  return Object.is(value, -0) ? 0 : value;
}
function identifier(value: unknown, label: string): string {
  // Opaque IDs (hashes or internal names), not serialized commands or secrets.
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.:@/-]{1,160}$/.test(value)) throw new Error(label + ': expected opaque identifier');
  return value;
}
function digest(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) throw new Error(label + ': expected SHA-256');
  return value;
}
function splitValue(value: unknown): PracticeSplit {
  if (value !== 'train' && value !== 'validation' && value !== 'closed') throw new Error('invalid practice split');
  return value;
}
function safeSeed(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) throw new Error('seed must be uint32');
  return value;
}
function lexical(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0; }
function sha256(bytes: string | Buffer): string { return createHash('sha256').update(bytes).digest('hex'); }
function canonical(value: unknown): string {
  // Stable object-key order, stable array order; only validated data is passed here.
  if (value === null || typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + Array.from(value, canonical).join(',') + ']';
  const obj = record(value, 'canonical object');
  return '{' + Object.keys(obj).sort(lexical).map(k => JSON.stringify(k) + ':' + canonical(obj[k])).join(',') + '}';
}
function atomicImmutable(path: string, bytes: string | Buffer): void {
  const content = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes, 'utf8');
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path)) {
    if (!readFileSync(path).equals(content)) throw new Error('immutable artifact already exists with different contents: ' + path);
    return;
  }
  // Hard-link the complete temporary file atomically without overwriting an
  // existing artifact; same-directory temp also works on NTFS.
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporary, content, { flag: 'wx' });
    try { linkSync(temporary, path); }
    catch (e) {
      if (!existsSync(path) || !readFileSync(path).equals(content)) throw e;
    }
  } finally { if (existsSync(temporary)) unlinkSync(temporary); }
}

export function practiceFeatureVector(input: PracticeFeatures): number[] {
  const obj = keys(input, PRACTICE_FEATURE_NAMES, [], 'practice features');
  return PRACTICE_FEATURE_NAMES.map(name => finite(obj[name], name));
}
function featureVector(value: unknown): number[] {
  if (!Array.isArray(value) || value.length !== PRACTICE_FEATURE_NAMES.length) throw new Error('feature vector shape mismatch');
  return Array.from(value, (num, index) => finite(num, PRACTICE_FEATURE_NAMES[index]));
}

export type PracticeParentAssignment = { parentGameId: string; scenarioId: string; split: PracticeSplit };
export type PracticeSplitManifest = {
  version: 'practice-split-v1';
  parents: PracticeParentAssignment[];
  sha256: string;
};

/** Call once before generating alternative continuations; persist it to disk. */
export function createPracticeSplitManifest(assignments: readonly PracticeParentAssignment[]): PracticeSplitManifest {
  if (!Array.isArray(assignments) || !assignments.length) throw new Error('empty practice split');
  const seen = new Set<string>();
  const scenarioSplits = new Map<string, Set<PracticeSplit>>();
  const parents = Array.from(assignments, a => {
    const obj = keys(a, ['parentGameId', 'scenarioId', 'split'], [], 'parent assignment');
    const parentGameId = identifier(obj.parentGameId, 'parentGameId'), scenarioId = identifier(obj.scenarioId, 'scenarioId'), split = splitValue(obj.split);
    if (seen.has(parentGameId)) throw new Error('duplicate or intersecting parent: ' + parentGameId);
    seen.add(parentGameId);
    const prev = scenarioSplits.get(scenarioId) ?? new Set<PracticeSplit>();
    prev.add(split); scenarioSplits.set(scenarioId, prev);
    if (prev.has('closed') && prev.size > 1) throw new Error('closed scenario overlaps training/validation: ' + scenarioId);
    return { parentGameId, scenarioId, split };
  }).sort((a, b) => lexical(a.parentGameId, b.parentGameId));
  const body = { version: 'practice-split-v1' as const, parents };
  return { ...body, sha256: sha256(canonical(body)) };
}
function checkManifest(manifest: PracticeSplitManifest): PracticeSplitManifest {
  keys(manifest, ['version', 'parents', 'sha256'], [], 'split manifest');
  if (manifest.version !== 'practice-split-v1') throw new Error('split manifest version mismatch');
  const checked = createPracticeSplitManifest(manifest.parents);
  if (checked.sha256 !== digest(manifest.sha256, 'split manifest SHA-256')) throw new Error('split manifest checksum mismatch');
  return checked;
}
export function writePracticeSplitManifest(path: string, manifest: PracticeSplitManifest): string {
  const checked = checkManifest(manifest);
  atomicImmutable(path, canonical(checked) + '\n');
  return checked.sha256;
}
export function readPracticeSplitManifest(path: string): PracticeSplitManifest {
  return checkManifest(JSON.parse(readFileSync(path, 'utf8')) as PracticeSplitManifest);
}

export type PracticeOutcome = {
  vpDiff: number; // (own - enemy) after the first comparable meaningful scoring window
  lossDiff: number; // auxiliary evaluation signal, never the primary ranking label
  terminal?: boolean;
  win?: 0 | 0.5 | 1; // mandatory iff terminal
};
export type PracticeAlternative = {
  actionId: string;
  features: number[];
  heuristic: number; // baseline score: larger = better
  outcome?: PracticeOutcome;
};
export type PracticeComparison = {
  id: string;
  parentGameId: string;
  scenarioId: string;
  rulesVersion: string;
  generatorVersion: string;
  opponentVersion: string;
  split: PracticeSplit;
  decisionId: string;
  seed: number; // independent continuation seed shared by alternatives
  alternatives: PracticeAlternative[];
};
export type PracticeExclusion = { id: string; reason: 'incomplete' | 'mixed-endpoint' | 'too-few-alternatives' };
export type PracticeDataset = {
  version: 'practice-comparisons-v1';
  featureVersion: typeof PRACTICE_FEATURE_VERSION;
  featureNames: readonly PracticeFeatureName[];
  rulesVersion: string;
  splitManifestSha256: string;
  parents: PracticeParentAssignment[]; // train/validation only
  groups: PracticeComparison[]; // complete, comparable train/validation only
  excluded: PracticeExclusion[];
  closedGroupCount: number;
};

function outcomeValue(value: unknown): PracticeOutcome | undefined {
  if (value === undefined) return;
  const o = keys(value, ['vpDiff', 'lossDiff'], ['terminal', 'win'], 'outcome');
  const vpDiff = finite(o.vpDiff, 'vpDiff'), lossDiff = finite(o.lossDiff, 'lossDiff');
  if (o.terminal !== undefined && typeof o.terminal !== 'boolean') throw new Error('terminal must be boolean');
  if (o.terminal === true) {
    if (o.win !== 0 && o.win !== 0.5 && o.win !== 1) throw new Error('terminal comparison requires win label');
    return { vpDiff, lossDiff, terminal: true, win: o.win };
  }
  if (o.win !== undefined) throw new Error('nonterminal comparison must not have win label');
  return { vpDiff, lossDiff, terminal: false };
}
function checkComparison(group: PracticeComparison): PracticeComparison {
  const g = keys(group, ['id', 'parentGameId', 'scenarioId', 'rulesVersion', 'generatorVersion', 'opponentVersion', 'split', 'decisionId', 'seed', 'alternatives'], [], 'comparison');
  if (!Array.isArray(g.alternatives) || g.alternatives.length > 64) throw new Error('alternatives must contain at most 64 items');
  const ids = new Set<string>();
  const alternatives = Array.from(g.alternatives, (a: unknown) => {
    const obj = keys(a, ['actionId', 'features', 'heuristic'], ['outcome'], 'alternative');
    const actionId = identifier(obj.actionId, 'actionId');
    if (ids.has(actionId)) throw new Error('duplicate alternative ' + actionId);
    ids.add(actionId);
    const outcome = outcomeValue(obj.outcome);
    return { actionId, features: featureVector(obj.features), heuristic: finite(obj.heuristic, 'heuristic'), ...(outcome ? { outcome } : {}) };
  }).sort((a, b) => lexical(a.actionId, b.actionId));
  return {
    id: identifier(g.id, 'comparison id'), parentGameId: identifier(g.parentGameId, 'parentGameId'),
    scenarioId: identifier(g.scenarioId, 'scenarioId'), rulesVersion: identifier(g.rulesVersion, 'rulesVersion'),
    generatorVersion: identifier(g.generatorVersion, 'generatorVersion'), opponentVersion: identifier(g.opponentVersion, 'opponentVersion'),
    split: splitValue(g.split), decisionId: identifier(g.decisionId, 'decisionId'), seed: safeSeed(g.seed), alternatives,
  };
}

/** Closed examples never leave this writer. Partial comparisons are not labels. */
export function writePracticeComparisons(path: string, input: readonly PracticeComparison[], manifest: PracticeSplitManifest) {
  const checked = checkManifest(manifest);
  if (!Array.isArray(input) || !input.length) throw new Error('empty practice comparisons');
  const assigned = new Map(checked.parents.map(p => [p.parentGameId, p]));
  const ids = new Set<string>(), decisionSeeds = new Set<string>();
  const groups: PracticeComparison[] = [], excluded: PracticeExclusion[] = [];
  let rulesVersion: string | undefined, closedGroupCount = 0;
  for (const raw of input) {
    const g = checkComparison(raw);
    const parent = assigned.get(g.parentGameId);
    if (!parent || g.split !== parent.split || g.scenarioId !== parent.scenarioId) throw new Error('unassigned or intersecting parent: ' + g.parentGameId);
    if (ids.has(g.id)) throw new Error('duplicate comparison id ' + g.id);
    ids.add(g.id);
    const key = canonical([g.parentGameId, g.decisionId, g.seed, g.opponentVersion]);
    if (decisionSeeds.has(key)) throw new Error('duplicate comparison decision/seed ' + g.parentGameId + '/' + g.decisionId);
    decisionSeeds.add(key);
    if (rulesVersion !== undefined && rulesVersion !== g.rulesVersion) throw new Error('mixed rules versions');
    rulesVersion = g.rulesVersion;
    if (g.split === 'closed') { closedGroupCount++; continue; }
    const reason = g.alternatives.length < 2 ? 'too-few-alternatives'
      : g.alternatives.some(a => !a.outcome) ? 'incomplete'
      : new Set(g.alternatives.map(a => Boolean(a.outcome?.terminal))).size > 1 ? 'mixed-endpoint'
      : undefined;
    if (reason) { excluded.push({ id: g.id, reason }); continue; }
    groups.push(g);
  }
  if (!rulesVersion) throw new Error('missing rules version');
  groups.sort((a, b) => lexical(a.id, b.id)); excluded.sort((a, b) => lexical(a.id, b.id));
  const dataset: PracticeDataset = {
    version: 'practice-comparisons-v1', featureVersion: PRACTICE_FEATURE_VERSION, featureNames: [...PRACTICE_FEATURE_NAMES],
    rulesVersion, splitManifestSha256: checked.sha256,
    parents: checked.parents.filter(p => p.split !== 'closed'), groups, excluded, closedGroupCount,
  };
  const bytes = canonical(dataset) + '\n', checksum = sha256(bytes);
  atomicImmutable(path, bytes);
  atomicImmutable(path + '.sha256', checksum + '\n');
  return { path, sha256: checksum, exportedGroups: groups.length, excluded, closedGroupCount, dataset };
}

export type PracticeModel = {
  version: 'practice-linear-ranker-v1';
  featureVersion: typeof PRACTICE_FEATURE_VERSION;
  featureNames: readonly PracticeFeatureName[];
  rulesVersion: string;
  splitManifestSha256: string;
  datasetSha256: string;
  weights: number[];
  mean: number[];
  scale: number[];
  limit: number;
  metrics: Record<string, unknown>;
  training: { algorithm: 'pairwise-logistic'; epochs: number; learningRate: number; l2: number; pairCount: number };
  parity: Array<{ actionId: string; features: number[]; score: number }>;
};
export type LoadedPracticeModel = PracticeModel & { sha256: string };
export function loadPracticeModel(path: string, expected: { rulesVersion: string; sha256: string }): LoadedPracticeModel {
  const raw = readFileSync(path);
  const actual = sha256(raw);
  if (actual !== digest(expected.sha256, 'model SHA-256')) throw new Error('model checksum mismatch');
  const m = JSON.parse(raw.toString('utf8')) as PracticeModel;
  keys(m, ['version', 'featureVersion', 'featureNames', 'rulesVersion', 'splitManifestSha256', 'datasetSha256', 'weights', 'mean', 'scale', 'limit', 'metrics', 'training', 'parity'], [], 'model');
  if (m.version !== 'practice-linear-ranker-v1' || m.featureVersion !== PRACTICE_FEATURE_VERSION ||
      JSON.stringify(m.featureNames) !== JSON.stringify(PRACTICE_FEATURE_NAMES)) throw new Error('incompatible model feature version/order');
  if (m.rulesVersion !== identifier(expected.rulesVersion, 'rulesVersion')) throw new Error('incompatible model rules version');
  digest(m.datasetSha256, 'dataset hash'); digest(m.splitManifestSha256, 'split hash');
  const mean = featureVector(m.mean), scale = featureVector(m.scale), weights = featureVector(m.weights);
  if (scale.some(x => !(x > 0)) || finite(m.limit, 'normalization limit') <= 0 || m.limit > 100) throw new Error('invalid model normalization');
  record(m.metrics, 'metrics');
  const tr = keys(m.training, ['algorithm', 'epochs', 'learningRate', 'l2', 'pairCount'], [], 'training');
  if (tr.algorithm !== 'pairwise-logistic' || !Number.isSafeInteger(tr.epochs) || (tr.epochs as number) <= 0 ||
    !Number.isSafeInteger(tr.pairCount) || (tr.pairCount as number) <= 0 || finite(tr.learningRate, 'learning rate') <= 0 || finite(tr.l2, 'l2') < 0) throw new Error('invalid training metadata');
  if (!Array.isArray(m.parity) || !m.parity.length || m.parity.length > 64) throw new Error('missing parity examples');
  const normalized = { ...m, mean, scale, weights, sha256: actual };
  const seen = new Set<string>();
  for (const p of m.parity) {
    keys(p, ['actionId', 'features', 'score'], [], 'parity');
    const id = identifier(p.actionId, 'parity action ID');
    if (seen.has(id)) throw new Error('duplicate parity example');
    seen.add(id);
    const expectedScore = finite(p.score, 'parity score'), actualScore = scorePracticeFeatures(normalized, p.features);
    if (Math.abs(expectedScore - actualScore) > 1e-8 * Math.max(1, Math.abs(expectedScore))) throw new Error('Python/TypeScript model parity mismatch: ' + id);
  }
  return normalized;
}
export function scorePracticeFeatures(model: PracticeModel, vector: readonly number[]): number {
  const input = featureVector(vector);
  let score = 0;
  for (let i = 0; i < input.length; i++) {
    const x = Math.max(-model.limit, Math.min(model.limit, (input[i] - model.mean[i]) / model.scale[i]));
    score += x * model.weights[i];
  }
  if (!Number.isFinite(score)) throw new Error('nonfinite model score');
  return score;
}
export function rankPracticeAlternatives<T extends { actionId: string; features: readonly number[] }>(model: PracticeModel, alternatives: readonly T[]): Array<T & { score: number }> {
  const seen = new Set<string>();
  return alternatives.map(a => {
    const id = identifier(a.actionId, 'actionId');
    if (seen.has(id)) throw new Error('duplicate ranked alternative ' + a.actionId);
    seen.add(id);
    return { ...a, score: scorePracticeFeatures(model, a.features) };
  }).sort((a, b) => b.score - a.score || lexical(a.actionId, b.actionId));
}
