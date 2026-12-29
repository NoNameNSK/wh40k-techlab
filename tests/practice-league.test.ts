import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initial, layout, missionPack, type ModelProfile, type Seat, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { generateCandidates, decisionOwners, type Candidate } from '../apps/server/practice/candidates.ts';
import { PracticeSimulator, contentHash, type Action, type PracticeConfig } from '../apps/server/practice/simulator.ts';
import {
  comparePracticeAlternatives, createPracticeLeaguePlan, defaultPracticeOpponentPool,
  practiceActionId, runPracticeLeague, type ComparisonOptions, type LeaguePolicy,
} from '../apps/server/practice/league.ts';
import { practiceFeatureVector, PRACTICE_FEATURE_NAMES, type PracticeFeatures } from '../apps/server/practice/learning.ts';

const rect = (x1: number, y1: number, x2: number, y2: number) =>
  [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
const board = layout.parse({
  id: 'league-fixture', name: 'Independent scoring test', terrain: [],
  zones: { defender: rect(0, 0, 10, 44), attacker: rect(40, 0, 60, 44) },
  objectives: [{ name: 'Домашняя цель защитника 1', marker: { x: 5, y: 30 } },
    { name: 'Центральная цель 2', marker: { x: 15, y: 20 } },
    { name: 'Домашняя цель атакующего 3', marker: { x: 55, y: 20 } }],
});
const pack = missionPack.parse({
  name: 'League fixture', dispositions: ['A', 'B'], primary: { A: { A: 'Battlefield Dominance', B: 'Battlefield Dominance' }, B: { A: 'Battlefield Dominance', B: 'Battlefield Dominance' } },
  secondary: [{ id: 'cleanse', name: 'Cleanse' }, { id: 'plunder', name: 'Plunder' }],
});
const config: PracticeConfig = { rulesVersion: 'league-fixture-rules-v1', layouts: [board], missionPack: pack };
const infantry: ModelProfile = {
  name: 'Infantry', count: 1, movement: 6, oc: 2, wounds: 2, keywords: ['Infantry'],
  footprint: { shape: 'round', diameter: 32 },
};
function fixture(round = 2, active: Seat = 1, phase = 1, ownX = 10) {
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Holder', points: 100, models: [infantry] }] }).state;
  const state = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', points: 100, models: [{ ...infantry, oc: 1 }] }] }).state;
  state.models!.find(m => m.owner === 1)!.position = { x: ownX, y: 20 };
  state.models!.find(m => m.owner === 2)!.position = { x: 18.3, y: 20 };
  const common = { mode: 'fixed' as const, active: [], spent: [], earned: {}, replaced: false, primary: 'Battlefield Dominance' };
  return new PracticeSimulator(config, {
    ...state, layout: board, firstPlayer: 1, active, round, phase,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    missions: { pack, queued: [], players: { 1: { ...common }, 2: { ...common } } },
  }, 9991);
}
// Fixture-only deterministic pass policy. It chooses actual engine-validated
// commands, never adjusts score or dice. Used to isolate the movement effect.
const pass: LeaguePolicy = (state, seat, opts) => {
  const choices = generateCandidates(state, seat, { layouts: opts.layouts, missionPack: opts.missionPack });
  return choices.find(c => ['request', 'approve', 'finishReaction', 'settleTurnMissions'].includes(c.action.type))?.action ??
    choices.find(c => c.kind === 'pass')?.action ?? choices[0]?.action;
};
const move = (x: number, y = 20): Action => ({ type: 'moveUnit', id: '1-0-0-0', position: { x, y } });
const good = move(12.5), bad = move(8), secondBad = move(9, 21);
const candidate = (action: Action): Candidate => ({ action, reason: 'prepared scoring test', kind: 'movement', validation: 'engine' });
const features = practiceFeatureVector(Object.fromEntries(PRACTICE_FEATURE_NAMES.map(n => [n, 0])) as PracticeFeatures);
const comparisonOptions = (extra: Partial<ComparisonOptions> = {}): ComparisonOptions => ({
  parentGameId: 'prepared-parent', scenarioId: 'prepared-position', split: 'train',
  decisionId: 'decision-a', generatorVersion: 'generator-test',
  opponent: { id: 'baseline', version: 'baseline-v1', style: 'balanced' },
  seeds: [1001, 1002], maxCommands: 120, maxAlternatives: 3,
  policy: pass,
  generate: (_s, _seat, options) => (options.expanded ? [bad, secondBad, good] : [bad, secondBad]).map(candidate),
  measure: (_s, _seat, action) => ({ features, heuristic: practiceActionId(action) === practiceActionId(bad) ? 20 : 0 }),
  ...extra,
});

test('actual engine alternative forks run through the enemy turn; measured generator miss differs from rank error', async () => {
  const source = fixture();
  const digest = contentHash(source.tape()), snapshot = source.snapshot();
  const result = await comparePracticeAlternatives(source, 1, comparisonOptions());
  assert.equal(result.diagnosis.status, 'verified-comparison', JSON.stringify(result.audit.map(a => ({ status: a.status, reason: a.reason, commands: a.commands }))));
  assert.equal(result.diagnosis.endpoint, 'opponent-turn-end');
  assert.equal(result.diagnosis.generationMiss, true);
  assert.equal(result.diagnosis.bestExpanded, practiceActionId(good));
  assert.ok(result.diagnosis.generationRegret! > 0);
  assert.equal(result.groups.length, 2);
  for (const group of result.groups) {
    assert.ok(group.alternatives.every(a => a.outcome));
    const outcomes = Object.fromEntries(group.alternatives.map(a => [a.actionId, a.outcome!.vpDiff]));
    assert.ok(outcomes[practiceActionId(good)] > outcomes[practiceActionId(bad)]);
  }
  for (const proof of result.audit) {
    assert.ok(proof.steps.some(step => step.actor === 2));
    assert.ok(proof.steps.some(step => step.vp?.some(v => v.category === 'primary')) || proof.actionId === practiceActionId(good));
  }
  assert.equal(contentHash(source.tape()), digest);
  assert.deepEqual(source.snapshot(), snapshot);
  // Same good action present in ordinary list but incorrectly ranked.
  const secondPosition = fixture(3, 1, 1, 9.5);
  const rank = await comparePracticeAlternatives(secondPosition, 1, comparisonOptions({
    decisionId: 'decision-b',
    generate: () => [bad, good].map(candidate),
  }));
  assert.equal(rank.diagnosis.status, 'verified-comparison');
  assert.equal(rank.diagnosis.rankingError, true);
  assert.ok(rank.diagnosis.rankingRegret! > 0);
  assert.equal(rank.diagnosis.bestOrdinary, practiceActionId(good));
  assert.notEqual(rank.diagnosis.generationMiss, true);
});
test('incomplete continuation excludes every seed label and cannot mutate source', async () => {
  const source = fixture();
  const digest = contentHash(source.tape());
  const result = await comparePracticeAlternatives(source, 1, comparisonOptions({ maxCommands: 1 }));
  assert.equal(result.diagnosis.status, 'incomplete-comparison');
  assert.ok(result.audit.every(a => a.status === 'incomplete' && a.reason === 'command budget exhausted'));
  assert.ok(result.groups.every(g => g.alternatives.every(a => !a.outcome)));
  assert.equal(contentHash(source.tape()), digest);
});
test('league pause/resume checkpoint does not replay assignments or change incumbent; corruption rejected', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'techlab-league-'));
  try {
    const pool = defaultPracticeOpponentPool('test-baseline');
    assert.deepEqual(pool.map(o => o.style), ['balanced', 'aggressive', 'defensive', 'shooting', 'assault', 'missions']);
    const plan = createPracticeLeaguePlan({
      cycleId: 'prepared-cycle', rulesVersion: config.rulesVersion, generatorVersion: 'generator-test',
      incumbent: { id: 'incumbent', version: 'test-baseline', style: 'balanced' }, opponents: pool,
      assignments: [
        { id: 'a', parentGameId: 'parent-a', scenarioId: 'position-a', split: 'train', seed: 100, learnerSeat: 1, opponentId: 'aggressive' },
        { id: 'b', parentGameId: 'parent-b', scenarioId: 'position-b', split: 'validation', seed: 200, learnerSeat: 2, opponentId: 'missions' },
      ],
      budgetMs: 1000, maxGameCommands: 100, comparisonSeeds: [1001, 1002],
      maxAlternatives: 3, maxContinuationCommands: 50, maxDecisionsPerGame: 1, continuationTimeoutMs: 60000,
    });
    let calls = 0;
    const deps = {
      config: () => config, policy: pass,
      play: async () => {
        calls++;
        const sim = fixture(5, 2, 4);
        // Actual engine final turn/score lifecycle, not a forged final score.
        for (let i = 0; i < 40 && !sim.finished; i++) {
          const s = sim.snapshot(), owner = decisionOwners(s)[0];
          assert.ok(owner);
          const action = await pass(sim.observe(owner), owner, { style: 'balanced', budgetMs: 1000, layouts: config.layouts, missionPack: pack });
          assert.ok(action && 'type' in action);
          await sim.dispatch(owner, action as Action);
        }
        assert.ok(sim.finished, 'fixture must reach actual engine terminal state');
        return sim;
      },
    };
    const first = await runPracticeLeague(plan, dir, deps, { maxNewGames: 1, collect: false });
    assert.equal(first.finishedGames, 1);
    assert.equal(first.pendingGames, 1);
    assert.equal(calls, 1);
    const second = await runPracticeLeague(plan, dir, deps, { collect: false });
    assert.equal(second.finishedGames, 2);
    assert.equal(second.pendingGames, 0);
    assert.equal(calls, 2);
    assert.equal(second.byOpponent.aggressive.completed, 1);
    assert.equal(second.byOpponent.missions.completed, 1);
    assert.equal(second.activeModelChanged, false);
    assert.deepEqual(second.incumbent, plan.incumbent);
    assert.deepEqual(await runPracticeLeague(plan, dir, deps, { collect: false }), second);
    assert.equal(calls, 2);
    const checkpoint = join(dir, 'games', readdirSync(join(dir, 'games'))[0]);
    const body = JSON.parse(readFileSync(checkpoint, 'utf8'));
    body.content.commands++;
    writeFileSync(checkpoint, JSON.stringify(body));
    await assert.rejects(runPracticeLeague(plan, dir, deps, { collect: false }), /integrity mismatch/);
    assert.throws(() => createPracticeLeaguePlan({
      ...plan, assignments: [...plan.assignments, { ...plan.assignments[0], id: 'other', split: 'validation' }],
    }), /duplicate or intersecting parent/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an archived opponent with a pinned digest is not silently replaced by baseline', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'techlab-league-archive-'));
  try {
    const archive = { id: 'old-candidate', version: 'candidate-v1', style: 'balanced' as const, modelSha256: 'a'.repeat(64) };
    const pool = defaultPracticeOpponentPool('test-baseline', [archive]);
    const plan = createPracticeLeaguePlan({
      cycleId: 'archive-cycle', rulesVersion: config.rulesVersion, generatorVersion: 'generator-test',
      incumbent: { id: 'incumbent', version: 'test-baseline', style: 'balanced' },
      opponents: pool, assignments: [
        { id: 'a', parentGameId: 'p-a', scenarioId: 'position-a', split: 'train', seed: 100, learnerSeat: 1, opponentId: archive.id },
      ],
      budgetMs: 1000, maxGameCommands: 100, comparisonSeeds: [1001, 1002],
      maxAlternatives: 3, maxContinuationCommands: 50, maxDecisionsPerGame: 1, continuationTimeoutMs: 60000,
    });
    let started = false;
    await assert.rejects(runPracticeLeague(plan, dir, {
      config: () => config, policy: pass, play: async () => { started = true; return fixture(); },
    }), /missing or incompatible pinned opponent model/);
    assert.equal(started, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
