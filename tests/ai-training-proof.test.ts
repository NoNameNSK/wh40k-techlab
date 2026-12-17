import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { initial, layout, missionPack, type MatchEvent, type Snapshot } from '@techlab/protocol';
import { candidates } from '../apps/server/ai-policy.ts';
import { aiEvaluationVersion } from '../apps/server/ai-evaluation-version.ts';
import { activeTacticalPolicy as stock, type TacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { transferNovelty, transferScenario } from '../scripts/ai-transfer.ts';
import type { Fit } from '../scripts/training/cycle.ts';
import { beginFit } from '../scripts/training/fit-cache.ts';
import { signals } from '../scripts/training/signals.ts';
import { compareSignal } from '../scripts/training/compare-signal.ts';
import { digest } from '../scripts/training/journal.ts';
import { eligible, learn, policyVariant, seedsFor, simulate, visibleFrame, type Trace } from '../scripts/training/learning.ts';

const { rulesFingerprint } = await aiEvaluationVersion();
// Deliberately undervalue end-of-game points. Only the movement weights may change.
const weak = policyVariant(stock, 'movementWeights', {
  mission: .5, territory: 2, role: 2, nextTurn: 2, safety: 2, concealment: 2,
});
type Scene = {
  primary: string; marker: [number, number]; runner: [number, number]; guard: [number, number];
  move: number; version: number; visitors?: boolean;
};

// A synthetic last movement phase. Both models are unarmed. The three markers
// are neutral. Victory points come from the normal turn and battle transitions.
function trace({primary, marker, runner, guard, move, version, visitors}: Scene, baseline = weak): Trace {
  const [x, y] = marker;
  const board = layout.parse({id: 'control-' + x + '-' + y, name: 'Control', terrain: [], objectives: [
    {name: 'West', marker: {x: 9, y: 20}}, {name: 'Middle', marker: {x,y}}, {name: 'East', marker: {x: 51, y: 20}},
  ]});
  const pack = missionPack.parse({name: 'Test', dispositions: ['A', 'B'],
    primary: {A: {A: primary, B: primary}, B: {A: primary, B: primary}},
    secondary: [{id: 'centre-ground', name: 'Centre Ground'}, {id: 'cleanse', name: 'Cleanse'}],
    scoring: {primaryMax: 45, primaryPerRound: 15, secondaryMax: 45}});
  const player = () => ({mode: 'tactical' as const, disposition: 'A', primary, active: [], spent: [], earned: {}, replaced: false});
  let roster = initial;
  for (const actor of [1,2] as const) {
    const unit = visitors ? (actor === 1 ? 'Visitor' : 'Guardian') : 'Unit';
    roster = applyAction(roster, [], actor, {type: 'setRoster', roster: [{
      name: unit + ' ' + move, points: 60, models: [{
        name: 'Runner ' + move, count: 1, movement: move, oc: 1, wounds: 2, keywords: ['INFANTRY'],
        footprint: {shape: 'round', diameter: 32},
      }],
    }]}, [board], pack).state;
  }
  const state: Snapshot = {
    ...roster, layout: board, round: 5, firstPlayer: 2, active: 1, phase: 1, pending: null,
    armyFactions: visitors ? {1: 'Orks', 2: 'Necrons'} : move === 7 ?
      {1: 'Adeptus Custodes', 2: 'Adeptus Mechanicus'} : {1: 'Tyranids', 2: 'Astra Militarum'},
    setup: {sideWinner: 1, defender: 1, ready: [], declared: []},
    missions: {pack, queued: [], players: {1: player(), 2: player()}},
    scores: {1: {primary: 0, secondary: 0, cp: 0}, 2: {primary: 0, secondary: 0, cp: 0}},
    models: roster.models!.map(model => {
      const [x, y] = model.owner === 1 ? runner : guard;
      return {...model, position: {x,y}};
    }),
  };
  const events: MatchEvent[] = [{actor: 1, after: state, version, voided: false, label: 'Start'}];
  const decision = candidates({...visibleFrame(state, events, 1), tacticalPolicy: baseline})[0];
  // Passing the phase is a valid baseline choice. Keep it for the all-position audit.
  assert.ok(decision);
  const result = applyAction(state, events, 1, decision.action, [board], pack);
  events.push({actor: 1, after: result.state, version: version + 1, voided: false, label: result.label});
  const applied: Trace['applied'] = [];
  applied[1] = decision;
  return {events, applied, scenario: transferScenario(state), hash: digest(gzipSync(JSON.stringify({events})))};
}

function training(baseline = weak) {
  return [[23,20], [23.5,20], [23.5,22], [24,20]].map(([x,y], i) => trace({
    primary: 'Death Trap', marker: [27,20], runner: [x,y], guard: [42+i,20], move: 7, version: 60 + 5*i,
  }, baseline));
}

function holdout(baseline = weak) {
  const rows: Trace[] = [];
  const boards = ['Triangulation', 'Punishment', 'Smoke and Mirrors'];
  for (const [i, primary] of boards.entries()) {
    const x = [25,28,31][i], y = [16,20,25][i];
    for (const move of [6,7,8]) for (const dx of [-4,-3.5,-3,-2.5]) {
      rows.push(trace({primary, marker: [x,y], runner: [x+dx,y+1], guard: [45,y+4],
        move, visitors: true, version: 210 + rows.length}, baseline));
    }
  }
  return rows;
}

// Run the production worker against an isolated object store, never the training journal.
function runFit(home: string, train: Trace[], validation: Trace[]): Fit {
  mkdirSync(join(home, 'objects'));
  function store(value: unknown) {
    const bytes = gzipSync(JSON.stringify(value));
    const name = digest(bytes);
    writeFileSync(join(home, 'objects', name), bytes);
    return name;
  }
  function input(row: Trace) {
    const replayHash = store({events: row.events});
    assert.equal(row.hash, replayHash);
    return {match: {scenario: row.scenario, replayHash, rulesFingerprint, finished: true}, actions: store(row.applied)};
  }
  const plan = {group: 'movementWeights', base: weak, rules: rulesFingerprint};
  writeFileSync(join(home, 'fit.json'), JSON.stringify({plan, train: train.map(input), validation: validation.map(input)}));
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning',
    fileURLToPath(new URL('../scripts/training/fit.ts', import.meta.url)), home, home], {timeout: 180_000});
  return JSON.parse(readFileSync(join(home, 'fit-result.json'), 'utf8'));
}

// Include even the positions skipped by the fitter. Use each policy for its
// entire continuation and count VP once per position, not once per seed.
function points(row: Trace, tacticalPolicy: TacticalPolicy) {
  const start = row.events[0];
  const history = [start];
  const decision = candidates({...visibleFrame(start.after, history, 1), tacticalPolicy})[0];
  const results = seedsFor(start.version).map(seed => {
    const outcome = simulate(history, 1, decision, seed, tacticalPolicy);
    assert.ok(outcome, 'Incomplete continuation at ' + start.version);
    assert.equal(outcome.materialDelta, 0);
    return outcome.vp;
  });
  assert.equal(new Set(results).size, 1);
  return results[0];
}

test('a flagged move is replayed from the prior state and both outcomes survive restart', t=>{
  const home=mkdtempSync(join(tmpdir(),'ncf-replay-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const row=training()[0];
  const signal=signals(row.events,row.applied).find(s=>s.kind==='control');
  assert.ok(signal);
  assert.equal(signal.event,row.events[0].version);
  function repeat(){
    let reused=0;
    const cache=beginFit(home,JSON.stringify(weak),p=>{reused=p.reused;});
    try {
      const report=compareSignal(row,signal!,weak,cache.run);
      return {report,reused};
    } finally {cache.close();}
  }
  const first=repeat(),second=repeat();
  assert.equal(first.report.status,'better-alternative');
  assert.equal(first.report.deltaVP,9);
  assert.equal(first.reused,0);
  assert.deepEqual(second.report,first.report);
  assert.equal(second.reused,first.report.options!.length*3);
});

test('movement fit recovers a missed objective and transfers to unseen endgames', t => {
  const home = mkdtempSync(join(tmpdir(), 'ncf-proof-'));
  t.after(() => rmSync(home, {recursive: true, force: true}));
  const train = training();
  const frozen = learn('movementWeights', weak, train, []);
  assert.equal(frozen.accepted, false);
  assert.equal(frozen.candidate.movementWeights?.mission, .575);
  const validation = holdout();
  assert.equal(new Set(validation.map(row => row.hash)).size, 36);
  for (const row of validation) {
    assert.ok(transferNovelty(row.scenario, train.map(r => r.scenario)).independent);
  }
  const fit = runFit(home, train, validation);
  assert.deepEqual(fit.candidate, frozen.candidate);
  assert.ok(fit.accepted && eligible(fit.evidence));
  assert.equal(fit.evidence.seeds, 3);
  assert.notEqual(fit.candidate.version, weak.version);
  assert.equal(fit.samples.length, 4);
  assert.ok(fit.independent.every(p => validation.some(row => row.hash === p.replay)));
  for (const p of [...fit.samples, ...fit.independent]) {
    for (const option of p.options) assert.deepEqual(option.outcomes.map(o => o.seed), seedsFor(p.event));
  }
  const results = validation.map(row => ({
    mission: row.events[0].after.missions!.players![1]!.primary,
    before: points(row, weak), after: points(row, fit.candidate), stock: points(row, stock),
  }));
  for (const mission of new Set(results.map(r => r.mission))) {
    const rows = results.filter(r => r.mission === mission);
    const sum = (key: 'before'|'after'|'stock') => rows.reduce((n,r) => n+r[key], 0);
    t.diagnostic(JSON.stringify({mission, n: rows.length, before: sum('before'), after: sum('after'), stock: sum('stock')}));
  }
  const wins = results.filter(r => r.after > r.before).length;
  const losses = results.filter(r => r.after < r.before).length;
  t.diagnostic(JSON.stringify({evaluated: fit.independent.length, wins, losses, ties: results.length-wins-losses}));
  assert.ok(wins > 0);
  assert.equal(losses, 0);
});

test('the same drill cannot justify replacing the stock policy', t => {
  const result = learn('movementWeights', stock, training(stock), holdout(stock));
  t.diagnostic(JSON.stringify({stockSamples: result.samples.length, changed: result.evidence.changed}));
  assert.ok(result.evidence.complete);
  assert.equal(result.accepted, false);
});

test('no gain or reused data blocks the same fitted policy', () => {
  const train = training();
  const control: Trace[] = [];
  for (const dx of [-4,-3.5,-3,-2.5]) for (const dy of [0,1,2]) {
    control.push(trace({primary: 'Locate and Deny', marker: [32,22], runner: [32+dx,22+dy],
      guard: [49+2*(dx+4),21+dy], move: 8, version: 90+5*control.length}));
  }
  const flat = learn('movementWeights', weak, train, control);
  assert.ok(flat.evidence.changed && flat.evidence.complete);
  assert.equal(flat.candidate.movementWeights?.mission, .575);
  assert.ok(new Set(flat.independent.map(row => row.replay)).size >= 2);
  assert.ok(flat.independent.length >= 4 && flat.independent.every(p => p.before === p.after));
  assert.equal(flat.accepted, false);
  const reused = learn('movementWeights', weak, train, train);
  assert.equal(reused.evidence.complete, false);
  assert.equal(reused.accepted, false);
});
