import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, loneOperativeDistance, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

const model: ModelProfile = { name: 'Fixture', count: 1, movement: 6, leadership: 7, oc: 1,
  toughness: 5, save: 4, wounds: 4, keywords: [], rules: [], footprint: { shape: 'round', diameter: 25.4 },
  weapons: [{ name: 'Rifle', range: 36, count: 1, attacks: 3, hit: 3, strength: 8, ap: -2, damage: 3, keywords: [] }] };
const board = layout.parse({ id: 'escort', name: 'Escort fixture', terrain: [], objectives: [
  { name: 'Домашняя цель защитника', marker: { x: 10, y: 10 } },
  { name: 'Цель расширения', marker: { x: 24, y: 25 } },
  { name: 'Домашняя цель атакующего', marker: { x: 40, y: 30 } },
] });

function setup(keywords = ['SLAANESH', 'INFANTRY'], winged = false): Snapshot {
  const prince = { ...model, name: 'Daemon Prince of Slaanesh' + (winged ? ' with Wings' : ''),
    keywords: ['SLAANESH', 'MONSTER', 'CHARACTER'], rules: winged ? [] : ['Lord of Excess'] };
  const one = applyAction(initial, [], 1, { type: 'setRoster', roster: [
    { name: prince.name, points: 160, models: [prince] },
    { name: 'Escort', points: 80, models: [{ ...model, keywords }] },
  ] }).state;
  const two = applyAction(one, [], 2, { type: 'setRoster', roster: [
    { name: 'Gunner', points: 140, models: [model] },
  ] }).state;
  const positions = [{ x: 20, y: 20 }, { x: 20, y: 24 }, { x: 33.79, y: 20 }];
  return { ...two, active: 2, firstPlayer: 1, round: 2, phase: 2, layout: board,
    models: two.models!.map((m, i) => ({ ...m, position: positions[i] })) };
}

function shoot(state: Snapshot) {
  const [prince, , gunner] = state.models!;
  return applyAction(state, [], 2, { type: 'proposeShot', attacker: gunner.id, target: prince.id, weapon: 0 }, [board]).state.pending?.type;
}

test('Lord of Excess includes 3 inches for the escort and allows shots at exactly 12 inches', () => {
  const state = setup();
  const [prince, escort, gunner] = state.models!;
  assert.equal(loneOperativeDistance(state, [prince]), 12);
  assert.throws(() => shoot(state), /Lone Operative/);
  assert.equal(shoot({ ...state, models: [prince, escort, { ...gunner, position: { x: 33, y: 20 } }] }), 'shot');
  assert.equal(shoot({ ...state, models: [prince, { ...escort, wounds: 0 }, gunner] }), 'shot');
});

test('Lord of Excess requires a separate live friendly SLAANESH INFANTRY unit on the board', () => {
  const state = setup();
  const [prince, escort, gunner] = state.models!;
  for (const invalid of [
    { ...escort, position: { x: 20, y: 24.01 } }, { ...escort, position: null }, { ...escort, wounds: 0 },
    { ...escort, owner: 2 as const }, { ...escort, id: '1-0-0-1' },
  ]) assert.equal(loneOperativeDistance({ ...state, models: [prince, invalid, gunner] }, [prince]), undefined);
  for (const other of [setup(['SLAANESH']), setup(['INFANTRY']), setup(undefined, true)]) {
    assert.equal(loneOperativeDistance(other, [other.models![0]]), undefined);
  }
});
