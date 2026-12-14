import assert from 'node:assert/strict';
import { test } from 'node:test';
import { automaticWeaponAbilities, boardModelProfile, canChargeAfterAdvance, declareChargeIssue, fixedAdvance,
  freeChargeRerollRule, initial, modelInObjectiveRange, orkUnitIs, type ModelProfile, type Snapshot, unitActionPermissions } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

type Unit = NonNullable<NonNullable<Snapshot['armies']>[1]>[number];
const gun = { name: 'Shoota', count: 1, range: 18, attacks: 2, hit: 5, strength: 4, ap: 0, damage: 1, keywords: [] as string[] };
const choppa = { ...gun, name: 'Choppa', range: null };
const ork: ModelProfile = { name: 'Boy', count: 1, movement: 6, leadership: 7, oc: 1, toughness: 5, save: 5,
  wounds: 2, keywords: ['ORKS', 'INFANTRY'], rules: [], weapons: [gun, choppa], footprint: { shape: 'round', diameter: 32 } };

function state(detachment: string, units: Unit[]): Snapshot {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Orks', detachments: [detachment], roster: units }).state;
  const placed = applyAction(roster, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...ork, keywords: ['INFANTRY'] }] },
  ] }).state;
  placed.models?.forEach((model, index) => { model.position = { x: model.owner === 1 ? 10 : 16, y: 10 + index * 2 }; });
  return { ...placed, firstPlayer: 1, active: 1 };
}

test('Brute Bosses adds the Thunderbuss profile only to its Warboss bearer', () => {
  const snapshot = state('Brute Bosses', [
    { name: 'Warboss', models: [{ ...ork, name: 'Warboss', keywords: ['ORKS', 'INFANTRY', 'CHARACTER', 'WARBOSS'] }], enhancements: ['Da Gobshot Thunderbuss'] },
    { name: 'Boyz', models: [{ ...ork, name: 'Boy', keywords: ['ORKS', 'INFANTRY'] }] },
  ]);
  const [boss, boy] = snapshot.models!;
  const weapon = boardModelProfile(snapshot, boss)!.weapons!.find(entry => entry.name === 'Da Gobshot Thunderbuss');
  assert.deepEqual([weapon?.attacks, weapon?.strength, weapon?.ap, weapon?.damage], [6, 7, -2, 2]);
  assert.equal(boardModelProfile(snapshot, boy)!.weapons!.some(entry => entry.name === 'Da Gobshot Thunderbuss'), false);
});

test('Brute Bosses melee damage enhancement applies to the bearer and not an unenhanced Warboss', () => {
  const snapshot = state('Brute Bosses', [
    { name: 'Warboss', models: [{ ...ork, name: 'Warboss', keywords: ['ORKS', 'INFANTRY', 'CHARACTER', 'WARBOSS'] }], enhancements: ['Brutal But Kunnin’'] },
    { name: 'Warboss', models: [{ ...ork, name: 'Warboss', keywords: ['ORKS', 'INFANTRY', 'CHARACTER', 'WARBOSS'] }] },
  ]);
  const [bearer, other] = snapshot.models!;
  assert.equal(boardModelProfile(snapshot, bearer)!.weapons!.find(entry => entry.name === 'Choppa')?.damage, 2);
  assert.equal(boardModelProfile(snapshot, other)!.weapons!.find(entry => entry.name === 'Choppa')?.damage, 1);
});

test('Green Tide Ferocious Show-off uses the unit model count threshold', () => {
  const leader = { ...ork, name: 'Warboss', keywords: [...ork.keywords, 'CHARACTER', 'WARBOSS'] };
  const snapshot = state('Green Tide', [
    { name: 'Boyz', models: [leader, { ...ork, count: 10 }], enhancements: ['Ferocious Show-off'] },
    { name: 'Boyz', models: [leader, { ...ork, count: 9 }], enhancements: ['Ferocious Show-off'] },
  ]);
  const large = snapshot.models!.find(model => model.id === '1-0-0-0')!;
  const small = snapshot.models!.find(model => model.id === '1-1-0-0')!;
  assert.equal(boardModelProfile(snapshot, large)!.weapons!.find(entry => entry.name === 'Choppa')?.attacks, 4);
  assert.equal(boardModelProfile(snapshot, small)!.weapons!.find(entry => entry.name === 'Choppa')?.attacks, 3);
  snapshot.models!.find(model => model.id === '1-0-1-0')!.wounds = 0;
  assert.equal(boardModelProfile(snapshot, large)!.weapons!.find(entry => entry.name === 'Choppa')?.attacks, 3);
});

test('Blitz Brigade fixes a Wagon advance at 6 and grants the Wagon a charge reroll', () => {
  const snapshot = state('Blitz Brigade', [
    { name: 'Battlewagon', models: [{ ...ork, name: 'Battlewagon', keywords: ['ORKS', 'VEHICLE', 'WAGON', 'TRANSPORT'] }] },
    { name: 'Boyz', models: [{ ...ork, name: 'Boy', keywords: ['ORKS', 'INFANTRY'] }] },
  ]);
  const [wagon, infantry] = snapshot.models!;
  assert.deepEqual(fixedAdvance(snapshot, wagon.id), { name: 'Unstoppable Momentum', distance: 6 });
  assert.equal(freeChargeRerollRule(snapshot, 1, wagon.id), 'Unstoppable Momentum');
  assert.equal(fixedAdvance(snapshot, infantry.id), undefined);
});

test('Taktikal Brigade grants Stormboyz Battleline and allows a qualifying unit to charge after falling back', () => {
  const snapshot = state('Taktikal Brigade', [{ name: 'Stormboyz', models: [{ ...ork, name: 'Stormboy', keywords: ['ORKS', 'INFANTRY', 'STORMBOYZ'] }] }]);
  const model = snapshot.models![0];
  assert.ok(boardModelProfile(snapshot, model)!.keywords.includes('BATTLELINE'));
  const retreated: Snapshot = { ...snapshot, phase: 3, fallBacks: { '1-0': { turn: 3, mode: 'ordered', moved: true } } };
  assert.equal(declareChargeIssue(retreated, 1, [model]), undefined);
  const control = state('', [{ name: 'Stormboyz', models: [{ ...ork, name: 'Stormboy', keywords: ['ORKS', 'INFANTRY', 'STORMBOYZ'] }] }]);
  const controlRetreated: Snapshot = { ...control, phase: 3, fallBacks: { '1-0': { turn: 3, mode: 'ordered', moved: true } } };
  assert.notEqual(declareChargeIssue(controlRetreated, 1, [control.models![0]]), undefined);
});

test('Kult of Speed lets Speed Freeks charge after an Advance and grants Assault while riled up', () => {
  const snapshot = state('Kult of Speed', [{ name: 'Warbikers', models: [{ ...ork, name: 'Warbiker', keywords: ['ORKS', 'MOUNTED', 'SPEED FREEKS', 'WARBIKERS'] }] }]);
  const model = snapshot.models![0];
  const moved: Snapshot = { ...snapshot, advances: { '1-0': { turn: 3, roll: 4 } }, riledUp: ['1-0'] };
  assert.equal(canChargeAfterAdvance(moved, 1, [model]), true);
  assert.equal(automaticWeaponAbilities(boardModelProfile(moved, model)!.weapons![0])?.assault, true);
  const control = state('', [{ name: 'Warbikers', models: [{ ...ork, name: 'Warbiker', keywords: ['ORKS', 'MOUNTED'] }] }]);
  const controlMoved: Snapshot = { ...control, advances: { '1-0': { turn: 3, roll: 4 } } };
  assert.equal(canChargeAfterAdvance(controlMoved, 1, [control.models![0]]), false);
});

test('Bully Boyz grants Meganobz Sustained Hits 1 on melee attacks only', () => {
  const snapshot = state('Bully Boyz', [{ name: 'Meganobz', models: [{ ...ork, name: 'Meganob', keywords: ['ORKS', 'INFANTRY', 'MEGANOBZ'] }] }]);
  const profile = boardModelProfile(snapshot, snapshot.models![0])!;
  assert.equal(automaticWeaponAbilities(profile.weapons!.find(weapon => weapon.range === null)!)?.sustainedHits, 1);
  assert.equal(automaticWeaponAbilities(profile.weapons!.find(weapon => weapon.range !== null)!)?.sustainedHits, undefined);
});

test('Flyboyz Skyborne Loons gives a riled Aircraft +1 to ranged hit rolls only', () => {
  const snapshot = state('Flyboyz', [{ name: 'Dakkajet', models: [{ ...ork, name: 'Dakkajet', keywords: ['ORKS', 'VEHICLE', 'AIRCRAFT'] }] }]);
  const [aircraft, target] = snapshot.models!;
  const shooting: Snapshot = { ...snapshot, phase: 2, riledUp: ['1-0'] };
  const draft = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: aircraft.id, target: target.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([4, 1, 1], () => applyAction(draft, [], 2, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.hit.threshold, 4);
  const calm = { ...shooting, riledUp: [] };
  const calmDraft = applyAction(calm, [], 1, { type: 'proposeShot', attacker: aircraft.id, target: target.id, weapon: 0 }).state;
  const calmShot = withRecordedMatchRandom([4, 1, 1], () => applyAction(calmDraft, [], 2, { type: 'approve' })).state;
  assert.equal(calmShot.lastShot?.dicePools?.[0]?.hit.threshold, 5);
});

test('Wreckas grants hit rerolls of 1 to an eligible unit when an attacker is in objective range', () => {
  const snapshot = state('Wreckas', [{ name: 'Flash Gitz', models: [{ ...ork, name: 'Flash Git', weapons: [{ ...gun, attacks: 1 }] }] }]);
  const [shooter, target] = snapshot.models!;
  const shooting: Snapshot = { ...snapshot, phase: 2,
    layout: { id: 'test-objective', name: 'Objective', terrain: [], objectives: [{ name: 'Centre', marker: { x: 10, y: 10 } }] } };
  assert.equal(orkUnitIs(shooting, shooter, 'Flash Gitz'), true);
  assert.equal(modelInObjectiveRange(shooter, shooting.layout!.objectives[0]), true);
  const draft = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: shooter.id, target: target.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([1, 6, 1, 1], () => applyAction(draft, [], 2, { type: 'approve' }));
  assert.equal(result.state.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Wreckin’ and Lootin’');
  const away: Snapshot = { ...shooting, layout: { ...shooting.layout!, objectives: [{ name: 'Centre', marker: { x: 40, y: 40 } }] } };
  const awayDraft = applyAction(away, [], 1, { type: 'proposeShot', attacker: shooter.id, target: target.id, weapon: 0 }).state;
  const awayResult = withRecordedMatchRandom([1, 1, 1], () => applyAction(awayDraft, [], 2, { type: 'approve' }));
  assert.equal(awayResult.state.lastShot?.dicePools?.[0]?.hitRerolls.some(entry => entry.source === 'Wreckin’ and Lootin’'), false);
});

test('War Horde Get Stuck In grants Sustained Hits 1 to Orks melee weapons', () => {
  const snapshot = state('War Horde', [{ name: 'Boyz', models: [{ ...ork, keywords: ['ORKS', 'INFANTRY'] }] }]);
  const weapons = boardModelProfile(snapshot, snapshot.models![0])!.weapons!;
  assert.equal(automaticWeaponAbilities(weapons.find(weapon => weapon.range === null)!)?.sustainedHits, 1);
  assert.equal(automaticWeaponAbilities(weapons.find(weapon => weapon.range !== null)!)?.sustainedHits, undefined);
});

test('Runt Swarm keeps Gretchin eligible for actions after Advance or Fall Back', () => {
  const snapshot = state('Runt Swarm', [{ name: 'Gretchin', models: [{ ...ork, name: 'Gretchin', keywords: ['ORKS', 'INFANTRY', 'GRETCHIN'] }] }]);
  const model = snapshot.models![0];
  const advanced: Snapshot = { ...snapshot, advances: { '1-0': { turn: 3, roll: 4 } } };
  assert.equal(unitActionPermissions(advanced, model.id).advanced, true);
  const retreated: Snapshot = { ...snapshot, fallBacks: { '1-0': { turn: 3, mode: 'ordered', moved: true } } };
  assert.equal(unitActionPermissions(retreated, model.id).retreated, true);
  const control = state('', [{ name: 'Gretchin', models: [{ ...ork, name: 'Gretchin', keywords: ['ORKS', 'INFANTRY', 'GRETCHIN'] }] }]);
  assert.equal(unitActionPermissions({ ...control, advances: advanced.advances }, control.models![0].id).advanced, false);
  assert.equal(unitActionPermissions({ ...control, fallBacks: retreated.fallBacks }, control.models![0].id).retreated, false);
});
