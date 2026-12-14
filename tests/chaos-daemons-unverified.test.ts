import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardModelProfile, closeDeepStrikeOptions, closeDeepStrikeRegionIssue, cpTurn, daemonDetachmentAbilityOptions,
  declareChargeIssue, extendedMeleeTarget, layout, movementPhaseKey, objectiveControlForState, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { initial } from '@techlab/protocol';
import { withEvaluationSeed, withRecordedMatchRandom } from '../apps/server/match-random.ts';

const profile: ModelProfile = { name: 'Daemon', count: 1, movement: 7, leadership: 7, oc: 1, toughness: 5, save: 5,
  wounds: 4, keywords: ['LEGIONES DAEMONICA', 'INFANTRY', 'CHARACTER'], rules: [],
  weapons: [{ name: 'Claws', count: 1, range: null, attacks: 2, hit: 3, strength: 5, ap: 0, damage: 1, keywords: [] },
    { name: 'Bolt', count: 1, range: 18, attacks: 2, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] }],
  footprint: { shape: 'round', diameter: 32 } };

function roster(detachment: string, unitEnhancements: string[], keywords: string[], secondKeywords: string[] = []) {
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Legiones Daemonica', detachments: [detachment], roster: [
    { name: 'Bearer', enhancements: unitEnhancements, models: [{ ...profile, keywords }] },
    { name: 'Friend', models: [{ ...profile, keywords: secondKeywords.length ? secondKeywords : keywords }] },
  ] }).state;
  return applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...profile, keywords: ['INFANTRY'] }] }] }).state;
}

test('Warp Rifts permits a matching greater daemon anchor within 6 inches and rejects a wrong god', () => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Daemonic Incursion'], roster: [
    { name: 'Reserve', models: [{ ...profile, count: 2, keywords: ['LEGIONES DAEMONICA', 'KHORNE'], rules: ['Deep Strike'] }] },
    { name: 'Bloodthirster', models: [{ ...profile, name: 'Bloodthirster', keywords: ['LEGIONES DAEMONICA', 'KHORNE', 'MONSTER'] }] },
  ] }).state;
  const state = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...profile, keywords: ['INFANTRY'] }] }] }).state;
  const [reserve, reserve2, anchor] = state.models!;
  anchor.position = { x: 16, y: 12 };
  const active: Snapshot = { ...state, round: 2, active: 1, firstPlayer: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: { 1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } } };
  assert.ok(closeDeepStrikeOptions(active, 1, reserve.id).includes('Warp Rifts'));
  const placements = [{ id: reserve.id, position: { x: 12, y: 12 } }, { id: reserve2.id, position: { x: 13.5, y: 12 } }];
  assert.equal(closeDeepStrikeRegionIssue(active, 1, 'Warp Rifts', placements), undefined);
  active.armies![1]![1].models[0].keywords = ['LEGIONES DAEMONICA', 'NURGLE', 'MONSTER'];
  assert.ok(closeDeepStrikeRegionIssue(active, 1, 'Warp Rifts', placements));
});

test('Daemonic Incursion weapon enhancements apply their god gated profile changes', () => {
  const argath = roster('Daemonic Incursion', ['A’rgath, The King of Blades'], ['LEGIONES DAEMONICA', 'KHORNE', 'CHARACTER']);
  const argathBearer = argath.models![0];
  assert.deepEqual([boardModelProfile(argath, argathBearer)!.weapons![0].attacks,
    boardModelProfile(argath, argathBearer)!.weapons![0].strength], [3, 6]);
  const unstamped = { ...argath, armies: structuredClone(argath.armies) };
  unstamped.armies![1]![0].models[0].keywords = ['LEGIONES DAEMONICA', 'TZEENTCH', 'CHARACTER'];
  assert.deepEqual([boardModelProfile(unstamped, argathBearer)!.weapons![0].attacks,
    boardModelProfile(unstamped, argathBearer)!.weapons![0].strength], [2, 5]);

  const stave = roster('Daemonic Incursion', ['The Everstave'], ['LEGIONES DAEMONICA', 'TZEENTCH', 'CHARACTER']);
  const ranged = boardModelProfile(stave, stave.models![0])!.weapons![1];
  assert.deepEqual([ranged.range, ranged.strength], [21, 5]);
});

test('The Endless Gift grants only its Nurgle bearer Feel No Pain 5+', () => {
  const state = roster('Daemonic Incursion', ['The Endless Gift'], ['LEGIONES DAEMONICA', 'NURGLE', 'CHARACTER']);
  assert.ok(boardModelProfile(state, state.models![0])!.rules?.some(rule => /Feel No Pain 5/i.test(rule)));
  const wrongGod = { ...state, armies: structuredClone(state.armies) };
  wrongGod.armies![1]![0].models[0].keywords = ['LEGIONES DAEMONICA', 'KHORNE', 'CHARACTER'];
  assert.ok(!boardModelProfile(wrongGod, wrongGod.models![0])!.rules?.some(rule => /Feel No Pain 5/i.test(rule)));
});

test('Font of Spores improves nearby Nurgle melee AP only while in range', () => {
  const state = roster('Plague Legion', ['Font of Spores (Aura)'], ['LEGIONES DAEMONICA', 'NURGLE', 'MONSTER', 'CHARACTER']);
  const [source, friend] = state.models!;
  source.position = { x: 10, y: 10 };
  friend.position = { x: 15, y: 10 };
  assert.equal(boardModelProfile(state, friend)!.weapons![0].ap, -1);
  friend.position = { x: 20, y: 10 };
  assert.equal(boardModelProfile(state, friend)!.weapons![0].ap, 0);
});

test('Droning Shroud prevents ranged attacks beyond 18 inches against a nearby Nurgle unit', () => {
  const state = roster('Plague Legion', ['Droning Shroud (Aura)'], ['LEGIONES DAEMONICA', 'NURGLE', 'MONSTER', 'CHARACTER']);
  const [source, friend, enemy] = state.models!;
  source.position = { x: 10, y: 10 };
  friend.position = { x: 15, y: 10 };
  enemy.position = { x: 35, y: 10 };
  const shooting = { ...state, phase: 2, active: 2 as const, firstPlayer: 1 as const };
  assert.throws(() => applyAction(shooting, [], 2, { type: 'proposeShot', attacker: enemy.id, target: friend.id, weapon: 1 }), /Droning Shroud/);
});

test('Mantle of Gloom subtracts 1 OC from an enemy unit engaged with its bearer', () => {
  const state = roster('Shadow Legion', ['Mantle of Gloom (Aura)'], ['LEGIONES DAEMONICA', 'CHARACTER', 'SHADOW LEGION']);
  const [bearer, friendly, enemy] = state.models!;
  bearer.position = { x: 10, y: 10 };
  friendly.position = { x: 35, y: 35 };
  enemy.position = { x: 11.5, y: 10 };
  const objective = { ...state, layout: layout.parse({ id: 'gloom', name: 'Gloom', terrain: [], objectives: [{ name: 'Point', marker: enemy.position }] }) };
  assert.equal(objectiveControlForState(objective)[0].oc[2], 0);
});

test('Soulstealer restores a wound after a Slaanesh bearer kills in melee', () => {
  const state = roster('Daemonic Incursion', ['Soulstealer'], ['LEGIONES DAEMONICA', 'SLAANESH', 'CHARACTER']);
  const [bearer, friend, victim] = state.models!;
  bearer.position = { x: 10, y: 10 };
  friend.position = { x: 40, y: 40 };
  victim.position = { x: 11.5, y: 10 };
  bearer.wounds = 2;
  victim.wounds = 1;
  state.armies![1]![0].models[0].weapons![0].attacks = 10;
  state.armies![2]![0].models[0].toughness = 1;
  state.armies![2]![0].models[0].save = 6;
  const fight: Snapshot = { ...state, phase: 4, phaseOpening: '1:1:4', active: 1, firstPlayer: 1,
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [1, 2], moved: [] } } };
  const staged = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee', attacker: bearer.id, target: victim.id, weapon: 0 }).state;
  const resolved = Array.from({ length: 300 }, (_, index) => withEvaluationSeed(index + 1,
    () => applyAction(staged, [], 2, { type: 'approve' })).state).find(result =>
      result.models?.find(model => model.id === victim.id)?.wounds === 0 && result.models?.find(model => model.id === bearer.id)!.wounds > 2);
  assert.ok(resolved, 'expected a melee kill followed by a successful Soulstealer recovery roll');
});

test('Fade to Darkness returns a qualifying unengaged Shadow Legion unit to reserves after a kill', () => {
  const state = roster('Shadow Legion', ['Fade to Darkness'], ['LEGIONES DAEMONICA', 'CHARACTER', 'SHADOW LEGION']);
  const [bearer, friend, enemy] = state.models!;
  bearer.position = { x: 10, y: 10 };
  friend.position = { x: 40, y: 40 };
  enemy.position = { x: 30, y: 10 };
  const phase = movementPhaseKey({ ...state, phase: 4 });
  const fight: Snapshot = { ...state, phase: 4, active: 1, firstPlayer: 1, phaseOpening: phase,
    pending: { type: 'transition', endTurn: true, approvals: [], reaction: null },
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } }, rosterStratagemEffects: { ['Shadow Legion kill:1-0']: phase } };
  assert.ok(daemonDetachmentAbilityOptions(fight, 1, bearer.id).some(option => option.rule === 'Fade to Darkness'));
  const returned = applyAction(fight, [], 1, { type: 'useDaemonDetachmentAbility', id: bearer.id, rule: 'Fade to Darkness' }).state;
  assert.equal(returned.models?.find(model => model.id === bearer.id)?.position, null);
  assert.deepEqual(returned.setup?.formations?.[1]?.reserves, [0]);
});

test('Malice Made Manifest rolls mortal damage only against a unit engaged with its bearer', () => {
  const state = roster('Shadow Legion', ['Malice Made Manifest'], ['LEGIONES DAEMONICA', 'CHARACTER', 'SHADOW LEGION']);
  const [bearer, friend, enemy] = state.models!;
  bearer.position = { x: 10, y: 10 };
  friend.position = { x: 40, y: 40 };
  enemy.position = { x: 11.5, y: 10 };
  const phase = movementPhaseKey({ ...state, phase: 4 });
  const fight: Snapshot = { ...state, phase: 4, active: 1, firstPlayer: 1, phaseOpening: phase };
  assert.ok(daemonDetachmentAbilityOptions(fight, 1, bearer.id).some(option => option.rule === 'Malice Made Manifest'));
  const used = withRecordedMatchRandom([6], () => applyAction(fight, [], 1,
    { type: 'useDaemonDetachmentAbility', id: bearer.id, rule: 'Malice Made Manifest', target: '2-0' })).state;
  assert.equal(used.models?.find(model => model.id === enemy.id)?.wounds, 1);
  assert.ok(daemonDetachmentAbilityOptions({ ...used, phase: 5 }, 1, bearer.id).every(option => option.rule !== 'Malice Made Manifest'));
});

test('Unholy Avalanche keeps a mounted Cavalcade unit eligible to charge after falling back', () => {
  const mounted = { ...profile, keywords: ['LEGIONES DAEMONICA', 'MOUNTED'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cavalcade of Chaos'], roster: [
    { name: 'Seekers', models: [mounted] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const [charger, enemy] = ready.models!;
  charger.position = { x: 10, y: 10 };
  enemy.position = { x: 30, y: 10 };
  const state: Snapshot = { ...ready, phase: 3, active: 1, firstPlayer: 1,
    fallBacks: { '1-0': { turn: cpTurn(ready), mode: 'ordered', moved: true } } };
  assert.equal(declareChargeIssue(state, 1, [charger]), undefined);

  const control = { ...state, rosterDetachments: { ...state.rosterDetachments, 1: ['Blood Legion'] } };
  assert.match(declareChargeIssue(control, 1, [charger]) ?? '', /отступал/);
});

test('Soul-shattering Charge extends melee targets for the charged unit through the Fight phase only', () => {
  const mounted = { ...profile, keywords: ['LEGIONES DAEMONICA', 'MOUNTED'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cavalcade of Chaos'], roster: [
    { name: 'Seekers', enhancements: ['Soul-shattering Charge (Upgrade)'], models: [mounted, mounted] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const [first, second, enemy] = ready.models!;
  first.position = { x: 10, y: 10 };
  second.position = { x: 10, y: 12 };
  enemy.position = { x: 11, y: 12 };
  const phase = movementPhaseKey({ ...ready, phase: 4 });
  const fight: Snapshot = { ...ready, phase: 4, active: 1, firstPlayer: 1, phaseOpening: phase,
    charges: { '1-0': { phase: '1:1:3', dice: [4, 3], moved: true, movedModels: ['1-0-0-0'], successful: true, target: '2-0' } },
    fightActivation: { phase, unit: '1-0' } };
  assert.ok(daemonDetachmentAbilityOptions(fight, 1, first.id).some(option => option.rule === 'Soul-shattering Charge'));
  const used = applyAction(fight, [], 1, { type: 'useDaemonDetachmentAbility', id: first.id, rule: 'Soul-shattering Charge' }).state;
  assert.equal(extendedMeleeTarget(used, first, [enemy]), true);
  assert.equal(extendedMeleeTarget({ ...used, phase: 5 }, first, [enemy]), false);
});
