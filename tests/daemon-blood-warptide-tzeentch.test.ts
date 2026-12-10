import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardModelProfile, cpTurn, daemonDetachmentAbilityOptions, deadlyDemiseValue, initial, layout,
  movementPhaseKey, stratagemDiscounts, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { increasedDetectionRange } from '../packages/protocol/sight.ts';
import { applyAction } from '../apps/server/match.ts';
import { withEvaluationSeed, withRecordedMatchRandom } from '../apps/server/match-random.ts';

const khorne = ['LEGIONES DAEMONICA', 'KHORNE', 'MONSTER', 'CHARACTER'];
const tzeentch = ['LEGIONES DAEMONICA', 'TZEENTCH', 'MONSTER', 'CHARACTER'];
const profile: ModelProfile = { name: 'Model', count: 1, movement: 8, wounds: 12, toughness: 5, save: 5,
  leadership: 7, oc: 3, keywords: [], rules: [], footprint: { shape: 'round', diameter: 32 },
  weapons: [
    { name: 'Claws', range: null, count: 1, attacks: 1, hit: 3, strength: 5, ap: 0, damage: 1, keywords: [] },
    { name: 'Bolt', range: 30, count: 1, attacks: 1, hit: 3, strength: 5, ap: 0, damage: 1, keywords: [] },
  ] };

function scenario(detachment: string, enhancement: string, keywords: string[], rules: string[] = []): Snapshot {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    { name: 'Bearer', enhancements: enhancement ? [enhancement] : [], models: [{ ...profile, keywords, rules }] },
    { name: 'Friend', models: [{ ...profile, keywords }] },
  ] }).state;
  const state = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...profile, wounds: 1, toughness: 1, save: 6, oc: 1, keywords: ['INFANTRY'] }] },
  ] }).state;
  const [bearer, friend, foe] = state.models!;
  bearer.position = { x: 12, y: 12 };
  friend.position = { x: 35, y: 35 };
  foe.position = { x: 13.5, y: 12 };
  return { ...state, firstPlayer: 1, active: 1, round: 2, phase: 4,
    setup: { ready: [1, 2], sideWinner: 1, defender: 1, formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } },
    fightMovement: { phase: '2:1:4', pileIn: { moved: [], passes: [1, 2] },
      consolidate: { moved: [], passes: [1, 2] } } };
}

function fight(state: Snapshot) {
  return applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: '1-0-0-0', target: '2-0-0-0', weapon: 0 }).state;
}

test('Murdercall offers one grounded Khorne unit a D6 Surge after the enemy moves within 8 inches', () => {
  const state = scenario('Blood Legion', '', khorne);
  state.active = 2;
  state.phase = 1;
  state.models![1].position = { x: 16, y: 15 };
  state.models![2].position = { x: 24, y: 12 };
  const move = { type: 'placeModel', id: '2-0-0-0', position: { x: 19, y: 12 } } as const;
  const offered = applyAction(state, [], 2, move).state;
  assert.deepEqual(offered.proximityMove?.options.map(({ rule, unit }) => [rule, unit]),
    [['Murdercall', '1-0'], ['Murdercall', '1-1']]);
  const accepted = withRecordedMatchRandom([4], () => applyAction(offered, [], 1,
    { type: 'acceptProximityMove', unit: '1-0', surgeTarget: '2-0' })).state;
  assert.deepEqual(accepted.proximityMove?.options.map(({ unit, limit }) => [unit, limit]), [['1-0', 4]]);
  state.models![0].position = { x: 6, y: 12 };
  state.models![1].position = { x: 6, y: 15 };
  assert.equal(applyAction(state, [], 2, move).state.proximityMove, undefined);
});

test('Blood Tainted secures a marker after killing an enemy that started the phase in range', () => {
  const state = scenario('Blood Legion', '', khorne);
  state.layout = layout.parse({ id: 'blood-tainted', name: 'Blood Tainted', terrain: [],
    objectives: [{ name: 'Marker', marker: { x: 12, y: 12 } }] });
  state.rosterStratagemEffects = { 'Blood Tainted at start:2-0': '2:1:4/0' };
  const shot = withRecordedMatchRandom([4, 4, 1], () => applyAction(fight(state), [], 2, { type: 'approve' })).state;
  assert.equal(shot.rosterStratagemEffects?.['Blood Tainted claim:0:1-0'], '2:1:4');
  const request = applyAction(shot, [], 1, { type: 'request' }).state;
  const own = applyAction(request, [], 1, { type: 'approve' }).state;
  const end = applyAction(own, [], 2, { type: 'approve' }).state;
  assert.equal(end.objectiveState?.[0].secured, 1);
  assert.equal(end.objectiveState?.[0].securedEffect, 'blood-tainted');
});

test('Fury’s Cage costs D3+1 mortal wounds and adds both melee rerolls', () => {
  const state = scenario('Blood Legion', 'Fury’s Cage', khorne);
  state.fightActivation = { phase: movementPhaseKey(state), unit: '1-0' };
  assert.ok(daemonDetachmentAbilityOptions(state, 1, '1-0-0-0').some(option => option.rule === 'Fury’s Cage'));
  const used = withRecordedMatchRandom([4], () => applyAction(state, [], 1,
    { type: 'useDaemonDetachmentAbility', id: '1-0-0-0', rule: 'Fury’s Cage' })).state;
  assert.equal(used.models![0].wounds, 9);
  assert.ok(!daemonDetachmentAbilityOptions(used, 1, '1-0-0-0').some(option => option.rule === 'Fury’s Cage'));
  const report = withRecordedMatchRandom([1, 4, 1, 4, 1], () => applyAction(fight(used), [], 2, { type: 'approve' })).state.lastShot;
  assert.equal(report?.dicePools?.[0].hitRerolls[0]?.source, 'Fury’s Cage');
  assert.equal(report?.dicePools?.[0].woundRerolls[0]?.source, 'Fury’s Cage');
  assert.equal(report?.dicePools?.[0].hits, 1);
  assert.equal(report?.dicePools?.[0].wounds, 1);
});

test('Gateway Unto Damnation explodes on a 2 and upgrades to D3+3 after the bearer destroys a unit', () => {
  const state = scenario('Blood Legion', 'Gateway Unto Damnation', khorne, ['Deadly Demise 1']);
  const [bearer, friend] = state.models!;
  friend.position = { x: 16, y: 12 };
  assert.equal(deadlyDemiseValue(state, bearer), '1');
  const shot = withRecordedMatchRandom([4, 4, 1], () => applyAction(fight(state), [], 2, { type: 'approve' })).state;
  const destroyed = shot.models![0];
  assert.equal(deadlyDemiseValue(shot, destroyed), 'D3+3');
  destroyed.wounds = 0;
  shot.deadlyDemise = [destroyed.id];
  const blast = withRecordedMatchRandom([2, 4], () => applyAction(shot, [], 1, { type: 'resolveDeadlyDemise', id: destroyed.id }));
  assert.match(blast.label, /Gateway Unto Damnation · 2\+/);
  assert.equal(blast.state.models![1].wounds, 7);
});

test('Soul-hungry Slaughterers discounts both reaction stratagems only for the upgraded Battleline unit', () => {
  const state = scenario('Warptide', 'Soul-hungry Slaughterers (Upgrade)', ['LEGIONES DAEMONICA', 'BATTLELINE']);
  for (const context of ['fireOverwatch', 'heroicIntervention'] as const) {
    assert.equal(stratagemDiscounts(state, 1, '1-0', context).get('soulHungry:1-0')?.name, 'Soul-hungry Slaughterers');
    assert.equal(stratagemDiscounts(state, 1, '1-1', context).size, 0);
  }
  assert.equal(stratagemDiscounts(state, 1, '1-0', 'commandReroll').size, 0);
  state.models![2].position = { x: 18, y: 12 };
  state.active = 2;
  state.scores = { 1: { cp: 1, primary: 0, secondary: 0 } };
  state.pending = { type: 'transition', reaction: 1, approvals: [] };
  const discount = 'soulHungry:1-0';
  const overwatch = applyAction({ ...state, phase: 1 }, [], 1,
    { type: 'declareOverwatch', id: '1-0-0-0', discount });
  assert.match(overwatch.label, /Soul-hungry Slaughterers/);
  assert.equal(overwatch.state.scores?.[1]?.cp, 1);
  const intervention = withRecordedMatchRandom([6, 6], () => applyAction({ ...state, phase: 3 }, [], 1,
    { type: 'rollCountercharge', id: '1-0-0-0', mode: 'fray', targets: ['2-0'], discount }));
  assert.match(intervention.label, /Soul-hungry Slaughterers/);
  assert.equal(intervention.state.scores?.[1]?.cp, 0);
});

test('Inescapable Eye earns an extra Flux token only if the bearer and opposing Flux are present', () => {
  const command = (onBoard: boolean, enemyFlux: number) => {
    const state = scenario('Scintillating Legion', 'Inescapable Eye', tzeentch);
    state.active = 2;
    state.fluxTokens = { 1: 0, 2: enemyFlux };
    state.pending = { type: 'transition', reaction: null, endTurn: true, approvals: [2] };
    if (!onBoard) state.models![0].position = null;
    return withEvaluationSeed(1, () => applyAction(state, [], 1, { type: 'approve' })).state.fluxTokens?.[1];
  };
  assert.equal(command(true, 1), 2);
  assert.equal(command(false, 1), 1);
  assert.equal(command(true, 0), 0);
});

test('Infernal Puppeteer increases detection only while the bearer is selected to shoot', () => {
  const state = scenario('Scintillating Legion', 'Infernal Puppeteer', tzeentch);
  state.phase = 2;
  state.models![2].position = { x: 20, y: 12 };
  const enemy = state.models![2];
  assert.equal(increasedDetectionRange(state, 1, enemy), 0);
  const selected = applyAction(state, [], 1, { type: 'selectShootingUnit', id: '1-0-0-0' }).state;
  assert.equal(increasedDetectionRange(selected, 1, enemy), 9);
  selected.shooting = { turn: cpTurn(selected), used: ['1-0-0-0'] };
  assert.equal(increasedDetectionRange(selected, 1, enemy), 0);
});

test('Neverblade boosts melee attacks, strength, AP and hit threshold without changing ranged attacks', () => {
  const state = scenario('Scintillating Legion', 'Neverblade', tzeentch);
  const stats = boardModelProfile(state, state.models![0])!;
  assert.deepEqual(stats.weapons?.map(({ attacks, strength, ap, hit }) => [attacks, strength, ap, hit]), [[2, 7, -1, 3], [1, 5, 0, 3]]);
  const resolved = withRecordedMatchRandom([1, 1], () => applyAction(fight(state), [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0].hit.threshold, 2);
});
