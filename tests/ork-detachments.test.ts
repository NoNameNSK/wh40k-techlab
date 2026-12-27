import assert from 'node:assert/strict';
import { test } from 'node:test';
import { automaticWeaponAbilities, boardModelProfile, canRerollBloodSurge, hasModelRule, initial, isRiledUp, loneOperativeDistance, movementPhaseKey, orkDetachmentEnhancementOptions, unitPsychicOptions,
  tryDatButtonOption, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

type Unit = NonNullable<NonNullable<Snapshot['armies']>[1]>[number];
const gun = { name: 'Shoota', count: 1, range: 18, attacks: 2, hit: 5, strength: 4, ap: 0, damage: 1, keywords: [] as string[] };
const choppa = { ...gun, name: 'Choppa', range: null };
const boy: ModelProfile = { name: 'Boy', count: 1, movement: 6, leadership: 7, oc: 1, toughness: 5, save: 5,
  wounds: 2, keywords: ['ORKS', 'INFANTRY'], rules: ['Waaagh!'], weapons: [gun, choppa], footprint: { shape: 'round', diameter: 32 } };

function battlefield(detachment: string, units: Unit[]): Snapshot {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Orks', detachments: [detachment], roster: units }).state;
  const state = applyAction(roster, [], 2, { type: 'setRoster', roster: [
    { name: 'Soldier', models: [{ ...boy, keywords: ['INFANTRY'] }] },
    { name: 'Tank', models: [{ ...boy, keywords: ['VEHICLE'] }] },
  ] }).state;
  state.models?.forEach((model, index) => { model.position = { x: model.owner === 1 ? 10 : 16, y: 10 + index * 2 }; });
  return { ...state, firstPlayer: 1, active: 1 };
}

test('Green Tide projects its defence and melee bonuses onto Boyz and preserves the unit size for attack bonuses', () => {
  const state = battlefield('Green Tide', [{ name: 'Boyz', models: [{ ...boy, count: 11 }], enhancements: ["'Ardboyz (Upgrade)"] }]);
  const profile = boardModelProfile(state, state.models![0])!;
  assert.equal(profile.save, 4);
  assert.equal(automaticWeaponAbilities(profile.weapons![1])?.sustainedHits, 1);
  assert.equal(boardModelProfile(state, state.models!.find(model => model.owner === 2)!)?.save, 5);
});

test('Shoota Boyz grants ranged Assault and the correct Supa-glowy Fing profiles and keywords', () => {
  const state = battlefield('Shoota Boyz', [{ name: 'Warboss', models: [{ ...boy, keywords: ['ORKS', 'INFANTRY', 'CHARACTER', 'WARBOSS'] }],
    enhancements: ['Supa-glowy Fing'] }]);
  state.riledUp = ['1-0'];
  const profiles = boardModelProfile(state, state.models![0])!.weapons!;
  assert.equal(profiles[0].range, 21);
  const abilities = automaticWeaponAbilities(profiles[0], ['INFANTRY']);
  assert.equal(abilities?.assault, true);
  assert.equal(abilities?.supaHazardous, true);
  assert.equal(abilities?.anti?.threshold, 4);
  assert.equal(automaticWeaponAbilities(profiles[1])?.hazardous, undefined);
});

test('Wurrband casts Roar of Mork against infantry and retains Visions of Violence for the opening Fight window', () => {
  const caster = { ...boy, name: 'Weirdboy', keywords: ['ORKS', 'INFANTRY', 'PSYKER', 'CHARACTER'],
    weapons: [{ ...gun, keywords: ['Psychic'] }, choppa] };
  const state = battlefield('Wurrband', [{ name: 'Weirdboy', models: [caster], enhancements: ['Warphead'] }]);
  const model = state.models![0];
  const profile = boardModelProfile(state, model)!;
  assert.equal(profile.weapons![0].strength, 5);
  assert.ok(hasModelRule(profile, 'Deadly Demise D6'));
  const moving: Snapshot = { ...state, phase: 1 };
  assert.deepEqual([...unitPsychicOptions(moving, 1, model.id)[0].targets!.keys()], ['2-0']);
  const cast = withRecordedMatchRandom([1, 5, 1, 2], () => applyAction(moving, [], 1,
    { type: 'resolveUnitPsychic', id: model.id, rule: 'Roar of Mork', target: '2-0', rerollFailure: true }));
  assert.match(cast.label!, /1 → 5.*Warphead/);
  assert.equal(cast.state.models?.find(unit => unit.owner === 2)?.battleShocked, true);
  const fighting = { ...cast.state, phase: 4 };
  assert.equal(unitPsychicOptions(fighting, 1, model.id).length, 0);
  assert.ok(unitPsychicOptions({ ...fighting, phaseOpening: movementPhaseKey(fighting) }, 1, model.id)
    .some(option => option.rule.rule === 'Visions of Violence'));
});

test('Da Boss is Watchin can be used once and expires at the start of the next friendly turn', () => {
  const state = battlefield('War Horde', [{ name: 'Warboss', models: [{ ...boy, keywords: ['ORKS', 'INFANTRY', 'CHARACTER', 'WARBOSS'] }],
    enhancements: ["Da Boss is Watchin'"] }]);
  const id = state.models![0].id;
  const used = applyAction({ ...state, phase: 1 }, [], 1, { type: 'useOrkDetachmentEnhancement', id }).state;
  assert.ok(isRiledUp(used, '1-0'));
  assert.ok(isRiledUp({ ...used, active: 2 }, '1-0'));
  const next = { ...used, round: used.round + 1 };
  assert.equal(isRiledUp(next, '1-0'), false);
  assert.equal(orkDetachmentEnhancementOptions(next, 1, id), undefined);
});

test('Dreadherder gains Lone Operative beside an eligible Walker and cannot choose a distant target', () => {
  const state = battlefield('Dread Mob', [
    { name: 'Big Mek', models: [{ ...boy, keywords: ['ORKS', 'INFANTRY', 'CHARACTER', 'BIG MEK'] }], enhancements: ['Dreadherder'] },
    { name: 'Deff Dread', models: [{ ...boy, keywords: ['ORKS', 'VEHICLE', 'WALKER'] }] },
    { name: 'Gorkanaut', models: [{ ...boy, keywords: ['ORKS', 'VEHICLE', 'WALKER'] }] },
  ]);
  const [source, , far] = state.models!;
  far.position = { x: 24, y: 24 };
  const shooting = { ...state, phase: 2 };
  assert.equal(loneOperativeDistance(shooting, [source]), 12);
  assert.deepEqual([...orkDetachmentEnhancementOptions(shooting, 1, source.id)!.targets!.keys()], ['1-1']);
  assert.throws(() => applyAction(shooting, [], 1, { type: 'useOrkDetachmentEnhancement', id: source.id, target: '1-2' }));
  const used = applyAction(shooting, [], 1, { type: 'useOrkDetachmentEnhancement', id: source.id, target: '1-1' });
  assert.match(used.label!, /Dreadherder.*Deff Dread/);
  assert.equal(orkDetachmentEnhancementOptions(used.state, 1, source.id), undefined);
});

test('Try Dat Button keeps two different bonuses, resolves one Hazard roll and rejects Titanic units', () => {
  const walker = { ...boy, keywords: ['ORKS', 'VEHICLE', 'WALKER'] };
  const state = battlefield('Dread Mob', [
    { name: 'Deff Dread', models: [walker] },
    { name: 'Stompa', models: [{ ...walker, keywords: [...walker.keywords, 'TITANIC'] }] },
  ]);
  const [dread, stompa, target] = state.models!;
  const shooting = { ...state, phase: 2 };
  assert.equal(tryDatButtonOption(shooting, 1, stompa.id), undefined);
  const pressed = withRecordedMatchRandom([2, 1, 6], () => applyAction(shooting, [], 1, { type: 'tryDatButton', id: dread.id, dice: 2 }));
  assert.match(pressed.label!, /D6: 2, 1, 6/);
  const profile = boardModelProfile(pressed.state, dread)!.weapons![0];
  assert.equal(profile.attacks, 3);
  assert.equal(profile.ap, -1);
  assert.equal(tryDatButtonOption(pressed.state, 1, dread.id), undefined);
  const shot = applyAction(pressed.state, [], 1, { type: 'proposeShot', attacker: dread.id, target: target.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([1, 1, 1, 5], () => applyAction(shot, [], 2, { type: 'approve' }));
  assert.match(resolved.label!, /Try Dat Button!.*Hazardous: 5/);
});

test('Morgog’s Finkin’ Cap opens once at opposing Movement close and may reroll while riled up', () => {
  const rule = 'Morgog’s Finkin’ Cap';
  const ready = battlefield('Brute Bosses', [{ name: 'Warboss', models: [{ ...boy, keywords: ['ORKS', 'INFANTRY', 'CHARACTER', 'WARBOSS'] }],
    enhancements: [rule] }]);
  const moving: Snapshot = { ...ready, active: 2, phase: 1, riledUp: ['1-0'], pending: { type: 'transition', approvals: [2], reaction: null } };
  const offered = applyAction(moving, [], 1, { type: 'approve' }).state;
  assert.equal(offered.proximityMove?.options[0]?.rule, rule);
  const accepted = withRecordedMatchRandom([2], () => applyAction(offered, [], 1, { type: 'acceptProximityMove', unit: '1-0' })).state;
  assert.equal(accepted.proximityMove?.options[0].limit, 2);
  assert.equal(canRerollBloodSurge({ ...accepted, riledUp: [] }, 1, '1-0'), false);
  assert.equal(canRerollBloodSurge(accepted, 1, '1-0'), true);
  const rerolled = withRecordedMatchRandom([5], () => applyAction(accepted, [], 1, { type: 'rerollBloodSurge', unit: '1-0' })).state;
  assert.equal(rerolled.proximityMove?.options[0].limit, 5);
  const finished = applyAction(rerolled, [], 1, { type: 'finishProximityMove', unit: '1-0',
    moves: [{ id: ready.models![0].id, position: { x: 9, y: 10 } }] }).state;
  assert.equal(finished.proximityMove, undefined);
  assert.equal(finished.attackAbilityUses?.['1:' + rule], 'battle');
});

test('Madcap Meks resolves Temperamental Shokka and marks a unit hit by Enhanced Runt-maw', () => {
  const mek = { ...boy, name: 'Big Mek with Shokk Attack Gun', keywords: ['ORKS', 'INFANTRY', 'CHARACTER', 'BIG MEK'],
    weapons: [{ ...gun, name: 'Shokk Attack Gun', attacks: 1 }] };
  const state = battlefield('Madcap Meks', [{ name: mek.name, models: [mek], enhancements: ['Temperamental Shokka (Upgrade)'] }]);
  const [source, target] = state.models!;
  const shooting = { ...state, phase: 2 };
  const activated = withRecordedMatchRandom([1], () => applyAction(shooting, [], 1, { type: 'useOrkDetachmentEnhancement', id: source.id })).state;
  assert.ok(automaticWeaponAbilities(boardModelProfile(activated, source)!.weapons![0])?.torrent);
  const shot = withRecordedMatchRandom([1], () => applyAction(activated, [], 1,
    { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 })).state;
  const resolved = withRecordedMatchRandom([1], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.models?.find(model => model.id === source.id)?.wounds, 0);
  const runtmaw = battlefield('Madcap Meks', [{ name: mek.name, models: [mek], enhancements: ['Enhanced Runt-maw (Upgrade)'] }]);
  const [runtSource, runtTarget] = runtmaw.models!;
  const hit = withRecordedMatchRandom([4], () => applyAction({ ...runtmaw, phase: 2 }, [], 1, { type: 'proposeShot', attacker: runtSource.id, target: runtTarget.id, weapon: 0 })).state;
  const markedHit = withRecordedMatchRandom([6, 1], () => applyAction(hit, [], 2, { type: 'approve' })).state;
  assert.equal(markedHit.postShotChoice?.[0]?.rule, 'Enhanced Runt-maw');
  const marked = applyAction(markedHit, [], 1, { type: 'resolvePostShotImpact', id: runtSource.id, target: '2-0' }).state;
  assert.equal(marked.postShotEffects?.['2-0']?.[0]?.rule, 'Enhanced Runt-maw');
});

test('Unpredictable Genius applies Seekerz before the shot and lets the player choose secondary Hop Splat damage', () => {
  const state = battlefield('Madcap Meks', [{ name: 'Morkanaut', models: [{ ...boy, keywords: ['ORKS', 'VEHICLE', 'WALKER', 'MORKANAUT'] }] }]);
  const [source, primary, secondary] = state.models!;
  const shooting = { ...state, phase: 2 };
  const declare = () => applyAction(shooting, [], 1, { type: 'proposeShot', attacker: source.id, target: primary.id, weapon: 0 });
  const seek = withRecordedMatchRandom([4], declare);
  assert.match(seek.label!, /D6: 4 · Seekerz/);
  const resolved = withRecordedMatchRandom([4, 1, 1], () => applyAction(seek.state, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0].hit.threshold, 4);
  const hop = withRecordedMatchRandom([2], declare).state;
  assert.deepEqual(hop.postShotChoice?.[0].targets, ['2-1']);
  assert.throws(() => applyAction(hop, [], 2, { type: 'approve' }));
  const damage = withRecordedMatchRandom([3], () => applyAction(hop, [], 1,
    { type: 'resolvePostShotImpact', id: source.id, target: '2-1' }));
  assert.match(damage.label!, /Hop Splat · 2-1 · D3: 2/);
  assert.equal(damage.state.pending?.type, 'shot');
  assert.equal(damage.state.models?.find(model => model.id === secondary.id)?.wounds, 0);
});
