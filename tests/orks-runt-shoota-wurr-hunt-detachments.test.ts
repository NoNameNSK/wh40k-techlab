import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardModelProfile, cpTurn, declareChargeIssue, initial, scoutRange, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { increasedDetectionRange } from '../packages/protocol/sight.ts';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

type Roster = NonNullable<NonNullable<Snapshot['armies']>[1]>;
const gun = { name: 'Shoota', count: 1, range: 18, attacks: 1, hit: 4, strength: 4, ap: 0, damage: 1, keywords: [] };
const orc: ModelProfile = { name: 'Ork', count: 1, movement: 6, leadership: 7, oc: 1, toughness: 5, save: 4,
  wounds: 4, keywords: ['ORKS', 'INFANTRY'], weapons: [gun, { ...gun, name: 'Burner', keywords: ['Torrent'] }],
  footprint: { shape: 'round', diameter: 32 } };

function game(detachment: string, roster: Roster, enemyKeywords = ['INFANTRY']): Snapshot {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster }).state;
  const state = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...orc, keywords: enemyKeywords }] },
  ] }).state;
  state.models?.forEach((model, index) => { model.position = { x: model.owner === 1 ? 10 : 19, y: 10 + index * 2 }; });
  return { ...state, active: 1, firstPlayer: 1, phase: 2,
    setup: { defender: 1, sideWinner: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } } };
}

test('Extra Sneaky lowers Gretchin detection by 3 inches only for the upgraded unit', () => {
  const state = game('Runt Swarm', [
    { name: 'Gretchin', enhancements: ['Extra Sneaky (Upgrade)'], models: [{ ...orc, name: 'Gretchin' }] },
    { name: 'Gretchin', models: [{ ...orc, name: 'Gretchin' }] },
  ]);
  assert.equal(increasedDetectionRange(state, 2, state.models![0]), -3);
  assert.equal(increasedDetectionRange(state, 2, state.models![1]), 0);
});

test('Minefield Detail gives Gretchin Scouts 6 only when they are not embarked', () => {
  const state = game('Runt Swarm', [
    { name: 'Gretchin', enhancements: ['Minefield Detail (Upgrade)'], models: [{ ...orc, name: 'Gretchin', count: 2 }] },
    { name: 'Trukk', models: [{ ...orc, name: 'Trukk', keywords: ['ORKS', 'VEHICLE', 'TRANSPORT', 'DEDICATED TRANSPORT'] }] },
  ]);
  state.preBattle = { next: 1, passes: 0 };
  const [first, second, transport] = state.models!;
  assert.equal(scoutRange(state, 1, [first, second]), 6);
  state.setup!.formations![1]!.passengers.push({ unit: 0, transport: transport.id });
  first.position = second.position = null;
  assert.equal(boardModelProfile(state, first)?.rules?.includes('Scouts 6'), false);
  assert.equal(scoutRange(state, 1, [transport]), undefined);
});

test('Targetin’ Squigs extends ranged attacks in the bearer’s unit, excluding Torrent', () => {
  const state = game('Shoota Boyz', [
    { name: 'Boyz', models: [orc] },
    { name: 'Warboss', attachedTo: 0, enhancements: ["Targetin' Squigs"],
      models: [{ ...orc, name: 'Warboss', keywords: ['ORKS', 'INFANTRY', 'CHARACTER', 'WARBOSS'] }] },
    { name: 'Boyz', models: [orc] },
  ]);
  const [boy, boss, unaffiliated] = state.models!;
  const ranges = (model: typeof boy) => boardModelProfile(state, model)?.weapons?.map(weapon => weapon.range);
  assert.deepEqual(ranges(boy), [21, 18]);
  assert.deepEqual(ranges(boss), [21, 18]);
  assert.deepEqual(ranges(unaffiliated), [18, 18]);
  boss.wounds = 0;
  assert.deepEqual(ranges(boy), [18, 18]);
});

for (const [name, characteristics, keywords] of [
  ['Da Krunch', [24, 3, 4, 6, -1, 1], ['Blast 3', 'Hazardous', 'Lethal Hits', 'Psychic']],
  ["'Eadbanger", [24, 2, 4, 7, -3, 3], ['Hazardous', 'Precision', 'Psychic']],
] as const) test(name + ' grants its 11e weapon to the equipped Psyker with the Wurrband Strength bonus', () => {
  const state = game('Wurrband', [
    { name: 'Weirdboy', enhancements: [name], models: [{ ...orc, name: 'Weirdboy', keywords: ['ORKS', 'CHARACTER', 'PSYKER'] }] },
    { name: 'Weirdboy', models: [{ ...orc, name: 'Weirdboy', keywords: ['ORKS', 'CHARACTER', 'PSYKER'] }] },
  ]);
  const [bearer, control] = state.models!;
  const weapon = boardModelProfile(state, bearer)?.weapons?.find(weapon => weapon.name === name);
  assert.ok(weapon);
  assert.deepEqual([weapon.range, weapon.attacks, weapon.hit, weapon.strength, weapon.ap, weapon.damage], characteristics);
  assert.deepEqual(weapon.keywords, keywords);
  assert.ok(!boardModelProfile(state, control)?.weapons?.some(weapon => weapon.name === name));
  const declared = applyAction(state, [], 1, { type: 'proposeShot', attacker: bearer.id, target: state.models![2].id, weapon: 2 });
  assert.equal(declared.state.pending?.type, 'shot');
});

test('Da Hunt is On improves a Beast Snagga attack’s AP against Monster and Vehicle units only', () => {
  const save = (source: string[], target: string[]) => {
    const state = game('Da Big Hunt', [{ name: 'Beast Snagga Boyz', models: [{ ...orc, keywords: ['ORKS', ...source] }] }], target);
    const draft = applyAction(state, [], 1, { type: 'proposeShot', attacker: '1-0-0-0', target: '2-0-0-0', weapon: 0 }).state;
    const resolved = withRecordedMatchRandom([5, 6, 5], () => applyAction(draft, [], 2, { type: 'approve' })).state;
    return resolved.lastShot?.dicePools?.[0]?.saves[0]?.threshold;
  };
  assert.equal(save(['BEAST SNAGGA'], ['MONSTER']), 5);
  assert.equal(save(['BEAST SNAGGA'], ['VEHICLE']), 5);
  assert.equal(save(['BEAST SNAGGA'], ['INFANTRY']), 4);
  assert.equal(save(['INFANTRY'], ['VEHICLE']), 4);
});

test('It Came from da Drops gives +1 Toughness specifically to the equipped Beastboss on Squigosaur', () => {
  const profile = { ...orc, name: 'Beastboss on Squigosaur', keywords: ['ORKS', 'CHARACTER', 'MONSTER', 'BEAST SNAGGA'] };
  const state = game('Da Big Hunt', [
    { name: profile.name, enhancements: ['It Came from da Drops'], models: [profile] },
    { name: profile.name, models: [profile] },
  ]);
  assert.equal(boardModelProfile(state, state.models![0])?.toughness, 6);
  assert.equal(boardModelProfile(state, state.models![1])?.toughness, 5);
});

test('Glory Hog preserves charge eligibility after a Fall Back selected with its living bearer', () => {
  const beast = { ...orc, keywords: ['ORKS', 'INFANTRY', 'BEAST SNAGGA'] };
  const state = game('Da Big Hunt', [
    { name: 'Beast Snagga Boyz', models: [beast] },
    { name: 'Beastboss', attachedTo: 0, enhancements: ['Glory Hog'],
      models: [{ ...beast, name: 'Beastboss', keywords: [...beast.keywords, 'CHARACTER'] }] },
  ]);
  state.phase = 1;
  state.models![2].position = { x: 11.5, y: 10 };
  const declared = applyAction(state, [], 1, { type: 'declareFallBack', id: '1-0-0-0', mode: 'ordered' }).state;
  assert.equal(declared.fallBacks?.['1-0'].chargeAfter, true);
  const charge: Snapshot = { ...declared, phase: 3 };
  charge.models![2].position = { x: 19, y: 10 };
  charge.models![1].wounds = 0;
  charge.fallBacks!['1-0'].moved = true;
  assert.equal(declareChargeIssue(charge, 1, charge.models!.slice(0, 1)), undefined);
  charge.fallBacks = { '1-0': { turn: cpTurn(charge), moved: true, mode: 'ordered' } };
  assert.match(declareChargeIssue(charge, 1, charge.models!.slice(0, 1)) ?? '', /отступал/);
});
