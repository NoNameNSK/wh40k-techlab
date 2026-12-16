import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardModelProfile, feelNoPainThreshold, fightMoveDistance, initial, movementCharacteristic, naturalisedCamouflageOptions, snapshot, sporeMineProfile, sporeMineTokens, movementPhaseKey, synapticImperativeActive, unitInSynapseRange, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { counterchargeBaseCost, fightOrder, reservePlacementDenial, synapticImperatives, unitLeadershipCharacteristic } from '@techlab/protocol';
import { withEvaluationSeed, withRecordedMatchRandom } from '../apps/server/match-random.ts';

test('Leader-beasts applies the correct keywords and saves by datasheet and seat', () => {
  const [token] = sporeMineTokens(initial, 1, [{ x: 21, y: 25 }]);
  for (const [datasheet, warrior] of [
    ['Tyranid Warriors with Ranged Bio-weapons', true],
    ['Tyranid Warriors with Melee Bio\u2011weapons', true],
    ['Tyranid Prime with Lash Whip', false],
    ['Winged Tyranid Prime', false],
  ] as const) {
    const model = { ...token, unit: datasheet, id: '1-0-0-0' };
    const original = { ...sporeMineProfile, keywords: ['Tyranids'], invulnerable: 6 };
    const state = { ...initial, spawnedProfiles: { [model.id]: original }, rosterDetachments: { 1: ['Warrior Bioform Onslaught'] } };
    const profile = boardModelProfile(state, model);
    assert.equal(profile?.invulnerable, 5);
    assert.deepEqual(profile?.keywords, warrior ? ['Tyranids', 'Tyranid Warriors', 'Battleline'] : ['Tyranids']);
    assert.deepEqual(boardModelProfile({ ...state, rosterDetachments: { 2: ['Warrior Bioform Onslaught'] } }, model), original);
    assert.equal(boardModelProfile({ ...state, spawnedProfiles: { [model.id]: { ...original, invulnerable: 4 } } }, model)?.invulnerable, 4);
  }
});

test('Warrior Bioform enhancements distinguish unit-wide melee hit rolls from bearer-only wound rerolls and AP', () => {
  const melee = { name: 'Talons', range: null, attacks: 1, hit: 4, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
  const ranged = { ...melee, name: 'Spinefists', range: 18 };
  const warrior = { ...sporeMineProfile, name: 'Warrior', toughness: 4, keywords: ['Tyranids'], weapons: [melee, ranged] };
  const leader = { ...warrior, name: 'Winged Tyranid Prime', keywords: ['Tyranids', 'Character'] };
  function battle(enhancement: string) {
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Warrior Bioform Onslaught'], roster: [
      { name: 'Tyranid Warriors with Melee Bio-weapons', models: [warrior] },
      { name: leader.name, attachedTo: 0, enhancements: [enhancement], models: [leader] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Guard', models: [
      { ...sporeMineProfile, name: 'Guard', wounds: 5, toughness: 4, save: 4 },
    ] }] }).state;
    const [bodyguard, prime, enemy] = roster.models!;
    bodyguard.position = { x: 12, y: 12 };
    prime.position = { x: 12, y: 13 };
    enemy.position = { x: 13.5, y: 12.5 };
    const state: Snapshot = { ...roster, firstPlayer: 1, phase: 4 };
    state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    function fight(attacker: typeof prime, dice: number[], current = state) {
      const pending = applyAction(current, [], 1, { type: 'proposeShot', mode: 'melee', attacker: attacker.id,
        target: enemy.id, weapon: 0 }).state;
      return withRecordedMatchRandom(dice, () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
    }
    return { state, bodyguard, prime, fight };
  }
  const ocular = battle('Ocular Adaptation');
  assert.equal(ocular.fight(ocular.bodyguard, [3, 2])?.hit.threshold, 3);
  const deadPrime = { ...ocular.state, models: ocular.state.models!.map(model => model.id === ocular.prime.id ? { ...model, wounds: 0 } : model) };
  assert.equal(ocular.fight(ocular.bodyguard, [3], deadPrime)?.hit.threshold, 4);
  const elevated = battle('Elevated Might');
  const empowered = elevated.fight(elevated.prime, [4, 1, 6, 1]);
  assert.deepEqual(empowered?.woundRerolls, [{ index: 0, value: 6, source: 'Elevated Might' }]);
  assert.equal(empowered?.saves[0]?.threshold, 5);
  assert.deepEqual(elevated.fight(elevated.bodyguard, [4, 1])?.woundRerolls, []);
  assert.deepEqual(boardModelProfile(elevated.state, elevated.prime)?.weapons?.map(weapon => weapon.ap), [-1, 0]);
});

function crusherBattle(enhancement: string, enemyKeyword = 'Vehicle', psychic = true) {
  const melee = { name: 'Claws', range: null, attacks: 1, hit: 4, strength: 4, ap: 0, damage: 3, count: 1, keywords: [] };
  const monster = { ...sporeMineProfile, name: 'Carnifex', wounds: 3, toughness: 4, save: 5, oc: 3,
    keywords: ['Tyranids', 'Monster'], weapons: [melee] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Crusher Stampede'], roster: [
    { name: monster.name, models: [monster], enhancements: [enhancement] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [
    { ...sporeMineProfile, name: 'Enemy', wounds: 5, toughness: 4, save: 4, keywords: [enemyKeyword],
      weapons: [melee, { ...melee, name: 'Blast', range: 18, attacks: 3, hit: null, strength: 9, ap: -5, damage: 1,
        keywords: psychic ? ['Torrent', 'Psychic'] : ['Torrent'] }] },
  ] }] }).state;
  const [bearer, enemy] = roster.models!;
  bearer.position = { x: 12, y: 12 };
  enemy.position = { x: 13.5, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, phase: 4 };
  state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  return { state, bearer, enemy };
}

test('Ominous Presence stacks with Enraged Behemoths and Monstrous Nemesis wounds Vehicles in melee', async () => {
  const { objectiveControlForState } = await import('@techlab/protocol');
  const { state, bearer } = crusherBattle('Ominous Presence');
  state.layout = { id: 'crusher', name: 'Crusher', terrain: [], objectives: [{ name: 'Relay', marker: bearer.position! }] };
  assert.equal(objectiveControlForState(state)[0].oc[1], 8);
  bearer.wounds = 2;
  assert.equal(objectiveControlForState(state)[0].oc[1], 6);
  bearer.battleShocked = true;
  assert.equal(objectiveControlForState(state)[0].oc[1], 0);
  for (const keyword of ['Vehicle', 'Monster', 'Infantry']) {
    const { state, bearer, enemy } = crusherBattle('Monstrous Nemesis', keyword);
    const action = { type: 'proposeShot', mode: 'melee', attacker: bearer.id, target: enemy.id, weapon: 0 } as const;
    const pending = applyAction(state, [], 1, action).state;
    const attack = withRecordedMatchRandom([6, 3, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
    assert.equal(attack?.wounds, keyword === 'Infantry' ? 0 : 1);
  }
});

test('Enraged Reserves offers an immediate retaliation on 2+ after a melee attack', () => {
  const { state, bearer, enemy } = crusherBattle('Enraged Reserves');
  state.active = 2;
  state.fightMovement!.phase = movementPhaseKey(state);
  const action = { type: 'proposeShot', mode: 'melee', attacker: enemy.id, target: bearer.id, weapon: 0 } as const;
  function kill(roll: number, current = state) {
    const pending = applyAction(current, [], 2, action).state;
    return snapshot.parse(withRecordedMatchRandom([6, 6, 1, roll], () => applyAction(pending, [], 1, { type: 'approve' })).state);
  }
  assert.equal(kill(2).fightOnDeathRules?.[bearer.id], 'Enraged Reserves');
  assert.equal(kill(2).retainedFighters, undefined);
  assert.equal(kill(1).fightOnDeath, undefined);
  assert.equal(kill(6, { ...state, fighting: { phase: movementPhaseKey(state), used: ['1-0'] } }).fightOnDeath, undefined);
});

test('Null Nodules opens at Psychic allocation and lasts for that phase once per battle', () => {
  function shoot(psychic: boolean, spent?: Snapshot['nullNodules']) {
    const { state, bearer, enemy } = crusherBattle('Null Nodules', 'Infantry', psychic);
    enemy.position = { x: 20, y: 12 };
    const pending = applyAction({ ...state, active: 2, phase: 2, round: spent ? 2 : 1, nullNodules: spent }, [], 2,
      { type: 'proposeShot', attacker: enemy.id, target: bearer.id, weapon: 1 }).state;
    return { bearer, offered: withEvaluationSeed(290, () => applyAction(pending, [], 1, { type: 'approve' })).state };
  }
  const { bearer, offered } = shoot(true);
  assert.equal(offered.attackRollWindow?.rule, 'Null Nodules');
  assert.equal(offered.attackRollWindow?.target, bearer.id);
  const used = snapshot.parse(withEvaluationSeed(290, () =>
    applyAction(offered, [], 1, { type: 'resolveAttackRoll', choice: 'change' })).state);
  assert.equal(used.lastShot?.dicePools?.[0]?.feelNoPain[0]?.threshold, 5);
  assert.equal(feelNoPainThreshold(used, bearer, false, true), 5);
  assert.equal(feelNoPainThreshold(used, bearer), undefined);
  assert.equal(feelNoPainThreshold({ ...used, phase: 3 }, bearer, false, true), undefined);
  assert.equal(shoot(false).offered.attackRollWindow, undefined);
  assert.equal(shoot(true, used.nullNodules).offered.attackRollWindow, undefined);
});

function unendingSwarmBattle(enhancement: string) {
  const rifle = { name: 'Spinefists', range: 18, attacks: 40, hit: 3, strength: 4, ap: -1, damage: 1, count: 1, keywords: [] };
  const brood = { ...sporeMineProfile, name: 'Termagant', movement: 6, save: 4, toughness: 4, wounds: 50,
    keywords: ['Tyranids', 'Infantry', 'Endless Multitude'], weapons: [rifle] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Unending Swarm'], roster: [
    { name: 'Termagants', models: [brood] },
    { name: 'Tyranid Prime', attachedTo: 0, enhancements: [enhancement], models: [
      { ...brood, name: 'Tyranid Prime', keywords: ['Tyranids', 'Character'] },
    ] },
    { name: 'Distant brood', models: [brood] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Rival', models: [{ ...brood, name: 'Rival', weapons: [{ ...rifle, attacks: 1 }] }] },
  ] }).state;
  const [member, bearer, distant, enemy] = roster.models!;
  member.position = { x: 12, y: 12 };
  bearer.position = { x: 12, y: 13 };
  distant.position = { x: 35, y: 12 };
  enemy.position = { x: 20, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, phaseOpening: '1:1:0' };
  return { state, member, bearer, distant, enemy };
}

test('Unending Swarm extends movement and fight moves only in the living bearer’s unit', () => {
  const hunger = unendingSwarmBattle('Relentless Hunger');
  assert.equal(movementCharacteristic(hunger.state, hunger.member), 8);
  assert.equal(movementCharacteristic(hunger.state, hunger.distant), 6);
  const onslaught = unendingSwarmBattle('Adrenalised Onslaught');
  assert.equal(fightMoveDistance(onslaught.state, onslaught.member), 6);
  assert.equal(fightMoveDistance(onslaught.state, onslaught.distant), 3);
  onslaught.bearer.wounds = 0;
  hunger.bearer.wounds = 0;
  assert.equal(fightMoveDistance(onslaught.state, onslaught.member), 3);
  assert.equal(movementCharacteristic(hunger.state, hunger.member), 6);
});

test('Naturalised Camouflage selects nearby broods in the first round and only grants ranged cover that round', () => {
  const { state, bearer, member, enemy } = unendingSwarmBattle('Naturalised Camouflage');
  assert.deepEqual(naturalisedCamouflageOptions(state, 1)[0]?.targets, [{ unit: '1-0', name: 'Termagants' }]);
  const select = { type: 'selectNaturalisedCamouflage', id: bearer.id, units: ['1-0'] } as const;
  assert.throws(() => applyAction(state, [], 1, { ...select, units: ['1-1'] }), /Naturalised Camouflage/);
  const camouflaged = snapshot.parse(applyAction(state, [], 1, { ...select, units: [...select.units] }).state);
  assert.deepEqual(naturalisedCamouflageOptions(camouflaged, 1), []);
  function threshold(round: number) {
    const pending = applyAction({ ...camouflaged, active: 2, phase: 2, round }, [], 2,
      { type: 'proposeShot', attacker: enemy.id, target: member.id, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 6, 4], () => applyAction(pending, [], 1, { type: 'approve' }))
      .state.lastShot?.dicePools?.[0]?.saves[0]?.threshold;
  }
  assert.equal(threshold(1), 4);
  assert.equal(threshold(2), 5);
});

test('Piercing Talons splits ordinary and critical wounds into pools with different AP', () => {
  const { state, member, enemy } = unendingSwarmBattle('Piercing Talons');
  const pending = applyAction({ ...state, phase: 2 }, [], 1,
    { type: 'proposeShot', attacker: member.id, target: enemy.id, weapon: 0 }).state;
  const offered = withEvaluationSeed(290, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(offered.attackRollWindow?.rule, 'Piercing Talons');
  assert.equal(offered.attackRollWindow?.stage, 'savePoolOrder');
  const resolved = withEvaluationSeed(290, () => applyAction(offered, [], 1, { type: 'resolveAttackRoll', choice: 'change' })).state;
  const result = resolved.lastShot?.dicePools?.[0];
  assert.equal(result?.saves.filter(save => save.ap === -2).length, result?.resolvedWounds.filter(roll => roll === 6).length);
  assert.ok(result?.saves.some(save => save.ap === -1));
  assert.equal(result?.saves[0]?.ap, -2);
});

test('Insurmountable Odds queues a D6 surge after an enemy shooting casualty and survives snapshot serialization', () => {
  const [body, casualty] = sporeMineTokens(initial, 1, [{ x: 21, y: 25 }, { x: 21, y: 26 }])
    .map((model, index) => ({ ...model, id: '1-0-0-' + index, unit: 'Termagants' }));
  const shooter = { ...sporeMineTokens(initial, 2, [{ x: 26, y: 25 }])[0], id: '2-0-0-0', unit: 'Attacker' };
  function shoot(detachments: string[], keywords: string[], wounds: number) {
    const state: Snapshot = { ...initial, phase: 2, firstPlayer: 2, active: 2, models: [body, casualty, shooter],
      rosterDetachments: { 1: detachments }, spawnedProfiles: { '1-0': { ...sporeMineProfile, keywords } } };
    const proposed = applyAction(state, [], 2, { type: 'proposeManualShooting', attacker: shooter.id,
      targets: [{ unit: '1-0', hit: true }], remaining: wounds === 0 ? [{ id: casualty.id, wounds }] : [] }).state;
    return snapshot.parse(applyAction(proposed, [], 1, { type: 'approve' }).state);
  }
  const keywords = ['Tyranids', 'Endless Multitude'];
  const state = shoot(['Unending Swarm'], keywords, 0);
  assert.deepEqual(state.proximityMove?.options[0]?.reactionRules, ['Insurmountable Odds']);
  assert.equal(state.proximityMove?.owner, 1);
  assert.equal(shoot(['Invasion Fleet'], keywords, 0).proximityMove, undefined);
  assert.equal(shoot(['Unending Swarm'], ['Tyranids'], 0).proximityMove, undefined);
  assert.equal(shoot(['Unending Swarm'], keywords, 1).proximityMove, undefined);
  const choose = () => withRecordedMatchRandom([4], () => applyAction(state, [], 1, {
    type: 'acceptProximityMove', unit: '1-0', reactionRule: 'Insurmountable Odds', surgeTarget: '2-0',
  })).state;
  const moved = choose();
  assert.equal(moved.proximityMove?.options[0]?.limit, 4);
  assert.deepEqual(choose(), moved);
  const rollback = applyAction(moved, [
    { version: 1, actor: 2, label: 'Shooting', after: state, voided: false },
    { version: 2, actor: 1, label: 'Insurmountable Odds', after: moved, voided: false },
  ], 1, { type: 'rollback', target: 2 });
  assert.equal(rollback.voidFrom, 2);
});



test('Protean Purpose replaces the selected target once per Norn during its owner’s Command phase', () => {
  const [norn] = sporeMineTokens(initial, 1, [{ x: 21, y: 25 }])
    .map(model => ({ ...model, id: '1-0-0-0', unit: 'Norn Emissary' }));
  const [enemy] = sporeMineTokens(initial, 2, [{ x: 26, y: 25 }])
    .map(model => ({ ...model, id: '2-0-0-0' }));
  const state: Snapshot = { ...initial, active: 1, phase: 0, round: 2, firstPlayer: 1,
    models: [norn, enemy], rosterDetachments: { 1: ['Talons of the Norn Queen'] },
    spawnedProfiles: { [norn.id]: { ...sporeMineProfile, rules: ['Singular Purpose'] } },
    singularPurpose: { [norn.id]: { objective: 0 } } };
  const action = { type: 'selectSingularPurpose', id: norn.id, purpose: { target: enemy.id } } as const;
  const changed = snapshot.parse(applyAction(state, [], 1, action).state);
  assert.deepEqual(changed.singularPurpose?.[norn.id], { target: '2-0' });
  assert.deepEqual(changed.proteanPurposeUses, [norn.id]);
  assert.throws(() => applyAction(changed, [], 1, action));
  assert.throws(() => applyAction({ ...state, active: 2 }, [], 1, action));
  assert.throws(() => applyAction({ ...state, phase: 1 }, [], 1, action));
  assert.throws(() => applyAction({ ...state, rosterDetachments: { 1: ['Invasion Fleet'] } }, [], 1, action));
});

test('Talons of the Norn Queen upgrades Emissary ranged wounds and the Assimilator invulnerable save', () => {
  const rifle = { name: 'Neuroparasite', range: 18, attacks: 1, hit: 3, strength: 2, ap: -5, damage: 1, count: 1, keywords: [] };
  const emissary = { ...sporeMineProfile, name: 'Norn Emissary', weapons: [rifle, { ...rifle, name: 'Talons', range: null }],
    keywords: ['Tyranids', 'Monster'] };
  const assimilator = { ...sporeMineProfile, name: 'Norn Assimilator', toughness: 8, keywords: ['Tyranids', 'Monster'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Talons of the Norn Queen'], roster: [
    { name: emissary.name, models: [emissary], enhancements: ['Destabilising Predation (Upgrade)'] },
    { name: assimilator.name, models: [assimilator], enhancements: ['Synaptoprescience (Upgrade)'] },
    { name: assimilator.name, models: [assimilator], enhancements: ['Destabilising Predation (Upgrade)'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Character', models: [{ ...sporeMineProfile, keywords: ['Character'], toughness: 8, weapons: [rifle] }] },
    { name: 'Infantry', models: [{ ...sporeMineProfile, keywords: ['Infantry'], toughness: 8 }] },
  ] }).state;
  const [norn, protector, wrongBearer, character, infantry] = roster.models!;
  for (const [index, model] of roster.models!.entries()) model.position = { x: index < 3 ? 12 : 20, y: 14 + index * 3 };
  const state: Snapshot = { ...roster, firstPlayer: 1, phase: 2 };
  const unselected = { ...state, rosterDetachments: {} };
  assert.deepEqual(boardModelProfile(state, norn)?.weapons?.map(weapon => weapon.keywords), [['Anti-Character 2+'], []]);
  assert.deepEqual(boardModelProfile(unselected, norn)?.weapons?.map(weapon => weapon.keywords), [[], []]);
  assert.equal(boardModelProfile(state, wrongBearer)?.invulnerable, undefined);
  assert.equal(boardModelProfile(state, protector)?.invulnerable, 4);
  assert.equal(boardModelProfile(unselected, protector)?.invulnerable, undefined);

  function shoot(battle: Snapshot, attacker: typeof norn, target: typeof protector, dice: number[]) {
    const pending = applyAction({ ...battle, active: attacker.owner }, [], attacker.owner,
      { type: 'proposeShot', attacker: attacker.id, target: target.id, weapon: 0 }).state;
    return withRecordedMatchRandom(dice, () => applyAction(pending, [], target.owner, { type: 'approve' }))
      .state.lastShot?.dicePools?.[0];
  }
  const anti = shoot(state, norn, character, [5, 2, 1]);
  assert.equal(anti?.wound.critical, 2);
  assert.equal(anti?.wounds, 1);
  assert.equal(shoot(state, norn, infantry, [5, 2])?.wounds, 0);
  assert.equal(shoot(state, character, protector, [6, 6, 4])?.saves[0]?.saved, true);
  assert.notEqual(shoot(unselected, character, protector, [6, 6, 4])?.saves[0]?.saved, true);
});


test('Synaptic Linchpin extends range from its living bearer without granting the Synapse keyword', () => {
  const bearer = { ...sporeMineProfile, name: 'Tyranid Prime', keywords: ['Tyranids', 'Character'] };
  const brood = { ...sporeMineProfile, name: 'Termagant', keywords: ['Tyranids'] };
  const state = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [
    { name: 'Tyranid Prime', models: [bearer], enhancements: ['Synaptic Linchpin'] },
    { name: 'Termagants', models: [brood] },
  ] }).state;
  state.models![0].position = { x: 20, y: 20 };
  state.models![1].position = { x: 28, y: 20 };
  assert.equal(unitInSynapseRange(state, 1, '1-1'), true);
  assert.equal(state.models![0].keywords?.includes('Synapse'), false);
  assert.equal(unitInSynapseRange({ ...state, rosterDetachments: { 1: ['Unending Swarm'] } }, 1, '1-1'), false);
  state.models![0].wounds = 0;
  assert.equal(unitInSynapseRange(state, 1, '1-1'), false);
});


test('Adaptive Biology upgrades at the start of either turn and persists after healing', () => {
  const profile = { ...sporeMineProfile, name: 'Tyranid Prime', wounds: 5, keywords: ['Tyranids', 'Character'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [
    { name: profile.name, models: [profile], enhancements: ['Adaptive Biology'] },
  ] }).state;
  const bearer = { ...roster.models![0], wounds: 4, position: { x: 20, y: 20 } };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 4, models: [bearer],
    pending: { type: 'transition', endTurn: true, approvals: [1], reaction: null } };
  assert.equal(feelNoPainThreshold(state, bearer), 5);
  const next = snapshot.parse(applyAction(state, [], 2, { type: 'approve' }).state);
  assert.equal(next.active, 2);
  assert.equal(feelNoPainThreshold(next, next.models![0]), 4);
  next.models![0].wounds = 5;
  assert.equal(feelNoPainThreshold(next, next.models![0]), 4);
  assert.equal(feelNoPainThreshold({ ...next, rosterDetachments: { 1: ['Unending Swarm'] } }, next.models![0]), undefined);
});

test('Feed the Swarm regenerates for free and tracks each Harvester and recipient for the phase', () => {
  const models = sporeMineTokens(initial, 1, [{ x: 20, y: 25 }, { x: 23, y: 25 }, { x: 26, y: 25 }])
    .map((model, index) => ({ ...model, id: '1-' + index + '-0-0',
      keywords: index === 1 ? ['Tyranids', 'Infantry'] : ['Tyranids', 'Harvester'], wounds: 1, maxWounds: 6 }));
  const state: Snapshot = { ...initial, models, firstPlayer: 1, active: 1, phase: 0,
    rosterDetachments: { 1: ['Assimilation Swarm'] } };
  const action = { type: 'useAssimilationRegeneration', rule: 'Feed the Swarm', source: '1-0', unit: '1-1',
    heal: models[1].id } as const;
  const next = snapshot.parse(withRecordedMatchRandom([5], () => applyAction(state, [], 1, action)).state);
  assert.equal(next.models?.[1].wounds, 5);
  assert.deepEqual(next.scores, state.scores);
  assert.throws(() => applyAction(next, [], 1, { ...action, unit: '1-2', heal: models[2].id }));
  assert.throws(() => applyAction(next, [], 1, { ...action, source: '1-2' }));
  assert.throws(() => applyAction({ ...state, active: 2 }, [], 1, action));
});

test('Feed the Swarm returns Endless Multitude infantry at full wounds and excludes characters', () => {
  const [source, survivor] = sporeMineTokens(initial, 1, [{ x: 19, y: 25 }, { x: 23, y: 25 }])
    .map((model, index) => ({ ...model, id: '1-' + index + '-0-0',
      keywords: index ? ['Tyranids', 'Infantry', 'Endless Multitude'] : ['Tyranids', 'Harvester'] }));
  const dead = [1, 2, 3, 4].map(index => ({ ...survivor, id: '1-1-0-' + index, position: null,
    wounds: 0, maxWounds: 2, keywords: index === 4 ? [...survivor.keywords, 'Character'] : survivor.keywords }));
  const state: Snapshot = { ...initial, models: [source, survivor, ...dead], firstPlayer: 1, active: 1, phase: 0,
    rosterDetachments: { 1: ['Assimilation Swarm'] } };
  const queued = snapshot.parse(applyAction(state, [], 1, { type: 'useAssimilationRegeneration',
    rule: 'Feed the Swarm', source: '1-0', unit: '1-1' }).state);
  assert.equal(queued.reanimation?.queue[0].remaining, 3);
  assert.deepEqual(queued.reanimation?.queue[0].eligibleModels, dead.slice(0, 3).map(model => model.id));
  const result = applyAction(queued, [], 1, { type: 'resolveReanimation', unit: '1-1', target: dead[0].id,
    position: { x: 24, y: 25 } }).state;
  assert.equal(result.models?.find(model => model.id === dead[0].id)?.wounds, 2);
  assert.equal(result.reanimation?.queue[0].remaining, 2);
});

test('Biophagic Flow extends eligible Harvesters and Regenerating Monstrosity permits a second regeneration', () => {
  const profile = { ...sporeMineProfile, name: 'Bearer', rules: [], wounds: 15, keywords: ['Tyranids', 'Character'] };
  const harvester = { ...profile, name: 'Harvester', keywords: ['Tyranids', 'Harvester'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Assimilation Swarm'], roster: [
    { name: 'Harvester one', models: [harvester] }, { name: 'Harvester two', models: [harvester] },
    { name: 'Harvester three', models: [harvester] },
    { name: 'Flow bearer', models: [profile], enhancements: ['Biophagic Flow (Aura)'] },
    { name: 'Regenerating bearer', models: [profile], enhancements: ['Regenerating Monstrosity'] },
  ] }).state;
  const [first, second, third, flow, target] = roster.models!;
  first.position = { x: 12, y: 25 };
  second.position = { x: 13, y: 26 };
  third.position = { x: 17, y: 24 };
  flow.position = { x: 12, y: 34 };
  target.position = { x: 20, y: 25 };
  target.wounds = 2;
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 0 };
  function regenerate(current: Snapshot, source: string) {
    return withRecordedMatchRandom([1], () => applyAction(current, [], 1, { type: 'useAssimilationRegeneration',
      rule: 'Feed the Swarm', source, unit: '1-4', heal: target.id })).state;
  }
  const outOfRange = { ...state, models: [first, second, third, { ...flow, position: { x: 12, y: 42 } }, target] };
  const destroyed = { ...state, models: [first, second, third, { ...flow, wounds: 0 }, target] };
  assert.throws(() => regenerate(outOfRange, '1-0'), /Regeneration/);
  assert.throws(() => regenerate(destroyed, '1-0'), /Regeneration/);
  const healed = snapshot.parse(regenerate(state, '1-0'));
  assert.equal(healed.models?.[4].wounds, 4);
  assert.throws(() => regenerate(healed, '1-0'), /Regeneration/);
  const twice = snapshot.parse(regenerate(healed, '1-1'));
  assert.equal(twice.models?.[4].wounds, 6);
  assert.throws(() => regenerate(twice, '1-2'), /Regeneration/);
  assert.equal(regenerate({ ...twice, round: 2 }, '1-2').models?.[4].wounds, 8);
  const monster = { ...target, keywords: [...(target.keywords ?? []), 'Monster'] };
  assert.throws(() => regenerate({ ...healed, models: [...healed.models!.slice(0, 4), monster] }, '1-1'), /Regeneration/);
});

function assimilationFight(enhancement: string) {
  const claw = { name: 'Claws', range: null, attacks: 1, hit: 3, strength: 3, ap: -4, damage: 3, count: 1, keywords: [] };
  const profile = { ...sporeMineProfile, name: 'Tyranid', rules: [], wounds: 5, toughness: 4, save: 7, keywords: ['Tyranids'], weapons: [
    claw, { ...claw, name: 'Spines', range: 18 }, { ...claw, name: 'Tail', keywords: ['Extra Attacks'] },
  ] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Assimilation Swarm'], roster: [
    { name: 'Brood', models: [profile] },
    { name: 'Leader', attachedTo: 0, enhancements: [enhancement], models: [
      { ...profile, name: 'Leader', keywords: ['Tyranids', 'Character'] },
    ] },
    { name: 'Harvester', models: [{ ...profile, keywords: ['Tyranids', 'Harvester'] }] },
  ] }).state;
  const rival = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...profile, keywords: [], wounds: 1 }] },
  ] }).state;
  const [bodyguard, bearer, harvester, enemy] = rival.models!;
  bodyguard.position = { x: 12, y: 12 };
  bearer.position = { x: 12, y: 14 };
  harvester.position = { x: 12, y: 20 };
  enemy.position = { x: 13.5, y: 12 };
  const state: Snapshot = { ...rival, firstPlayer: 1, active: 1, phase: 4 };
  state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  return { state, bodyguard, bearer, harvester, enemy };
}

test('Instinctive Defence grants the attached unit Fights First and discounts Heroic Intervention in range', () => {
  const { state, bodyguard, bearer, harvester, enemy } = assimilationFight('Instinctive Defence');
  assert.equal(fightOrder(state).selectable[0]?.id, '1-0');
  assert.equal(fightOrder(state).selectable[0]?.first, true);
  assert.equal(counterchargeBaseCost(state, bodyguard.id, 'defend'), 0);
  assert.equal(counterchargeBaseCost(state, bodyguard.id, 'fray'), 1);
  const distant = { ...state, models: [bodyguard, bearer, { ...harvester, position: { x: 12, y: 24 } }, enemy] };
  assert.equal(fightOrder(distant).selectable[0]?.first, false);
  assert.equal(counterchargeBaseCost(distant, bodyguard.id, 'defend'), 1);
  const finish: Snapshot = { ...state, active: 2, phase: 3, pending: { type: 'transition', approvals: [], reaction: 1 },
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } }, models: [bodyguard, bearer, harvester, { ...enemy, position: { x: 16, y: 12 } }] };
  const charged = withRecordedMatchRandom([3, 3], () => applyAction(finish, [], 1,
    { type: 'rollCountercharge', id: bodyguard.id, mode: 'fray', targets: ['2-0'] })).state;
  assert.equal(charged.scores?.[1]?.cp, 0);
  assert.equal(charged.charges?.['1-0']?.countercharge, 'fray');
});

test('Parasitic Biomorphology boosts melee Strength and records one lasting attack bonus after an in-range kill', () => {
  const { state, bodyguard, bearer, harvester, enemy } = assimilationFight('Parasitic Biomorphology');
  assert.deepEqual(boardModelProfile(state, bodyguard)?.weapons?.map(weapon => weapon.strength), [4, 3, 4]);
  function attack(current: Snapshot, weapon: number, rolls: number[]) {
    const pending = applyAction(current, [], 1,
      { type: 'proposeShot', mode: 'melee', attacker: bodyguard.id, target: enemy.id, weapon }).state;
    return withRecordedMatchRandom(rolls, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  }
  const killed = snapshot.parse(attack(state, 0, [6, 6, 6, 6, 1, 1]));
  assert.equal(killed.models?.find(model => model.id === enemy.id)?.wounds, 0);
  assert.deepEqual(killed.parasiticBiomorphologyUnits, ['1-0']);
  const far = { ...state, models: [bodyguard, bearer, { ...harvester, position: { x: 12, y: 24 } }, enemy] };
  assert.equal(attack(far, 0, [6, 6, 6, 6, 1, 1]).parasiticBiomorphologyUnits, undefined);
  const later = { ...far, round: 2, parasiticBiomorphologyUnits: killed.parasiticBiomorphologyUnits };
  later.fightMovement = { phase: movementPhaseKey(later), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  assert.deepEqual(attack(later, 0, [1, 1, 1]).lastShot?.dicePools?.[0]?.attackCounts, [2, 1]);
});


test('Synaptic Imperatives apply in Synapse for the round and each choice is single-use', () => {
  const [model] = sporeMineTokens(initial, 2, [{ x: 20, y: 25 }]);
  const norn = { ...model, id: '2-0-0-0', keywords: ['Tyranids', 'Synapse'] };
  const state: Snapshot = { ...initial, round: 1, active: 1, firstPlayer: 1, phase: 0, models: [norn],
    rosterDetachments: { 2: ['Synaptic Nexus'] } };
  state.phaseOpening = movementPhaseKey(state);
  const action = { type: 'selectSynapticImperative', mode: 'Synaptic Augmentation' } as const;
  const selected = snapshot.parse(applyAction(state, [], 2, action).state);
  assert.equal(synapticImperativeActive(selected, norn.id, action.mode), true);
  assert.equal(synapticImperativeActive({ ...selected, models: [{ ...norn, keywords: ['Tyranids'] }] }, norn.id, action.mode), false);
  assert.throws(() => applyAction(selected, [], 2, { ...action, mode: 'Surging Vitality' }));
  const next = { ...selected, round: 2 };
  next.phaseOpening = movementPhaseKey(next);
  assert.equal(synapticImperativeActive(next, norn.id, action.mode), false);
  assert.throws(() => applyAction(next, [], 2, action));
  const changed = applyAction(next, [], 2, { ...action, mode: 'Surging Vitality' }).state;
  assert.equal(synapticImperativeActive(changed, norn.id, 'Surging Vitality'), true);
});

function nexusBattle(enhancement: string, keywords = ['Tyranids', 'Character', 'Synapse', 'Psyker']) {
  const weapon = { name: 'Neural Blast', range: 24, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 3, count: 1, keywords: ['Psychic'] };
  const profile = { ...sporeMineProfile, name: 'Neurotyrant', wounds: 8, save: 4, toughness: 4, keywords,
    weapons: [weapon, { ...weapon, name: 'Spines', ap: -2, keywords: [] }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Synaptic Nexus'], roster: [
    { name: profile.name, models: [profile], enhancements: [enhancement] },
    { name: profile.name, models: [profile] },
  ] }).state;
  const enemyProfile = { ...profile, name: 'Enemy', keywords: [], rules: [], leadership: 7,
    weapons: [{ ...weapon, ap: -5, keywords: [] }] };
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: enemyProfile.name, models: [enemyProfile] }] }).state;
  const [bearer, ally, enemy] = roster.models!;
  bearer.position = { x: 18, y: 25 };
  ally.position = { x: 20, y: 25 };
  enemy.position = { x: 25, y: 25 };
  const state: Snapshot = { ...roster, firstPlayer: 2, active: 2, phase: 2 };
  return { state, bearer, ally, enemy };
}

test('Power of the Hive Mind modifies only the eligible bearer psychic weapons', () => {
  const { state, bearer, ally } = nexusBattle('Power of the Hive Mind');
  const weapons = (model: typeof bearer, current = state) =>
    boardModelProfile(current, model)?.weapons?.map(({ strength, ap }) => [strength, ap]);
  assert.deepEqual(weapons(bearer), [[5, -1], [4, -2]]);
  assert.deepEqual(weapons(ally), [[4, 0], [4, -2]]);
  assert.deepEqual(weapons(bearer, { ...state, rosterDetachments: {} }), [[4, 0], [4, -2]]);
  const ineligible = nexusBattle('Power of the Hive Mind', ['Tyranids', 'Character', 'Synapse']);
  assert.deepEqual(weapons(ineligible.bearer, ineligible.state), [[4, 0], [4, -2]]);
});

test('Synaptic Control reduces damage only when the attack is allocated to the bearer', () => {
  const { state, bearer, ally, enemy } = nexusBattle('Synaptic Control');
  function remainingWounds(target: typeof bearer) {
    const pending = applyAction(state, [], 2, { type: 'proposeShot',
      attacker: enemy.id, target: target.id, weapon: 0 }).state;
    const result = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
    return result.models?.find(model => model.id === target.id)?.wounds;
  }
  assert.equal(remainingWounds(bearer), 6);
  assert.equal(remainingWounds(ally), 5);
});

test('The Dirgeheart of Kharis worsens enemy leadership within 9 inches of the living bearer', () => {
  const { state, bearer, ally, enemy } = nexusBattle('The Dirgeheart of Kharis (Aura)');
  assert.equal(unitLeadershipCharacteristic(state, [enemy]), 8);
  assert.equal(unitLeadershipCharacteristic(state, [{ ...enemy, position: { x: 32, y: 25 } }]), 7);
  assert.equal(unitLeadershipCharacteristic(state, [ally]), sporeMineProfile.leadership);
  assert.equal(unitLeadershipCharacteristic({ ...state, models: [{ ...bearer, wounds: 0 }, ally, enemy] }, [enemy]), 7);
});

test('Psychostatic Disruption denies enemy reserve placement within 12 inches of the living bearer', () => {
  const { state, bearer, ally, enemy } = nexusBattle('Psychostatic Disruption');
  assert.match(reservePlacementDenial(state, enemy, { x: 29, y: 25 }, 0) ?? '', /^Psychostatic Disruption/);
  assert.equal(reservePlacementDenial(state, enemy, { x: 34, y: 25 }, 0), undefined);
  assert.equal(reservePlacementDenial(state, ally, { x: 29, y: 25 }, 0), undefined);
  const dead = { ...state, models: [{ ...bearer, wounds: 0 }, ally, enemy] };
  assert.equal(reservePlacementDenial(dead, enemy, { x: 29, y: 25 }, 0), undefined);
  const reserve = { ...enemy, position: null };
  const reinforcements: Snapshot = { ...state, models: [bearer, ally, reserve], round: 2, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], deepStrike: [], passengers: [] }, 2: { reserves: [0], deepStrike: [0], passengers: [] },
    } } };
  const arrive = (x: number) => applyAction(reinforcements, [], 2, { type: 'arriveUnit', id: reserve.id,
    placements: [{ id: reserve.id, position: { x, y: 25 }, angle: 0 }] }).state;
  assert.throws(() => arrive(29), /Psychostatic Disruption/);
  assert.equal(arrive(34).arrivals?.['2-0']?.method, 'reserve');
});

test('Psychostatic Disruption reacts once per battle to Strategic Reserves and blocks only the current turn', () => {
  const { state, bearer, ally, enemy } = nexusBattle('Psychostatic Disruption');
  const reserve = { ...enemy, position: null };
  const ready: Snapshot = { ...state, models: [bearer, ally, reserve], round: 2, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], deepStrike: [], passengers: [] }, 2: { reserves: [0], deepStrike: [], passengers: [] },
    } } };
  const declaration = { type: 'arriveUnit', id: reserve.id,
    placements: [{ id: reserve.id, position: { x: 3, y: 25 }, angle: 0 }] } as const;
  const arrive = (current: Snapshot) => applyAction(current, [], 2, { ...declaration, placements: [...declaration.placements] }).state;
  const pending = snapshot.parse(arrive(ready));
  assert.deepEqual(pending.psychostaticDisruption?.bearers, [bearer.id]);
  assert.equal(pending.arrivals?.['2-0'], undefined);
  const use = { type: 'resolvePsychostaticDisruption', bearer: bearer.id } as const;
  assert.throws(() => applyAction(pending, [], 2, use), /decision unavailable/);
  assert.throws(() => arrive(pending), /Resolve Psychostatic Disruption/);
  const blocked = withRecordedMatchRandom([4], () => applyAction(pending, [], 1, use)).state;
  assert.equal(blocked.psychostaticDisruptionUses?.[bearer.id], true);
  assert.throws(() => arrive(blocked), /Arrival blocked this turn/);
  assert.equal(arrive({ ...blocked, round: 3 }).arrivals?.['2-0']?.method, 'reserve');
  const failed = withRecordedMatchRandom([3], () => applyAction(pending, [], 1, use)).state;
  assert.equal(failed.psychostaticDisruptionUses?.[bearer.id], true);
  assert.equal(failed.arrivals?.['2-0']?.method, 'reserve');
  const skipped = applyAction(pending, [], 1, { type: 'resolvePsychostaticDisruption' }).state;
  assert.equal(skipped.psychostaticDisruptionUses?.[bearer.id], undefined);
  assert.equal(skipped.arrivals?.['2-0']?.method, 'reserve');
  assert.equal(arrive({ ...ready, psychostaticDisruptionUses: { [bearer.id]: true } }).arrivals?.['2-0']?.method, 'reserve');
});

test('Synaptic Imperatives apply the invulnerable save, movement roll bonuses, and melee hit modifier', () => {
  const { state, bearer, ally, enemy } = nexusBattle('Power of the Hive Mind');
  function use(mode: typeof synapticImperatives[number], current = state) {
    return { ...current, nexusImperatives: { 1: { active: mode, used: [mode], round: current.round } } };
  }
  function shot(current: Snapshot, target: typeof ally) {
    const pending = applyAction(current, [], 2, { type: 'proposeShot',
      attacker: enemy.id, target: target.id, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 6, 5], () => applyAction(pending, [], 1, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  }
  const augmented = use('Synaptic Augmentation');
  assert.equal(shot(augmented, ally)?.saves[0]?.threshold, 5);
  assert.equal(shot(state, ally)?.saves[0]?.threshold, 7);
  const movement = use('Surging Vitality', { ...state, active: 1, phase: 1 });
  const advance = withRecordedMatchRandom([3], () => applyAction(movement, [], 1, { type: 'rollAdvance', id: ally.id })).state;
  assert.equal(advance.advances?.['1-1']?.bonus, 1);
  const charge = withRecordedMatchRandom([3, 3], () => applyAction({ ...movement, phase: 3 }, [], 1,
    { type: 'rollCharge', id: ally.id, target: enemy.id })).state;
  assert.equal(charge.charges?.['1-1']?.bonus, 1);
  const profile = boardModelProfile(state, ally)!;
  const melee = { ...profile.weapons![0], name: 'Talons', range: null, keywords: [] };
  const fight: Snapshot = { ...state, phase: 4, active: 1,
    models: [bearer, ally, { ...enemy, position: { x: 21.5, y: 25 } }],
    spawnedProfiles: { [ally.id]: { ...profile, weapons: [melee] } } };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const pending = applyAction(use('Goaded to Slaughter', fight), [], 1,
    { type: 'proposeShot', mode: 'melee', attacker: ally.id, target: enemy.id, weapon: 0 }).state;
  const attack = withRecordedMatchRandom([2, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(attack.lastShot?.dicePools?.[0]?.hit.threshold, 2);
});

function vanguardBattle(enhancement: string) {
  const weapon = { name: 'Spines', range: 24, attacks: 1, hit: 4, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
  const profile = { ...sporeMineProfile, name: 'Brood', rules: [], wounds: 8, toughness: 4, save: 4, leadership: 7,
    keywords: ['Tyranids', 'Vanguard Invader'], weapons: [weapon] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Vanguard Onslaught'], roster: [
    { name: 'Brood', models: [profile] },
    { name: 'Leader', attachedTo: 0, enhancements: [enhancement], models: [
      { ...profile, name: 'Leader', keywords: [...profile.keywords, 'Character'] },
    ] },
  ] }).state;
  const enemy = { ...profile, name: 'Enemy', keywords: [] };
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Marked', models: [enemy] }, { name: 'Unmarked', models: [enemy] },
  ] }).state;
  const [brood, bearer, marked, other] = roster.models!;
  brood.position = { x: 18, y: 22 };
  bearer.position = { x: 18, y: 24 };
  marked.position = { x: 23, y: 22 };
  other.position = { x: 23, y: 25 };
  return { state: { ...roster, firstPlayer: 1, active: 1, phase: 0 } as Snapshot, brood, bearer, marked, other };
}

test('Chameleonic protects the bodyguard against ranged attacks while its bearer lives', () => {
  const { state, brood, bearer, marked, other } = vanguardBattle('Chameleonic');
  const shooting: Snapshot = { ...state, active: 2, phase: 2 };
  function hitThreshold(current: Snapshot) {
    const pending = applyAction(current, [], 2, { type: 'proposeShot', attacker: marked.id, target: brood.id, weapon: 0 }).state;
    return withRecordedMatchRandom([1], () => applyAction(pending, [], 1, { type: 'approve' })).state.lastShot?.dicePools?.[0]?.hit.threshold;
  }
  assert.equal(hitThreshold(shooting), 5);
  assert.equal(hitThreshold({ ...shooting, models: [brood, { ...bearer, wounds: 0 }, marked, other] }), 4);
});

test('Stalker improves only the selected bearer’s attacks against the marked unit', () => {
  const { state, brood, bearer, marked, other } = vanguardBattle('Stalker');
  state.phaseOpening = movementPhaseKey(state);
  const chosen = applyAction(state, [], 1, { type: 'selectHuntedUnit', id: bearer.id, target: '2-0' }).state;
  assert.equal(chosen.phaseOpening, state.phaseOpening);
  assert.throws(() => applyAction(chosen, [], 1, { type: 'selectHuntedUnit', id: bearer.id, target: '2-1' }));
  function shot(attacker: typeof bearer, target: typeof marked) {
    const pending = applyAction({ ...chosen, phase: 2 }, [], 1,
      { type: 'proposeShot', attacker: attacker.id, target: target.id, weapon: 0 }).state;
    const pool = withRecordedMatchRandom([6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
    return [pool?.hit.threshold, pool?.wound.threshold];
  }
  assert.deepEqual(shot(bearer, marked), [3, 3]);
  assert.deepEqual(shot(bearer, other), [4, 4]);
  assert.deepEqual(shot(brood, marked), [4, 4]);
});

test('Hunting Grounds triggers on an enemy reserve arrival on a 2+ with a deployed living bearer', () => {
  const { state, brood, bearer, marked, other } = vanguardBattle('Hunting Grounds');
  const reserve = { ...marked, position: null };
  const reinforcements: Snapshot = { ...state, round: 2, active: 2, phase: 1, models: [brood, bearer, reserve, other],
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], deepStrike: [], passengers: [] }, 2: { reserves: [0], deepStrike: [], passengers: [] },
    } } };
  function arrive(current: Snapshot, dice: number[]) {
    return withRecordedMatchRandom(dice, () => applyAction(current, [], 2, { type: 'arriveUnit', id: reserve.id,
      placements: [{ id: reserve.id, position: { x: 3, y: 25 }, angle: 0 }] }));
  }
  assert.match(arrive(reinforcements, [1]).label, /Hunting Grounds .* D6: 1/);
  assert.equal(arrive(reinforcements, [1]).state.battleShockResults, undefined);
  const failed = arrive(reinforcements, [2, 1, 1]).state;
  assert.equal(failed.battleShockResults?.at(-1)?.unit, '2-0');
  assert.equal(failed.models?.find(model => model.id === reserve.id)?.battleShocked, true);
  const offboard = { ...reinforcements, models: [brood, { ...bearer, position: null }, reserve, other] };
  assert.doesNotMatch(arrive(offboard, []).label, /Hunting Grounds/);
});
