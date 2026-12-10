import assert from 'node:assert/strict';
import { test } from 'node:test';
import { epicChallengeActive, epicChallengeTargets, fightOrder, initial, rosterStratagemActive, snapshot } from '@techlab/protocol';
import { applyAction, MatchError } from '../apps/server/match.ts';

function fightFixture() {
  const model = (name: string, character: boolean) => ({ name, count: 1, movement: 6, toughness: 4,
    save: 3, wounds: 4, leadership: 6, oc: 1, footprint: { shape: 'round' as const, diameter: 32 },
    keywords: character ? ['INFANTRY', 'CHARACTER'] : ['INFANTRY'],
    weapons: [{ name: 'Sword', range: null, attacks: 4, hit: 2, strength: 8, ap: -2, damage: 2, count: 1, keywords: [] }],
  });
  const attacker = applyAction(initial, [], 1, { type: 'setRoster', roster: [
    { name: 'Company', models: [model('Leader', true), model('Companion', false)] },
  ] }).state;
  const setup = applyAction(attacker, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [model('Enemy Leader', true), model('Guard', false)] },
  ] }).state;
  return snapshot.parse({
    ...setup, firstPlayer: 1, active: 1, phase: 4,
    scores: { 1: { primary: 0, secondary: 0, cp: 2 } },
    fightMovement: { phase: '1:1:4', pileIn: { moved: [], passes: [1, 2] }, consolidate: { moved: [], passes: [] } },
    models: setup.models!.map((entry, i) => ({ ...entry, position: { x: 20 + Number(i > 1) * 2, y: 20 + (i % 2) * 1.3 } })),
  });
}

test('Epic Challenge selects the next fighter, costs 1 CP and grants Precision to its character only', () => {
  const state = fightFixture();
  const leader = state.models![0], companion = state.models![1], enemyLeader = state.models![2], enemyGuard = state.models![3];
  const strike = { type: 'proposeShot' as const, mode: 'melee' as const, attacker: leader.id,
    target: enemyGuard.id, weapon: 0, precisionTarget: enemyLeader.id };
  assert.deepEqual(epicChallengeTargets(state, 1).map(entry => entry.model.id), [leader.id]);
  assert.throws(() => applyAction(state, [], 1, strike), MatchError);
  assert.throws(() => applyAction(state, [], 1, { type: 'useEpicChallenge', id: companion.id }), MatchError);
  const result = applyAction(state, [], 1, { type: 'useEpicChallenge', id: leader.id });
  assert.equal(result.state.scores?.[1]?.cp, 1);
  assert.equal(fightOrder(result.state).selectable[0]?.id, '1-0');
  assert.equal(epicChallengeActive(result.state, leader.id), true);
  assert.equal(epicChallengeActive(result.state, companion.id), false);
  assert.equal(epicChallengeActive({ ...result.state, active: 2 }, leader.id), false);
  assert.doesNotThrow(() => applyAction(result.state, [], 1, strike));
  assert.throws(() => applyAction(result.state, [], 1, { ...strike, attacker: companion.id }), MatchError);
  assert.throws(() => applyAction(result.state, [], 1, { type: 'useEpicChallenge', id: leader.id }), MatchError);
});

test('Assassin Beasts grants Precision to every model in Vanguard Invader Infantry for one Fight phase', () => {
  const state = fightFixture();
  const [leader, companion, enemyLeader, enemyGuard] = state.models!;
  state.rosterDetachments = { 1: ['Vanguard Onslaught'] };
  for (const model of [leader, companion]) model.keywords = [...(model.keywords ?? []), 'Vanguard Invader', 'Tyranids'];
  const use = { type: 'useRosterStratagem', rule: 'Assassin Beasts', units: ['1-0'] } as const;
  const action = { ...use, units: [...use.units] };
  assert.throws(() => applyAction({ ...state, phase: 2 }, [], 1, action), MatchError);
  const result = applyAction(state, [], 1, action).state;
  assert.equal(result.scores?.[1]?.cp, 1);
  for (const attacker of [leader, companion]) {
    assert.equal(rosterStratagemActive(result, use.rule, attacker.id), true);
    assert.doesNotThrow(() => applyAction(result, [], 1, { type: 'proposeShot', mode: 'melee', attacker: attacker.id,
      target: enemyGuard.id, weapon: 0, precisionTarget: enemyLeader.id }));
  }
  assert.equal(rosterStratagemActive({ ...result, phase: 2 }, use.rule, companion.id), false);
});

test('Honour Is for Fools selects Flawless Blades to fight and grants their melee attacks Precision', () => {
  const state = fightFixture();
  const [lead, blade, enemyLeader, enemyGuard] = state.models!;
  state.rosterDetachments = { 1: ['Spectacle of Slaughter'] };
  const action = { type: 'useRosterStratagem' as const, rule: 'Honour Is for Fools' as const, units: ['1-0'] };
  const attack = { type: 'proposeShot' as const, mode: 'melee' as const, attacker: blade.id,
    target: enemyGuard.id, weapon: 0, precisionTarget: enemyLeader.id };
  assert.throws(() => applyAction(state, [], 1, action), MatchError);
  blade.unit = 'Flawless Blades';
  blade.keywords = ['INFANTRY', 'EMPEROR’S CHILDREN'];
  const result = applyAction(state, [], 1, action);
  assert.equal(result.state.scores?.[1]?.cp, 1);
  assert.equal(result.state.fightActivation?.unit, '1-0');
  for (const model of [lead, blade]) assert.equal(rosterStratagemActive(result.state, action.rule, model.id), true);
  assert.throws(() => applyAction(result.state, [], 1, action), MatchError);
  assert.doesNotThrow(() => applyAction(result.state, [], 1, attack));
});
