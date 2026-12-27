import assert from 'node:assert/strict';
import { test } from 'node:test';
import { automaticWeaponAbilities, boardModelProfile, canChargeAfterAdvance, darkPactOptions, detachmentChargeRollBonus,
  cpTurn, daemonDetachmentAbilityOptions, feelNoPainThreshold, hasDeepStrike, hasModelRule, initial, movementCharacteristic,
  movementPhaseKey, seductiveGambitActive, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

type Unit = NonNullable<NonNullable<Snapshot['armies']>[1]>[number];
const gun = { name: 'Warpfire', count: 1, range: 18, attacks: 2, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] as string[] };
const claws = { ...gun, name: 'Claws', range: null };
const daemon: ModelProfile = { name: 'Daemon', count: 1, movement: 7, leadership: 7, oc: 1, toughness: 5, save: 5,
  wounds: 4, keywords: ['LEGIONES DAEMONICA', 'INFANTRY', 'CHARACTER'], rules: [],
  weapons: [gun, claws], footprint: { shape: 'round', diameter: 32 } };

function battlefield(detachment: string, units: Unit[]) {
  const setup = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Legiones Daemonica', detachments: [detachment], roster: units }).state;
  const state = applyAction(setup, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [{ ...daemon, keywords: ['INFANTRY'] }] }] }).state;
  state.models?.forEach((model, index) => { model.position = { x: model.owner === 1 ? 10 : 16, y: 10 + index * 2 }; });
  return { ...state, firstPlayer: 1 as const, active: 1 as const };
}

test('Lords of the Warp increase Leadership, OC and the Swollen bearer’s actual starting wounds', () => {
  const state = battlefield('Lords of the Warp', [{ name: 'Poxbringer', models: [daemon], enhancements: ['Swollen with Power (Upgrade)'] },
    { name: 'Great Unclean One', models: [{ ...daemon, keywords: [...daemon.keywords, 'MONSTER'] }] }]);
  const [bearer, monster] = state.models!;
  const profile = boardModelProfile(state, bearer)!;
  assert.deepEqual([profile.leadership, profile.oc, profile.wounds, bearer.wounds, bearer.maxWounds], [6, 2, 6, 6, 6]);
  assert.equal(boardModelProfile(state, monster)?.leadership, 7);
});

test('Blood Legion gives the bearer a charge bonus and the aura grants Lance to non-Monster units', () => {
  const khorne = { ...daemon, keywords: [...daemon.keywords, 'KHORNE'] };
  const make = (enhancement: string) => battlefield('Blood Legion', [
    { name: 'Bloodmaster', models: [khorne], enhancements: [enhancement] },
    { name: 'Bloodthirster', models: [{ ...khorne, keywords: [...khorne.keywords, 'MONSTER'] }] },
    { name: 'Bloodletters', models: [{ ...khorne, keywords: ['LEGIONES DAEMONICA', 'INFANTRY', 'KHORNE', 'BATTLELINE'] }] },
  ]);
  const charge = make('Brazenmaw'), aura = make('Slaughterthirst (Aura)');
  assert.equal(detachmentChargeRollBonus(charge, charge.models![0]), 2);
  assert.equal(detachmentChargeRollBonus(charge, charge.models![2]), 0);
  assert.equal(automaticWeaponAbilities(boardModelProfile(aura, aura.models![1])!.weapons![1])?.lance, undefined);
  assert.equal(automaticWeaponAbilities(boardModelProfile(aura, aura.models![2])!.weapons![1])?.lance, true);
});

test('Warptide opens Advance and Charge for Battleline and Cavalcade applies the mounted Move upgrade', () => {
  const battleline = { ...daemon, keywords: [...daemon.keywords, 'BATTLELINE'] };
  const warptide = battlefield('Warptide', [{ name: 'Daemonettes', models: [battleline], enhancements: ['Bane-forged Weapons (Upgrade)'] }]);
  const attacker = warptide.models![0];
  assert.equal(canChargeAfterAdvance(warptide, 1, [attacker]), true);
  assert.equal(boardModelProfile(warptide, attacker)?.weapons?.[0].strength, 5);
  const mounted = battlefield('Cavalcade of Chaos', [{ name: 'Seekers', models: [{ ...daemon, keywords: [...daemon.keywords, 'MOUNTED'] }],
    enhancements: ['Apocalyptic Steeds (Upgrade)'] }]);
  assert.equal(movementCharacteristic(mounted, mounted.models![0]), 8);
});

test('Shadow Legion roster allies gain Undivided, Deep Strike, Dark Pacts and bearer Scouts', () => {
  const belakor = { ...daemon, name: 'Be’lakor', keywords: [...daemon.keywords, 'EPIC HERO', 'MONSTER'] };
  const lord = { ...daemon, name: 'Chaos Lord', keywords: ['HERETIC ASTARTES', 'CHARACTER', 'INFANTRY'] };
  const state = battlefield('Shadow Legion', [{ name: belakor.name, models: [belakor] },
    { name: lord.name, models: [lord], enhancements: ['Leaping Shadows'] },
    { name: 'Pink Horrors', models: [{ ...daemon, keywords: [...daemon.keywords, 'TZEENTCH'] }] }]);
  const [prince, ally, horrors] = state.models!;
  assert.ok(ally.keywords?.includes('SHADOW LEGION') && ally.keywords.includes('UNDIVIDED'));
  assert.ok(hasDeepStrike(state.armies![1]![1], ['Shadow Legion']));
  assert.ok(hasModelRule(boardModelProfile(state, ally)!, 'Deep Strike'));
  assert.ok(hasModelRule(boardModelProfile(state, ally)!, 'Scouts 9'));
  assert.ok(hasModelRule(boardModelProfile(state, horrors)!, 'Stealth'));
  assert.ok(darkPactOptions({ ...state, phase: 2 }, 1, prince.id, false));
  assert.throws(() => battlefield('Shadow Legion', [{ name: belakor.name, models: [belakor] },
    { name: 'Vindicator', models: [lord] }]), /Thralls of the First Prince/);
});

test('Improbable Shield applies against psychic and mortal damage to a friendly Tzeentch unit', () => {
  const tzeentch = { ...daemon, keywords: [...daemon.keywords, 'TZEENTCH'] };
  const state = battlefield('Scintillating Legion', [{ name: 'Changecaster', models: [tzeentch], enhancements: ['Improbable Shield (Aura)'] },
    { name: 'Pink Horrors', models: [tzeentch] }]);
  const target = state.models![1];
  assert.equal(feelNoPainThreshold(state, target), undefined);
  assert.equal(feelNoPainThreshold(state, target, false, true), 4);
  assert.equal(feelNoPainThreshold(state, target, true), 4);
});

test('Maggot Maws tests Battle-shock and Cankerblight gives the target owner control of the model loss', () => {
  const state = battlefield('Plague Legion', [{ name: 'Poxbringer', models: [{ ...daemon, keywords: [...daemon.keywords, 'NURGLE'] }],
    enhancements: ['Maggot Maws'] }, { name: 'Second Poxbringer', models: [{ ...daemon, keywords: [...daemon.keywords, 'NURGLE'] }], enhancements: ['Cankerblight (Aura)'] }]);
  const [source, aura, target] = state.models!;
  aura.position = { x: 13, y: 12 }; target.position = { x: 15, y: 10 };
  const shooting = { ...state, phase: 2 };
  const tested = withRecordedMatchRandom([1, 1, 1], () => applyAction(shooting, [], 1,
    { type: 'useDaemonDetachmentAbility', id: source.id, rule: 'Maggot Maws', target: '2-0' })).state;
  assert.ok(tested.models?.find(model => model.id === target.id)?.battleShocked);
  assert.equal(tested.postShotChoice?.[0].rule, 'Cankerblight');
  assert.equal(tested.collateralDamageQueue, undefined);
  const accepted = applyAction(tested, [], 1, { type: 'resolvePostShotImpact', id: aura.id, target: '2-0' }).state;
  assert.equal(accepted.callousSacrificeLoss?.cause, 'Cankerblight');
  assert.throws(() => applyAction(accepted, [], 1, { type: 'resolveCallousSacrificeLoss', id: target.id }));
  const resolved = applyAction(accepted, [], 2, { type: 'resolveCallousSacrificeLoss', id: target.id }).state;
  assert.equal(resolved.models?.find(model => model.id === target.id)?.wounds, 0);
});

test('Seductive Gambit is offered after a completed charge and lasts only through the current turn', () => {
  const state = battlefield('Legion of Excess', [{ name: 'Daemonettes', models: [{ ...daemon, keywords: [...daemon.keywords, 'SLAANESH'] }] }]);
  const [source] = state.models!;
  const charge = { ...state, phase: 3 };
  assert.deepEqual(daemonDetachmentAbilityOptions(charge, 1, source.id), []);
  const completed: Snapshot = { ...charge, charges: { '1-0': { phase: movementPhaseKey(charge), dice: [4, 3],
    moved: true, successful: true, target: '2-0' } } };
  const used = applyAction(completed, [], 1, { type: 'useDaemonDetachmentAbility', id: source.id, rule: 'Seductive Gambit' }).state;
  assert.equal(seductiveGambitActive({ ...used, phase: 4 }, source.id), true);
  assert.equal(seductiveGambitActive({ ...used, round: used.round + 1 }, source.id), false);
  assert.equal(cpTurn(used), cpTurn(completed));
});
