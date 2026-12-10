import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceFor, avatarOfPerfectionActive, battleTurnIndex, cpTurn, daemonDetachmentAbilityOptions, declareChargeIssue,
  freeChargeRerollRule, initial, leaderAdvanceReroll, movementPhaseKey, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

const daemon = ['LEGIONES DAEMONICA', 'SLAANESH', 'INFANTRY', 'CHARACTER'];
const monster = ['LEGIONES DAEMONICA', 'SLAANESH', 'MONSTER', 'CHARACTER'];
const profile: ModelProfile = { name: 'Daemon', count: 1, movement: 7, leadership: 7, oc: 1, toughness: 5, save: 5,
  wounds: 4, keywords: daemon, weapons: [{ name: 'Claws', count: 1, range: null, attacks: 1,
    hit: 3, strength: 5, ap: 0, damage: 1, keywords: [] }], footprint: { shape: 'round', diameter: 32 } };

function fixture(enhancement?: string, bearer = daemon, friend = daemon): Snapshot {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Legion of Excess'], roster: [
    { name: 'Bearer', enhancements: enhancement ? [enhancement] : undefined, models: [{ ...profile, keywords: bearer }] },
    { name: 'Friend', models: [{ ...profile, keywords: friend }] },
  ] }).state;
  const state = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...profile, keywords: ['INFANTRY'] }] },
  ] }).state;
  const [source, ally, foe] = state.models!;
  source.position = { x: 10, y: 11 };
  ally.position = { x: 10, y: 17 };
  foe.position = { x: 11.5, y: 17 };
  return { ...state, active: 1, firstPlayer: 1 };
}

test('Beguiling Aura allows only the eligible Slaanesh daemon to charge after Falling Back', () => {
  for (const [keywords, eligible] of [[daemon, true], [['LEGIONES DAEMONICA', 'KHORNE', 'INFANTRY'], false]] as const) {
    const state = fixture(undefined, [...keywords]);
    state.phase = 3;
    const [source, , foe] = state.models!;
    foe.position = { x: 15, y: 11 };
    state.fallBacks = { '1-0': { turn: cpTurn(state), mode: 'ordered', moved: true } };
    assert.equal(!declareChargeIssue(state, 1, [source]), eligible);
  }
});

function fight(state: Snapshot) {
  state.phase = 4;
  state.phaseOpening = movementPhaseKey(state);
  state.fightMovement = { phase: state.phaseOpening, pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [1, 2], moved: [] } };
  return state;
}

test('Legion of Excess melee auras modify their intended rolls for nearby eligible non-Monsters', () => {
  for (const [enhancement, kind] of [['Dreaming Crown (Aura)', 'hit'], ['False Majesty (Aura)', 'wound']] as const) {
    for (const [keywords, sourceX, threshold] of [[daemon, 10, kind === 'hit' ? 2 : 3],
      [daemon, 30, kind === 'hit' ? 3 : 4], [monster, 10, kind === 'hit' ? 3 : 4]] as const) {
      const state = fight(fixture(enhancement, monster, keywords));
      const [source, ally, foe] = state.models!;
      source.position!.x = sourceX;
      const proposed = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: ally.id, target: foe.id, weapon: 0 }).state;
      const resolved = withRecordedMatchRandom([5, 5, 1], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
      assert.equal(resolved.lastShot?.dicePools?.[0]?.[kind]?.threshold, threshold, enhancement);
    }
  }
});

test('Avatar of Perfection checks friendly distance at phase start and offers free movement rerolls', () => {
  const state = fixture('Avatar of Perfection', monster);
  const [, ally] = state.models!;
  ally.position = { x: 25, y: 26 };
  const start = (phase: Snapshot['phase']) => {
    const pending = applyAction({ ...state, phase }, [], 1, { type: 'request' }).state;
    const approved = applyAction(pending, [], 1, { type: 'approve' }).state;
    return applyAction(approved, [], 2, { type: 'approve' }).state;
  };
  const moving = start(0);
  assert.equal(moving.phase, 1);
  assert.ok(avatarOfPerfectionActive(moving, '1-0'));
  assert.equal(leaderAdvanceReroll(moving, '1-0'), 'Avatar of Perfection');
  moving.timedEnemyMarks = { 'pulse': { owner: 2, rule: 'Gravitic Pulse', phase: 'previous', turn: battleTurnIndex(moving), target: '1-0' } };
  const rolledAdvance = withRecordedMatchRandom([4], () => applyAction(moving, [], 1, { type: 'rollAdvance', id: '1-0' })).state;
  assert.equal(advanceFor(rolledAdvance, '1-0'), 4);
  const rerolledAdvance = withRecordedMatchRandom([6], () => applyAction(rolledAdvance, [], 1, { type: 'rerollLeaderAdvance', id: '1-0' })).state;
  assert.equal(advanceFor(rerolledAdvance, '1-0'), 6);
  moving.models![1].position = { x: 10, y: 16 };
  assert.ok(avatarOfPerfectionActive(moving, '1-0'));
  const charging = start(2);
  assert.equal(charging.phase, 3);
  assert.equal(freeChargeRerollRule(charging, 1, '1-0'), 'Avatar of Perfection');
  charging.timedEnemyMarks = moving.timedEnemyMarks;
  const rolledCharge = withRecordedMatchRandom([3, 3], () =>
    applyAction(charging, [], 1, { type: 'rollCharge', id: '1-0', targets: ['2-0'] })).state;
  assert.equal(rolledCharge.charges?.['1-0']?.gravitic, undefined);
  const rerolledCharge = withRecordedMatchRandom([5, 5], () =>
    applyAction(rolledCharge, [], 1, { type: 'rerollCharge', id: '1-0' })).state;
  assert.deepEqual(rerolledCharge.charges?.['1-0']?.dice, [5, 5]);
  ally.position = { x: 10, y: 16 };
  const accompanied = start(0);
  assert.equal(avatarOfPerfectionActive(accompanied, '1-0'), false);
});

test('Soul Glutton is offered at Fight close after a bearer kill and restores no more than missing wounds', () => {
  const state = fight(fixture('Soul Glutton', monster));
  const [source, ally, foe] = state.models!;
  ally.position = { x: 25, y: 25 };
  foe.position = { x: 11.5, y: 11 };
  source.wounds = 2;
  foe.wounds = 1;
  const proposed = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: foe.id, weapon: 0 }).state;
  const killed = withRecordedMatchRandom([5, 5, 1], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  assert.equal(killed.models![2].wounds, 0);
  assert.equal(daemonDetachmentAbilityOptions(killed, 1, source.id).length, 0);
  const ending = applyAction(killed, [], 1, { type: 'request' }).state;
  assert.ok(daemonDetachmentAbilityOptions(ending, 1, source.id).some(option => option.rule === 'Soul Glutton'));
  const healed = withRecordedMatchRandom([6], () =>
    applyAction(ending, [], 1, { type: 'useDaemonDetachmentAbility', id: source.id, rule: 'Soul Glutton' })).state;
  assert.equal(healed.models![0].wounds, source.maxWounds);
  assert.equal(daemonDetachmentAbilityOptions(healed, 1, source.id).length, 0);
});
