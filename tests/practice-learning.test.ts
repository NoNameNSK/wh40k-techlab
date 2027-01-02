import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createPracticeSplitManifest, PRACTICE_FEATURE_NAMES, practiceFeatureVector,
  rankPracticeAlternatives, readPracticeSplitManifest, writePracticeComparisons,
  writePracticeSplitManifest, loadPracticeModel, type PracticeComparison,
  type PracticeFeatures, type PracticeSplit,
} from '../apps/server/practice/learning.ts';

const RULES = 'rules-test-v1';
const feature = (value: number): number[] => practiceFeatureVector({
  ...Object.fromEntries(PRACTICE_FEATURE_NAMES.map(name => [name, 0])), projectedVpDiff: value,
} as PracticeFeatures);
const assignment = (id: string, split: PracticeSplit) => ({ parentGameId: id, scenarioId: id + '-scenario', split });
const assignments = [assignment('train-parent', 'train'), assignment('validation-parent', 'validation'), assignment('closed-parent', 'closed')];
function group(parentGameId: string, split: PracticeSplit, decisionId: string, terminal = false): PracticeComparison {
  return {
    id: parentGameId + '-' + decisionId,
    parentGameId, scenarioId: parentGameId + '-scenario', split, decisionId, seed: 42,
    rulesVersion: RULES, generatorVersion: 'generator-v1', opponentVersion: 'baseline-v1',
    alternatives: [
      {
        actionId: 'good', features: feature(10), heuristic: -1,
        outcome: { vpDiff: 5, lossDiff: -1_000, terminal, ...(terminal ? { win: 1 as const } : {}) },
      },
      {
        actionId: 'bad', features: feature(-10), heuristic: 1,
        outcome: { vpDiff: terminal ? 99 : -5, lossDiff: 1_000, terminal, ...(terminal ? { win: 0 as const } : {}) },
      },
    ],
  };
}
function temporary<T>(callback: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'techlab-practice-learning-'));
  try { return callback(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const train = group('train-parent', 'train', 'decision-a');
const validation = group('validation-parent', 'validation', 'decision-b', true);
const closed = group('closed-parent', 'closed', 'secret-closed-decision');

test('features are explicit versioned finite numbers, unknown observation fields rejected', () => {
  const base = Object.fromEntries(PRACTICE_FEATURE_NAMES.map(name => [name, 0])) as PracticeFeatures;
  assert.equal(practiceFeatureVector(base).length, PRACTICE_FEATURE_NAMES.length);
  assert.throws(() => practiceFeatureVector({ ...base, futureDice: [6] } as unknown as PracticeFeatures), /unexpected field futureDice/);
  assert.throws(() => practiceFeatureVector({ ...base, scoreDiff: Infinity }), /finite/);
  assert.throws(() => practiceFeatureVector({ scoreDiff: 1 } as PracticeFeatures), /missing field/);
});

test('manifest is deterministic and immutable; duplicate parents and closed scenarios cannot cross splits', () => temporary(dir => {
  const original = createPracticeSplitManifest(assignments);
  const reordered = createPracticeSplitManifest([...assignments].reverse());
  assert.deepEqual(original, reordered);
  const file = join(dir, 'split.json');
  assert.equal(writePracticeSplitManifest(file, original), original.sha256);
  assert.deepEqual(readPracticeSplitManifest(file), original);
  assert.equal(writePracticeSplitManifest(file, reordered), original.sha256);
  assert.throws(() => createPracticeSplitManifest([...assignments, assignment('train-parent', 'validation')]), /duplicate or intersecting parent/);
  assert.throws(() => createPracticeSplitManifest([...assignments, { parentGameId: 'other', scenarioId: 'closed-parent-scenario', split: 'train' }]), /closed scenario overlaps/);
  assert.throws(() => writePracticeSplitManifest(file, createPracticeSplitManifest([assignment('other', 'train')])), /immutable artifact/);
  writeFileSync(file, JSON.stringify({ ...original, sha256: '0'.repeat(64) }));
  assert.throws(() => readPracticeSplitManifest(file), /checksum mismatch/);
}));

test('complete export excludes every partial seed and closed group, validates provenance and secrets', () => temporary(dir => {
  const manifest = createPracticeSplitManifest(assignments);
  const intermediate = group('train-parent', 'train', 'decision-c');
  intermediate.alternatives[0] = { ...intermediate.alternatives[0], outcome: undefined };
  const mixed = group('validation-parent', 'validation', 'decision-d', true);
  mixed.alternatives[0].outcome = { vpDiff: 1, lossDiff: 2 };
  const one = group('train-parent', 'train', 'decision-e');
  one.alternatives.pop();
  const path = join(dir, 'examples.json');
  const result = writePracticeComparisons(path, [closed, train, mixed, intermediate, validation, one], manifest);
  assert.equal(result.exportedGroups, 2);
  assert.equal(result.closedGroupCount, 1);
  assert.deepEqual(result.excluded.map(e => e.reason).sort(), ['incomplete', 'mixed-endpoint', 'too-few-alternatives']);
  assert.doesNotMatch(readFileSync(path, 'utf8'), /secret-closed-decision|closed-parent/);
  assert.equal(readFileSync(path + '.sha256', 'utf8').trim(), result.sha256);
  const resultAgain = writePracticeComparisons(path, [one, intermediate, validation, mixed, train, closed], manifest);
  assert.equal(resultAgain.sha256, result.sha256);
  assert.throws(() => writePracticeComparisons(join(dir, 'duplicate.json'), [train, { ...train, id: 'other-id' }], manifest), /duplicate comparison decision/);
  assert.throws(() => writePracticeComparisons(join(dir, 'intersection.json'), [{ ...train, split: 'validation' }], manifest), /intersecting parent/);
  assert.throws(() => writePracticeComparisons(join(dir, 'secret.json'), [{ ...train, alternatives: [{ ...train.alternatives[0], observation: { sessionToken: 'private' } } as unknown as PracticeComparison['alternatives'][number]] }], manifest), /unexpected field observation/);
  assert.throws(() => writePracticeComparisons(join(dir, 'badoutcome.json'), [{ ...train, alternatives: [{ ...train.alternatives[0], outcome: { vpDiff: 1, lossDiff: 1, terminal: true } }] }], manifest), /requires win label/);
}));

test('training from synthetic unit controls is reproducible; Python/TS parity, compatibility and checksum enforced', () => temporary(dir => {
  const path = join(dir, 'dataset.json'), model = join(dir, 'model.json'), second = join(dir, 'model-second.json');
  const info = writePracticeComparisons(path, [train, validation, closed], createPracticeSplitManifest(assignments));
  const run = (output: string, rules = RULES) => spawnSync(process.env.PYTHON ?? 'python', [
    'scripts/practice/train_ranker.py', '--dataset', path, '--output', output, '--rules-version', rules,
    '--epochs', '30',
  ], { encoding: 'utf8', timeout: 30000 });
  const trained = run(model);
  assert.equal(trained.status, 0, trained.stderr);
  assert.equal(run(second).status, 0);
  assert.deepEqual(readFileSync(model), readFileSync(second));
  const checksum = readFileSync(model + '.sha256', 'utf8').trim();
  assert.equal(checksum, createHash('sha256').update(readFileSync(model)).digest('hex'));
  const loaded = loadPracticeModel(model, { rulesVersion: RULES, sha256: checksum });
  assert.equal(loaded.datasetSha256, info.sha256);
  const expectedOrder = [...loaded.parity].sort((a, b) => b.score - a.score || a.actionId.localeCompare(b.actionId)).map(a => a.actionId);
  const predictedOrder = rankPracticeAlternatives(loaded, validation.alternatives).map(a => a.actionId);
  assert.deepEqual(predictedOrder, expectedOrder);
  assert.deepEqual(predictedOrder, ['good', 'bad']);
  const metrics = loaded.metrics.validation as Record<string, { pairwiseAccuracy: number, terminalRegret: number }>;
  assert.equal(metrics.learned.pairwiseAccuracy, 1);
  assert.equal(metrics.heuristic.pairwiseAccuracy, 0);
  assert.equal(metrics.learned.terminalRegret, 0);
  assert.equal(metrics.heuristic.terminalRegret, 1);
  assert.throws(() => loadPracticeModel(model, { rulesVersion: 'other-rules', sha256: checksum }), /rules version/);
  assert.throws(() => loadPracticeModel(model, { rulesVersion: RULES, sha256: '0'.repeat(64) }), /checksum/);
  // Integrity alone cannot validate the model's embedded parity proof.
  const corrupt = JSON.parse(readFileSync(model, 'utf8'));
  corrupt.parity[0].score += 2;
  const bytes = JSON.stringify(corrupt);
  writeFileSync(model, bytes);
  assert.throws(() => loadPracticeModel(model, { rulesVersion: RULES, sha256: createHash('sha256').update(bytes).digest('hex') }), /parity mismatch/);
  assert.notEqual(run(join(dir, 'wrong.json'), 'other-rules').status, 0);
  writeFileSync(path, readFileSync(path, 'utf8').replace('decision-a', 'decision-x'));
  assert.notEqual(run(join(dir, 'bad-dataset.json')).status, 0);
}));

test('an invalid/rehashed training payload still cannot include a closed parent or an incomplete group', () => temporary(dir => {
  const path = join(dir, 'dataset.json');
  writePracticeComparisons(path, [train, validation], createPracticeSplitManifest(assignments));
  const original = JSON.parse(readFileSync(path, 'utf8'));
  for (const malformed of [
    { ...original, parents: [...original.parents, assignments[2]] },
    { ...original, groups: [ ...original.groups, { ...train, id: 'new', decisionId: 'new', alternatives: [{ ...train.alternatives[0], outcome: undefined }, train.alternatives[1]] }] },
  ]) {
    const bytes = JSON.stringify(malformed);
    writeFileSync(path, bytes);
    writeFileSync(path + '.sha256', createHash('sha256').update(bytes).digest('hex'));
    const run = spawnSync(process.env.PYTHON ?? 'python', ['scripts/practice/train_ranker.py', '--dataset', path,
      '--output', join(dir, 'invalid-model.json'), '--rules-version', RULES], { encoding: 'utf8' });
    assert.notEqual(run.status, 0);
  }
}));
