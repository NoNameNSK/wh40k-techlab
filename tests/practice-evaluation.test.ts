import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  artifactFingerprint, bootstrapScenarioInterval, canonicalEvaluationJSON, createEvaluationManifest, evaluateManifest,
  evaluationFingerprint, evaluationScenarioKey, initializeModelRegistry, pinPracticeSessionModel, promoteEvaluatedModel,
  recheckEvaluation, rollbackEvaluatedModel, sizeClosedSeries, summarizeHumanEvaluation, verifyEvaluationManifest,
  type EvaluationAssignment, type EvaluationGameResult, type EvaluationManifest, type EvaluationManifestInput,
  type EvaluationPlayerResult, type EvaluationScenario, type EvaluatedModel,
} from '../apps/server/practice/evaluation.ts';

// Synthetic *evaluator contract* fixtures only, not WH40K strength evidence.
const hash = (text: string) => artifactFingerprint(text);
const clone = <T>(obj: T): T => structuredClone(obj);
const rulesVersion = 'fixture-engine-rules';
const baseline: EvaluatedModel = { id: 'baseline', fingerprint: hash('baseline model'), rulesVersion };
const candidate: EvaluatedModel = { id: 'candidate', fingerprint: hash('candidate model'), rulesVersion };
const scenario = (i: number): EvaluationScenario => ({
  id: 'scenario-' + i, parentGameIds: ['source-' + i], seed: 100 + i,
  rosters: [
    { id: 'a-' + i, fingerprint: hash('roster a ' + i), faction: 'A', detachment: 'alpha-' + (i % 2) },
    { id: 'b-' + i, fingerprint: hash('roster b ' + i), faction: 'B', detachment: 'beta-' + (i % 2) },
  ],
  mission: { id: 'mission-' + (i % 2), fingerprint: hash('mission-' + (i % 2)) },
  layout: { id: 'layout-' + (i % 3), fingerprint: hash('layout-' + (i % 3)) },
});
const input = (): EvaluationManifestInput => ({
  id: 'closed-fixture-1', rulesVersion, candidate, incumbent: baseline,
  budget: { decisionMs: 100, maxSimulationsPerDecision: 10, maxDecisionsPerGame: 2000, maxGameMs: 60000 },
  scenarios: [scenario(1), scenario(2), scenario(3), scenario(4)],
  trainingLineage: { parentGameIds: ['train-parent'], scenarioKeys: [hash('train config')] },
  validationLineage: { parentGameIds: ['validation-parent'], scenarioKeys: [hash('validation config')] },
  pilot: [
    { scenarioKey: hash('pilot config 1'), parentGameIds: ['pilot parent 1'], gameScores: [1, 0, 1, 0], resultsFingerprint: hash('pilot results 1') },
    { scenarioKey: hash('pilot config 2'), parentGameIds: ['pilot parent 2'], gameScores: [.5, .5, .5, .5], resultsFingerprint: hash('pilot results 2') },
  ],
  criterion: { targetEffect: .25, minimumScenarios: 4, bootstrapSamples: 4000, bootstrapSeed: 123, p95DecisionMs: 80, maxFallbackRate: .25 },
  correctnessEvidenceFingerprint: hash('correctness evidence fixture'),
});
const manifest = () => createEvaluationManifest(input());
function player(assignment: EvaluationAssignment, actor: 'candidate' | 'incumbent', totalVp: number): EvaluationPlayerResult {
  return {
    model: clone(assignment[actor]), seat: actor === 'candidate' ? assignment.candidateSeat : assignment.candidateSeat === 1 ? 2 : 1,
    budget: clone(assignment.budget), primaryVp: totalVp - 10, secondaryVp: 10, otherVp: 0, totalVp,
    preventedScoringOpportunities: null,
    decisions: Array.from({ length: 20 }, (_, i) => ({ durationMs: 10 + i, simulations: 3, fallback: i === 19 })),
    sentIllegalCommands: 0, commandErrors: 0,
  };
}
function game(m: EvaluationManifest, assignment: EvaluationAssignment, outcome: number): EvaluationGameResult {
  const [a, b] = outcome === 1 ? [75, 35] : outcome === .5 ? [55, 55] : [35, 75];
  return { assignmentId: assignment.id, manifestFingerprint: m.fingerprint, scenarioKey: assignment.scenarioKey,
    rulesVersion: m.rulesVersion, seed: assignment.seed, firstSeat: assignment.firstSeat, candidateArmy: assignment.candidateArmy,
    status: 'completed', engineFinished: true, elapsedMs: 2000,
    candidate: player(assignment, 'candidate', a), incumbent: player(assignment, 'incumbent', b),
    terminalStateFingerprint: hash('end ' + assignment.id), replayFile: 'fixture/' + assignment.id + '.json',
    replayFingerprint: hash('replay ' + assignment.id), replayVerified: true };
}
const all = (m: EvaluationManifest, outcome: number) => m.assignments.map(a => game(m, a, outcome));

test('canonical manifests: stable hashes, deterministic serialization and deep immutable plan', () => {
  assert.equal(canonicalEvaluationJSON({ b: 2, a: [3, { d: 5, c: 4 }] }), '{"a":[3,{"c":4,"d":5}],"b":2}');
  assert.equal(evaluationFingerprint({a:1,b:2}), evaluationFingerprint({b:2,a:1}));
  assert.throws(() => evaluationFingerprint({ a: Infinity }), /Non-finite/);
  const a = manifest(), b = manifest();
  assert.deepEqual(a, b);
  assert.ok(verifyEvaluationManifest(a));
  assert.equal(a.assignments.length, 16);
  assert.ok(Object.isFrozen(a.scenarios[0].rosters[0]));
  const changed = clone(a);
  changed.assignments[0].candidateSeat = 2;
  assert.equal(verifyEvaluationManifest(changed), false);
  assert.throws(() => evaluateManifest(changed, []), /Manifest integrity/);
  assert.equal(verifyEvaluationManifest({ ...a, criterion: { ...a.criterion, targetEffect: .15 } }), false);
});

test('each scenario covers four army/first-player combinations and balanced room seats, fixed equal resources', () => {
  const m = manifest();
  for (const s of m.scenarios) {
    const games = m.assignments.filter(a => a.scenarioId === s.id);
    assert.equal(games.length, 4);
    assert.deepEqual(new Set(games.map(a => [a.candidateArmy, a.candidateSeat === a.firstSeat].join(','))),
      new Set(['0,false','0,true','1,false','1,true']));
    assert.deepEqual(games.map(a => a.candidateSeat).sort(), [1,1,2,2]);
    for (const a of games) {
      assert.deepEqual(a.seatRosters[a.candidateSeat-1], s.rosters[a.candidateArmy]);
      assert.deepEqual(a.seatRosters[(a.candidateSeat===1?2:1)-1], s.rosters[1-a.candidateArmy]);
      assert.equal(a.seed, s.seed);
      assert.deepEqual(a.budget, m.budget);
    }
  }
});

test('pilot sizing uses grouped variance, predeclared effect, nonzero degenerate floor and refuses undersized holdout', () => {
  const i = input();
  const low = sizeClosedSeries(i.pilot, .25, 4);
  assert.equal(low.requiredScenarios, 4);
  assert.equal(low.sampleStandardDeviation, 0);
  assert.equal(low.sizingStandardDeviation, .1);
  const variable = [ { ...i.pilot[0], gameScores: [1,1,1,1] as const }, { ...i.pilot[1], gameScores: [0,0,0,0] as const } ];
  const high = sizeClosedSeries(variable, .10, 4);
  assert.ok(high.requiredScenarios > low.requiredScenarios);
  assert.throws(() => sizeClosedSeries(i.pilot.slice(0,1), .25, 2), /Require >=2/);
  assert.throws(() => sizeClosedSeries([i.pilot[0],i.pilot[0]], .25, 4), /Duplicate/);
  assert.throws(() => createEvaluationManifest({ ...i, scenarios: i.scenarios.slice(0,3) }), /Insufficient independent scenarios/);
});

test('closed split blocks parent lineage and reversed roster/config leakage before first game', () => {
  const i = input();
  const target = i.scenarios[0];
  assert.throws(() => createEvaluationManifest({ ...i, trainingLineage: {
    parentGameIds: [...i.trainingLineage.parentGameIds, target.parentGameIds[0]], scenarioKeys: i.trainingLineage.scenarioKeys,
  } }), /Data leakage\/duplicate parent/);
  const swapped = { ...target, id: 'other-id', seed: 999, parentGameIds: ['other parent'],
    rosters: [target.rosters[1], target.rosters[0]] as const };
  assert.equal(evaluationScenarioKey(target), evaluationScenarioKey(swapped));
  assert.throws(() => createEvaluationManifest({ ...i, validationLineage: {
    parentGameIds: i.validationLineage.parentGameIds, scenarioKeys: [evaluationScenarioKey(swapped)],
  } }), /Data leakage\/duplicate closed scenario/);
  assert.throws(() => createEvaluationManifest({ ...i, scenarios: [...i.scenarios, swapped] }), /duplicate closed scenario/);
  assert.throws(() => createEvaluationManifest({ ...i, scenarios: [target, ...i.scenarios.slice(1).map((s,j) =>
    j === 0 ? { ...s, parentGameIds: target.parentGameIds } : s)] }), /duplicate parent/);
  assert.throws(() => createEvaluationManifest({ ...i, pilot: i.pilot.map((p,j) =>
    j===0 ? { ...p, scenarioKey: evaluationScenarioKey(target) } : p) }), /duplicate closed scenario/);
});

test('group-level bootstrap preserves covariance of the four related games; draws score half', () => {
  assert.deepEqual(bootstrapScenarioInterval([-.5, .5], 4000, 91), [-.5,.5]);
  assert.deepEqual(bootstrapScenarioInterval([0,0,0,0], 4000, 91), [0,0]);
  const m = manifest(), games = m.assignments.map((a,j) => game(m,a, j < 4 ? 1 : j < 8 ? 0 : .5));
  const report = evaluateManifest(m,games);
  assert.equal(report.advantage, 0);
  assert.equal(report.summary.matchScore, .5);
  assert.equal(report.summary.wins, 4);
  assert.equal(report.summary.draws, 8);
  assert.equal(report.summary.losses, 4);
  assert.equal(report.summary.meanVpDifference, 0);
  assert.equal(report.summary.meanCandidatePreventedScoring, null);
  assert.equal(report.verdict, 'inconclusive');
  assert.ok(report.confidence95![0] < 0 && report.confidence95![1] > 0);
  assert.deepEqual(report.confidence95, bootstrapScenarioInterval([.5, -.5, 0, 0], m.criterion.bootstrapSamples, m.criterion.bootstrapSeed));
});

test('fully completed series computes a deterministic report with separate seats, armies, missions, timing and no false human claim', () => {
  const m = manifest(), games = all(m,1);
  const report = evaluateManifest(m,games);
  assert.equal(report.verdict, 'promote');
  assert.equal(report.scheduledGames,16);
  assert.equal(report.validCompletedGames,16);
  assert.equal(report.completedScenarios,4);
  assert.equal(report.advantage,.5);
  assert.deepEqual(report.confidence95,[.5,.5]);
  assert.equal(report.summary.meanVpDifference,40);
  assert.equal(report.summary.meanCandidatePrimary,65);
  assert.equal(report.summary.meanIncumbentSecondary,10);
  assert.equal(report.byFaction.A.games,8);
  assert.equal(report.bySeat['1'].games,8);
  assert.equal(report.byFirst['candidate-first'].games,8);
  assert.deepEqual(report.diversity.factions,['A','B']);
  assert.equal(report.diversity.rosterFingerprints.length,8);
  assert.equal(report.candidateTiming.p95Ms,28);
  assert.equal(report.candidateTiming.fallbackRate,.05);
  assert.ok(recheckEvaluation(m,games,report));
  assert.deepEqual(evaluateManifest(m,[...games].reverse()),report);
  assert.equal(recheckEvaluation(m,games,{ ...report, advantage:.4 }),false);
  assert.match(summarizeHumanEvaluation([]).limitation,/No real human matches/);
});

test('missing, duplicate, stalled, timeout, illegal, unverified, changed rules/seed or budget prevent promotion', () => {
  const m = manifest(), good = all(m,1);
  const invalid = (games: EvaluationGameResult[], code: string) => {
    const report=evaluateManifest(m,games);
    assert.equal(report.verdict,'invalid',JSON.stringify(report.issues));
    assert.ok(report.issues.some(i => i.code === code), JSON.stringify(report.issues));
    assert.equal(report.confidence95,null);
  };
  invalid(good.slice(1),'missing');
  invalid([...good,good[0]],'duplicate');
  for (const [code, patch] of [
    ['incomplete', { status:'stalled', error:'fixture timeout' }],
    ['incomplete', { status:'timeout' }],
    ['incomplete', { engineFinished:false }],
    ['assignment-mismatch',{ rulesVersion:'different' }],
    ['assignment-mismatch',{ seed:999 }],
    ['assignment-mismatch',{ firstSeat:good[0].firstSeat===1?2:1 }],
    ['replay-integrity',{ replayVerified:false }],
    ['replay-integrity',{ replayFingerprint:'not-sha' }],
    ['game-budget',{ elapsedMs:1000000 }],
  ] as const) invalid([{...good[0],...patch},...good.slice(1)],code);
  invalid([{...good[0],candidate:{...good[0].candidate,sentIllegalCommands:1}},...good.slice(1)],'illegal-command');
  invalid([{...good[0],candidate:{...good[0].candidate,commandErrors:1}},...good.slice(1)],'illegal-command');
  invalid([{...good[0],candidate:{...good[0].candidate,totalVp:999}},...good.slice(1)],'invalid-score');
  invalid([{...good[0],incumbent:{...good[0].incumbent,budget:{...m.budget,decisionMs:50}}},...good.slice(1)],'unequal-budget');
  invalid([{...good[0],candidate:{...good[0].candidate,decisions:[{durationMs:101,simulations:1,fallback:false}]}},...good.slice(1)],'decision-budget');
  invalid([{...good[0],candidate:{...good[0].candidate,decisions:[{durationMs:50,simulations:11,fallback:false}]}},...good.slice(1)],'decision-budget');
  invalid([{...good[0],replayFile:good[1].replayFile},...good.slice(1)],'duplicate-replay');
});

test('predeclared p95 and fallback gates can reject a statistically winning series', () => {
  const m = manifest(), good = all(m,1);
  const slow = good.map(g => ({...g,candidate:{...g.candidate,decisions:Array.from({length:20},() => ({durationMs:90,simulations:1,fallback:false}))}}));
  const slowReport = evaluateManifest(m,slow);
  assert.equal(slowReport.verdict,'rejected');
  assert.deepEqual(slowReport.confidence95,[.5,.5]);
  assert.ok(slowReport.issues.some(i => i.code==='p95'));
  const fallback = good.map(g => ({...g,candidate:{...g.candidate,decisions:g.candidate.decisions.map(d=>({...d,fallback:true}))}}));
  const report = evaluateManifest(m,fallback);
  assert.equal(report.verdict,'rejected');
  assert.ok(report.issues.some(i=>i.code==='fallback-rate'));
});

test('independently recomputed admission preserves incumbent on draw, loss and invalid; promotes only verified win; rollback keeps old sessions pinned', () => {
  const m = manifest();
  const registry=initializeModelRegistry(baseline,m.correctnessEvidenceFingerprint);
  const original=pinPracticeSessionModel(registry,'before');
  for (const games of [all(m,.5),all(m,0),all(m,1).slice(1)]) {
    const report=evaluateManifest(m,games);
    assert.strictEqual(promoteEvaluatedModel(registry,m,games,report),registry);
  }
  const good=all(m,1), report=evaluateManifest(m,good);
  assert.throws(()=>promoteEvaluatedModel(registry,m,good,{...report,verdict:'inconclusive'}),/Stale or incompatible/);
  const promoted=promoteEvaluatedModel(registry,m,good,report);
  assert.equal(promoted.active.id,'candidate');
  assert.equal(registry.active.id,'baseline');
  assert.throws(()=>promoteEvaluatedModel(promoted,m,good,report),/Stale or incompatible/);
  const later=pinPracticeSessionModel(promoted,'after');
  const rolled=rollbackEvaluatedModel(promoted,'baseline');
  assert.equal(pinPracticeSessionModel(rolled,'new').model.id,'baseline');
  assert.equal(original.model.id,'baseline');
  assert.equal(later.model.id,'candidate');
  assert.throws(()=>rollbackEvaluatedModel(rolled,'unknown'),/Unknown or incompatible/);
});

test('human-game evidence is separate and never claims tournament strength from simulations', () => {
  const sample = summarizeHumanEvaluation([{
    participantAlias:'experienced-1', experience:'league player, self reported', candidateModel:candidate,
    rulesVersion, scenarioId:'human-scenario', candidateSeat:1, firstSeat:2, candidateVp:61,humanVp:69,
    conditions:'local match; fixed deck; same roster restrictions', replayFingerprint:hash('human replay fixture'),
  }]);
  assert.equal(sample.games,1);
  assert.equal(sample.losses,1);
  assert.equal(sample.meanVpDifference,-8);
  assert.match(sample.limitation,/not established/);
  assert.ok(sample.experience[0].includes('self reported'));
});
