import assert from 'node:assert/strict';
import { test } from 'node:test';
import { automaticWeaponAbilities, boardModelProfile, canShootAfterRetreat, cpTurn, declareChargeIssue, fallBackOptions,
  hasDeepStrike, initial, isRiledUp, layout, mayEnterReserveInFirstRound, movementCharacteristic, movementPhaseKey,
  type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

type Unit = NonNullable<NonNullable<Snapshot['armies']>[1]>[number];
const gun = { name: 'Shoota', count: 1, range: 18, attacks: 2, hit: 5, strength: 4, ap: 0, damage: 1, keywords: [] as string[] };
const choppa = { ...gun, name: 'Choppa', range: null };
const ork: ModelProfile = { name: 'Boy', count: 1, movement: 6, leadership: 7, oc: 1, toughness: 5, save: 5,
  wounds: 2, keywords: ['ORKS', 'INFANTRY'], weapons: [gun, choppa], footprint: { shape: 'round', diameter: 32 } };
const warboss = { ...ork, name: 'Warboss', keywords: ['ORKS', 'INFANTRY', 'WARBOSS', 'CHARACTER'] };
const aircraft = { ...ork, name: 'Dakkajet', keywords: ['ORKS', 'VEHICLE', 'AIRCRAFT', 'FLY'] };
const board = layout.parse({ id: 'ork-field', name: 'Ork field', terrain: [], objectives: [] });

function fixture(detachment: string, units: Unit[]): Snapshot {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Orks', detachments: [detachment], roster: units }).state;
  const state = applyAction(roster, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...ork, name: 'Enemy', keywords: ['INFANTRY'] }] },
  ] }).state;
  state.models!.forEach((model, index) => { model.position = { x: 10, y: 8 + index * 3 }; });
  return { ...state, layout: board, firstPlayer: 1, active: 1, phase: 1 };
}

test('Wimp-kickaz forces Desperate Escape and penalizes its hazard roll when riled', () => {
  const state = fixture('Bully Boyz', [{ name: 'Nobz', models: [{ ...ork, name: 'Nob', keywords: [...ork.keywords, 'NOBZ'] }],
    enhancements: ['Wimp-kickaz (Upgrade)'] }]);
  state.active = 2;
  const [, foe] = state.models!;
  foe.position = { x: 11.5, y: 8 };
  assert.equal(fallBackOptions(state, 2, foe.id)?.ordered, false);
  assert.throws(() => applyAction(state, [], 2, { type: 'declareFallBack', id: foe.id, mode: 'ordered' }), /Fall Back/);
  const calm = withRecordedMatchRandom([3], () => applyAction(state, [], 2, { type: 'declareFallBack', id: foe.id, mode: 'desperate' }));
  assert.match(calm.label, /Wimp-kickaz/);
  assert.equal(calm.state.models!.find(model => model.id === foe.id)?.wounds, 2);
  const riled = { ...state, riledUp: ['1-0'] };
  assert.equal(fallBackOptions(riled, 2, foe.id)?.hazardPenalty, 1);
  const punished = withRecordedMatchRandom([3], () => applyAction(riled, [], 2, { type: 'declareFallBack', id: foe.id, mode: 'desperate' }));
  assert.match(punished.label, /Wimp-kickaz.*3.*−1/);
  assert.equal(punished.state.models!.find(model => model.id === foe.id)?.wounds, 1);
});

test('Tellyporta Boss allows an attached Mega Armour infantry unit to enter via Deep Strike', () => {
  const leader = { ...warboss, name: 'Warboss in Mega Armour', keywords: [...warboss.keywords, 'MEGA ARMOUR'] };
  const state = fixture('Bully Boyz', [
    { name: 'Meganobz', models: [ork], points: 50 },
    { name: leader.name, models: [leader], attachedTo: 0, enhancements: ['Tellyporta Boss'], points: 50 },
    { name: 'Boyz', models: [ork], points: 150 },
  ]);
  const unit = state.armies![1]![0];
  assert.equal(hasDeepStrike(unit, ['Bully Boyz']), true);
  assert.equal(hasDeepStrike({ ...unit, models: [aircraft, leader] }, ['Bully Boyz']), false);
  assert.equal(hasDeepStrike(unit, ['War Horde']), false);
  state.models!.forEach(model => { model.position = null; });
  const opening: Snapshot = { ...state, firstPlayer: undefined, setup: { sideWinner: 1, defender: 1, ready: [] } };
  const declared = applyAction(opening, [], 1, { type: 'declareFormation', formation: {
    pointLimit: 1000, reserves: [0], deepStrike: [0], passengers: [],
  } }).state;
  const revealed = applyAction(declared, [], 2, { type: 'declareFormation', formation: { reserves: [], passengers: [] } }).state;
  assert.deepEqual(revealed.setup?.formations?.[1]?.deepStrike, [0]);
});

test('Impulsive Recon allows first-round Aircraft Ingress; Flyboss applies on a legal later Ingress and expires next own turn', () => {
  const make = (enhancement: string, round: number) => {
    const state = fixture('Flyboyz', [
      { name: 'Dakkajet', models: [aircraft], enhancements: [enhancement] },
      { name: 'Deffkoptas', models: [{ ...ork, keywords: ['ORKS', 'MOUNTED', 'DEFFKOPTAS', 'FLY'] }] },
      { name: 'Boyz', models: [ork] },
      { name: 'Other jet', models: [aircraft] },
    ]);
    const [jet, kopta, boy, other, enemy] = state.models!;
    jet.position = null;
    kopta.position = { x: 5, y: 10 }; boy.position = { x: 6, y: 10 }; other.position = { x: 16, y: 10 };
    enemy.position = { x: 30, y: 30 };
    state.round = round;
    state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
    } };
    return { state, jet, other };
  };
  const recon = make('Impulsive Recon (Upgrade)', 1);
  assert.equal(mayEnterReserveInFirstRound(recon.state, recon.jet.id), true);
  assert.equal(mayEnterReserveInFirstRound(recon.state, recon.other.id), false);
  const early = applyAction(recon.state, [], 1, { type: 'arriveUnit', id: recon.jet.id,
    placements: [{ id: recon.jet.id, position: { x: 4, y: 8 } }] }).state;
  assert.equal(early.arrivals?.['1-0']?.round, 1);
  const { state, jet, other } = make('Flyboss (Upgrade)', 2);
  assert.ok(boardModelProfile(state, jet)?.keywords.includes('CHARACTER'));
  assert.ok(!boardModelProfile(state, other)?.keywords.includes('CHARACTER'));
  const arrived = applyAction(state, [], 1, { type: 'arriveUnit', id: jet.id,
    placements: [{ id: jet.id, position: { x: 4, y: 8 } }] }).state;
  assert.equal(isRiledUp(arrived, '1-0'), true);
  assert.equal(isRiledUp(arrived, '1-1'), true);
  assert.equal(isRiledUp(arrived, '1-2'), false);
  assert.equal(isRiledUp(arrived, '1-3'), false);
  assert.equal(isRiledUp({ ...arrived, active: 2 }, '1-1'), true);
  assert.equal(isRiledUp({ ...arrived, phase: 0, round: 3 }, '1-1'), false);
});

test("Kaptin's Hat selects up to three infantry and sends them to Strategic Reserves", () => {
  const state = fixture('Wreckas', [
    { name: 'Warboss', models: [warboss], enhancements: ["Kaptin's Hat"] },
    ...Array.from({ length: 3 }, (_, index) => ({ name: 'Boyz ' + index, models: [ork] })),
    { name: 'Dakkajet', models: [aircraft] },
  ]);
  state.firstPlayer = undefined;
  state.setup = { sideWinner: 1, defender: 1, ready: [], redeployment: { next: 1, passes: 0 }, formations: {
    1: { reserves: [4], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  state.models![4].position = null;
  let current = applyAction(state, [], 1, { type: 'beginDatasheetRedeploy', id: '1-0-0-0', rule: "Kaptin's Hat" }).state;
  assert.deepEqual(current.setup?.redeployment?.plan?.targets, ['1-0', '1-1', '1-2', '1-3']);
  assert.equal(current.setup?.redeployment?.plan?.limit, 3);
  for (const index of [1, 2, 3]) current = applyAction(current, [], 1, { type: 'datasheetRedeployToReserves', id: '1-' + index + '-0-0' }).state;
  assert.deepEqual(current.setup?.formations?.[1]?.reserves, [4, 1, 2, 3]);
  assert.throws(() => applyAction(current, [], 1, { type: 'datasheetRedeployToReserves', id: '1-0-0-0' }));
});

test('Supa-snazz Dakka adds one Rapid Fire attack to Snazzguns only', () => {
  const state = fixture('Wreckas', [{ name: 'Flash Gitz', models: [{ ...ork, name: 'Flash Git', weapons: [{ ...gun, name: 'Snazzgun' }, gun] }],
    enhancements: ['Supa-snazz Dakka (Upgrade)'] }]);
  const weapons = boardModelProfile(state, state.models![0])?.weapons ?? [];
  assert.deepEqual(weapons.map(weapon => automaticWeaponAbilities(weapon)?.rapidFire ?? 0), [1, 0]);
});

test("War Horde: Headwoppa's Killchoppa improves only the charging bearer's melee AP", () => {
  const state = fixture('War Horde', [{ name: 'Boyz', models: [ork] },
    { name: warboss.name, models: [warboss], attachedTo: 0, enhancements: ["Headwoppa's Killchoppa"] }]);
  state.phase = 4;
  const [boy, bearer] = state.models!;
  const ap = (model: typeof bearer) => boardModelProfile(state, model)?.weapons?.map(weapon => weapon.ap);
  assert.deepEqual(ap(bearer), [0, 0]);
  state.charges = { '1-0': { phase: movementPhaseKey({ ...state, phase: 3 }), moved: true, successful: true, dice: [4, 4] } };
  assert.deepEqual(ap(bearer), [0, -1]);
  assert.deepEqual(ap(boy), [0, 0]);
});

test('War Horde: Kunnin’ But Brutal grants post-retreat shooting and charging to the attached unit', () => {
  const state = fixture('War Horde', [{ name: 'Boyz', models: [ork] },
    { name: warboss.name, models: [warboss], attachedTo: 0, enhancements: ['Kunnin’ But Brutal'] }]);
  const [boy, boss, enemy] = state.models!;
  enemy.position = { x: 17, y: 8 };
  state.fallBacks = { '1-0': { turn: cpTurn(state), mode: 'ordered', moved: true } };
  assert.ok(canShootAfterRetreat(state, boy));
  assert.equal(declareChargeIssue({ ...state, phase: 3 }, 1, [boy, boss]), undefined);
  state.rosterSources![1]![1].enhancements = [];
  assert.equal(!!canShootAfterRetreat(state, boy), false);
  assert.ok(declareChargeIssue({ ...state, phase: 3 }, 1, [boy, boss]));
});

test('War Horde: Follow Me Ladz boosts movement for all unit models and never for another unit', () => {
  const state = fixture('War Horde', [
    { name: 'Boyz', models: [ork] },
    { name: warboss.name, models: [warboss], attachedTo: 0, enhancements: ['Follow Me Ladz'] },
    { name: 'Other Boyz', models: [ork] },
  ]);
  const [boy, boss, other] = state.models!;
  assert.deepEqual([boy, boss, other].map(model => movementCharacteristic(state, model)), [8, 8, 6]);
});
