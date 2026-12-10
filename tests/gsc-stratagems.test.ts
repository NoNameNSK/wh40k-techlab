import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cultIngressStratagemOptions, initial, movementPhaseKey, type Command, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

const cult = 'GENESTEALER CULTS';
const guard = 'ASTRA MILITARUM';
const profile: ModelProfile = {
  name: 'Model', count: 1, movement: 6, wounds: 5, toughness: 4, save: 4, leadership: 7, oc: 1, keywords: [],
  footprint: { shape: 'round', diameter: 25.4 },
  weapons: [{ name: 'Rifle', range: 30, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] }],
};

function match(detachment: string, units: string[][]): Snapshot {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: units.map((keywords, index) => ({ name: 'Unit ' + index, models: [{ ...profile, keywords }] })) }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [profile] }] }).state;
  return { ...ready, firstPlayer: 1, active: 2, round: 2, phase: 1,
    setup: { sideWinner: 1, ready: [1, 2], formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: model.owner === 1 ? 14 + index * 4 : 33, y: 25 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } },
  };
}

for (const [detachment, rule] of [
  ['Biosanctic Broodsurge', 'Evasive Vanguard'], ['Outlander Claw', 'Along Shadowed Trails'],
  ['Brood Brothers Auxilia', 'In the Shadow of Iron'],
] as const) test(rule + ' relocates one threatened marker with exact cost and geometry', () => {
  const state = match(detachment, [[guard, 'VEHICLE']]);
  state.cultAmbush = { points: {}, offers: [], units: {},
    markers: { marker: { owner: 1, position: { x: 24, y: 25 }, movementTurn: 5 } } };
  const offered = applyAction(state, [], 2, { type: 'placeModel', id: '2-0-0-0', position: { x: 29, y: 25 } }).state;
  assert.equal(offered.summonTheCult?.[0].stratagem, rule);
  const use = { type: 'resolveSummonTheCult', relocation: { id: 'marker', position: { x: 18, y: 25 } } } as const;
  assert.throws(() => applyAction(offered, [], 1, { ...use, relocation: { id: 'marker', position: { x: 25, y: 25 } } }), /8″/);
  if (rule === 'In the Shadow of Iron') {
    assert.throws(() => applyAction(offered, [], 1, { ...use, relocation: { id: 'marker', position: { x: 5, y: 25 } } }), /6″/);
  }
  const returned = applyAction(offered, [], 1, use).state;
  assert.deepEqual(returned.cultAmbush?.markers.marker.position, use.relocation.position);
  assert.equal(returned.scores?.[1]?.cp, 1);
});

for (const [detachment, rule, cost] of [
  ['Host of Ascension', 'Lying in Wait', 1], ['Xenocreed Congregation', 'The Downtrodden Rise', 2],
] as const) test(rule + ' lands an Ambush unit using the correct placement and CP', () => {
  const state = match(detachment, [[cult, 'BATTLELINE', 'NEOPHYTE HYBRIDS']]);
  state.models![0].position = null;
  state.setup!.formations![1]!.reserves = [0];
  state.cultAmbush = { points: {}, offers: [], ingress: 1, units: { '1-0': { turn: 4 } }, markers: rule === 'Lying in Wait' ?
    { marker: { owner: 1, position: { x: 18, y: 25 }, movementTurn: 5 } } : {} };
  state.pending = { type: 'transition', reaction: 1, approvals: [] };
  assert.equal(cultIngressStratagemOptions(state, 1, '1-0')[0]?.rule, rule);
  const arrive = { type: 'arriveUnit', id: '1-0-0-0', cultIngressStratagem: rule, cultMarker: rule === 'Lying in Wait' ? 'marker' : undefined,
    placements: [{ id: '1-0-0-0', position: { x: 22, y: 25 } }] } satisfies Command['action'];
  assert.throws(() => applyAction(state, [], 1, { ...arrive, placements: [{ id: '1-0-0-0', position: { x: 30, y: 25 } }] }));
  const landed = applyAction(state, [], 1, arrive).state;
  assert.equal(landed.scores?.[1]?.cp, 2 - cost);
  assert.deepEqual(landed.models![0].position, arrive.placements[0].position);
});

test('Regimental Reinforcements rolls for an intact replacement and enters Cult Ambush', () => {
  const state = match('Brood Brothers Auxilia', [[guard, 'REGIMENT', 'INFANTRY']]);
  state.phase = 2;
  state.models![0].wounds = 0;
  state.models![0].position = null;
  state.manualStratagemCasualties = { phase: movementPhaseKey(state), models: [
    { id: '1-0-0-0', position: { x: 14, y: 25 }, destroyedByUnit: '2-0' },
  ] };
  const use = { type: 'useDrawnToTheSlaughter', rule: 'Regimental Reinforcements', unit: '1-0' } as const;
  const fail = withRecordedMatchRandom([2], () => applyAction(state, [], 1, use)).state;
  assert.equal(fail.cultAmbush?.offers.length, 0);
  const roll = withRecordedMatchRandom([3], () => applyAction(state, [], 1, use)).state;
  assert.equal(roll.scores?.[1]?.cp, 1);
  assert.equal(roll.cultAmbush?.offers[0].regimental, true);
  const restored = applyAction(roll, [], 1,
    { type: 'resolveCultAmbush', unit: '1-0', use: true, marker: { x: 16, y: 25 } }).state;
  assert.equal(restored.models?.find(model => model.id === '1-1-0-0')?.wounds, profile.wounds);
  assert.deepEqual(restored.cultAmbush?.markers['1-1'].position, { x: 16, y: 25 });
});

test('Vengeance for the Martyr! credits the living Character against the fallen Magus killer', () => {
  const state = match('Xenocreed Congregation', [[cult, 'CHARACTER', 'MAGUS'], [cult, 'CHARACTER'], [cult, 'NEOPHYTE HYBRIDS']]);
  state.phase = 2;
  state.models![0].wounds = 0;
  state.models![0].position = null;
  state.manualStratagemCasualties = { phase: movementPhaseKey(state), models: [
    { id: '1-0-0-0', position: { x: 14, y: 25 }, destroyedByUnit: '2-0' },
  ] };
  const pay = { type: 'useBloodyVengeance', rule: 'Vengeance for the Martyr!', unit: '1-1-0-0', victim: '1-0-0-0', target: '2-0' } as const;
  assert.throws(() => applyAction(state, [], 1, { ...pay, unit: '1-2-0-0' }), /Vengeance/);
  const paid = applyAction(state, [], 1, pay).state;
  assert.equal(paid.scores?.[1]?.cp, 1);
  assert.equal(paid.rosterStratagemEffects?.['Vengeance for the Martyr!:1:2-0'], 'full');
});

test('The Path of Anguish reacts to a lost model and ignores the nearest aircraft', () => {
  const state = match('Xenocreed Congregation', [[cult, 'NEOPHYTE HYBRIDS']]);
  state.phase = 2;
  const [survivor, shooter] = state.models!;
  const loss = { ...survivor, id: '1-0-0-1', position: { x: 15.5, y: 25 }, wounds: 1 };
  state.armies![1]![0].models[0].count = 2;
  state.models!.push(loss);
  state.armies![2]!.push({ name: 'Aircraft', models: [{ ...profile, keywords: ['AIRCRAFT', 'VEHICLE'] }] });
  state.models!.push({ ...shooter, id: '2-1-0-0', unit: 'Aircraft', position: { x: 19, y: 25 }, keywords: ['AIRCRAFT', 'VEHICLE'] });
  survivor.wounds = 1;
  const shot = applyAction(state, [], 2, { type: 'proposeShot', attacker: shooter.id, target: loss.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([5, 5, 1], () => applyAction(shot, [], 1, { type: 'approve' })).state;
  assert.equal(resolved.proximityMove?.options[0]?.rule, 'The Path of Anguish');
  const react = { type: 'acceptProximityMove', unit: '1-0', reactionRule: 'The Path of Anguish', surgeTarget: '2-0' } as const;
  assert.throws(() => applyAction(resolved, [], 1, { ...react, surgeTarget: '2-1' }), /Surge/);
  const paid = withRecordedMatchRandom([4], () => applyAction(resolved, [], 1, react)).state;
  assert.equal(paid.proximityMove?.options[0].limit, 4);
  assert.equal(paid.scores?.[1]?.cp, 1);
});
