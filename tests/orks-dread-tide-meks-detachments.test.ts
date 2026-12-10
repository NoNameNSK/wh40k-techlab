import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardModelProfile, initial, isRiledUp, movementCharacteristic, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

type Unit = NonNullable<NonNullable<Snapshot['armies']>[1]>[number];
const choppa = { name: 'Choppa', count: 1, range: null, attacks: 1, hit: 4, strength: 7, ap: -1, damage: 1, keywords: [] };
const ork: ModelProfile = { name: 'Ork', movement: 6, wounds: 4, leadership: 7, oc: 1, toughness: 5, save: 5, count: 1,
  footprint: { shape: 'round', diameter: 32 }, keywords: ['ORKS', 'INFANTRY'], weapons: [choppa] };

function rosterUnit(name: string, keywords: string[], enhancement?: string): Unit {
  return { name, models: [{ ...ork, name, keywords: ['ORKS', ...keywords] }], enhancements: enhancement ? [enhancement] : undefined };
}

function battlefield(detachment: string, units: Unit[], targetKeywords = ['INFANTRY']): Snapshot {
  const us = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Orks', detachments: [detachment], roster: units }).state;
  const loaded = applyAction(us, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [{ ...ork, keywords: targetKeywords }] }] }).state;
  return { ...loaded, firstPlayer: 1, active: 1, models: loaded.models?.map((model, i) =>
    ({ ...model, position: { x: model.owner === 1 ? 20 - i * 2 : 21.5, y: 20 } })) };
}

test('Cybork Boosta adds 2 inches to the Mek bearer, not other members of his attached unit', () => {
  for (const name of ['Big Mek', 'Mek', 'Warboss']) {
    const group = rosterUnit('Boyz', ['INFANTRY'], 'Cybork Boosta');
    group.models.push({ ...ork, name, sourceUnit: name, keywords: ['ORKS', 'INFANTRY', 'CHARACTER', name.toUpperCase()] });
    const state = battlefield('Dread Mob', [group]);
    const [boy, leader] = state.models!;
    const expected = name === 'Warboss' ? 6 : 8;
    assert.equal(movementCharacteristic(state, boy), 6);
    assert.equal(movementCharacteristic(state, leader), expected);
    assert.equal(boardModelProfile(state, leader)?.movement, expected);
  }
});

test('Mob-handed Brutality grants Boyz Sustained Hits and gives Infantry Lethal Hits on their charge turn against eligible targets', () => {
  const fight = (name: string, source: string, target: string, chargePhase?: string) => {
    const state = battlefield('Green Tide', [rosterUnit(name, [source])], [target]);
    state.phase = 4;
    state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    if (chargePhase) state.charges = { '1-0': { phase: chargePhase, moved: true, movedModels: ['1-0-0-0'],
      successful: true, target: '2-0', dice: [4, 4] } };
    const draft = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: '1-0-0-0', target: '2-0-0-0', weapon: 0 }).state;
    return withRecordedMatchRandom([6, 1, 1, 1], () => applyAction(draft, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  };
  for (const [name, source, target, extra, lethal, charge] of [
    ['Boyz', 'INFANTRY', 'INFANTRY', 1, 1, '1:1:3'],
    ['Boyz', 'INFANTRY', 'INFANTRY', 1, 0, undefined],
    ['Boyz', 'INFANTRY', 'INFANTRY', 1, 0, '1:2:3'],
    ['Boyz', 'INFANTRY', 'MONSTER', 1, 0, '1:1:3'],
    ['Boyz', 'INFANTRY', 'VEHICLE', 1, 0, '1:1:3'],
    ['Nobz', 'INFANTRY', 'INFANTRY', 0, 1, '1:1:3'],
    ['Deff Dread', 'VEHICLE', 'INFANTRY', 0, 0, '1:1:3'],
  ] as const) {
    const pool = fight(name, source, target, charge);
    assert.equal(pool?.extraHits ?? 0, extra, [name, source, target, charge].join(' / '));
    assert.equal(pool?.automaticWounds ?? 0, lethal, [name, source, target, charge].join(' / '));
  }
});

test('Mekwaaagh! Mastermind continually riles the Big Mek unit while its bearer lives', () => {
  const group = rosterUnit('Lootas', ['INFANTRY'], 'Mekwaaagh! Mastermind');
  group.models.push({ ...ork, name: 'Big Mek', sourceUnit: 'Big Mek', keywords: ['ORKS', 'INFANTRY', 'CHARACTER', 'BIG MEK'] });
  const state = battlefield('Madcap Meks', [group, rosterUnit('Boyz', ['INFANTRY'])]);
  assert.equal(isRiledUp(state, '1-0'), true);
  assert.equal(isRiledUp(state, '1-1'), false);
  const later = { ...state, active: 2 as const, round: 3, phase: 2 };
  assert.equal(isRiledUp(later, '1-0'), true);
  later.models!.find(model => model.id === '1-0-1-0')!.wounds = 0;
  assert.equal(isRiledUp(later, '1-0'), false);
});
