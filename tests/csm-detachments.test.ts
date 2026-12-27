import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activePostShotEffects, assaultRampMode, automaticWeaponAbilities, boardModelProfile, canChargeAfterAdvance, commandBattleShockTest,
  chaosMarkedEnemy, commandCpEnhancementOptions, cpTurn, datasheetMovementRollBonus, deathHexAttackApplies, deceptorFormationOptions, hasModelRule,
  huronMotivationApplies, initial, leaderAdvanceReroll, loneOperativeDistance, movementPhaseKey, pactboundMark, repairOptions,
  feelNoPainThreshold, fightMoveDistance, freeChargeRerollRule, mayEnterReserveInFirstRound, moraleAbilityOptions, movementCharacteristic, rapidIngressOptions,
  phaseAttackAbilityAvailable, reservePlacementDenial, reserveReturnOptions, shootingPowerOptions, timedEnemyMarkOptions,
  type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withEvaluationSeed, withRecordedMatchRandom } from '../apps/server/match-random.ts';
import { increasedDetectionRange } from '../packages/protocol/sight.ts';

type Unit = NonNullable<NonNullable<Snapshot['armies']>[1]>[number];
const gun = { name: 'Boltgun', count: 1, range: 24, attacks: 2, hit: 3, strength: 5, ap: 0, damage: 1, keywords: [] as string[] };
const sword = { ...gun, name: 'Power sword', range: null };
const legionary: ModelProfile = { name: 'Legionary', count: 1, movement: 6, leadership: 7, oc: 1, toughness: 4, save: 4, wounds: 2,
  keywords: ['HERETIC ASTARTES', 'INFANTRY', 'CHARACTER', 'CHAOS LORD'], rules: ['Dark Pacts'],
  weapons: [gun, sword], footprint: { shape: 'round', diameter: 32 } };

function rosters(detachment: string, units: Unit[]) {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Heretic Astartes', detachments: [detachment], roster: structuredClone(units) }).state;
  const rival = structuredClone({ ...legionary, keywords: ['INFANTRY'] });
  const state = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Rival', models: [rival] }] }).state;
  state.models?.forEach((model, index) => { model.position = { x: model.owner === 1 ? 10 : 16, y: 10 + index * 2 }; });
  return state;
}

function shotPool(state: Snapshot, actor: 1 | 2, source: string, target: string, pact = false, dice = [6, 6, 1, 1], melee = false) {
  const staged: Snapshot = { ...state, firstPlayer: 1, active: actor, phase: melee ? 4 : 2 };
  if (melee) staged.fightMovement = { phase: movementPhaseKey(staged), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const declaration = { type: 'proposeShot', attacker: source, target, weapon: melee ? 1 : 0, mode: melee ? 'melee' : undefined } as const;
  const ready = pact ? withRecordedMatchRandom([5, 5], () => applyAction(staged, [], actor,
    { ...declaration, darkPact: { mode: 'lethal' } })).state : staged;
  const attack = applyAction(ready, [], actor, declaration).state;
  const result = attack.pending ? withRecordedMatchRandom(dice,
    () => applyAction(attack, [], actor === 1 ? 2 : 1, { type: 'approve' })).state : attack;
  return result.lastShot?.dicePools?.[0];
}

function withDeployment(state: Snapshot): Snapshot {
  const zone = (from: number, to: number) => [{ x: from, y: 0 }, { x: to, y: 0 }, { x: to, y: 44 }, { x: from, y: 44 }];
  return { ...state, layout: { id: 'opposing-zones', name: 'Deployment', terrain: [], objectives: [],
    zones: { defender: zone(0, 22), attacker: zone(38, 60) } }, setup: { sideWinner: 1, defender: 1, ready: [1, 2] } };
}

test('Despot’s Claim requires a deployed bearer and tests its entire footprint', () => {
  const state = withDeployment(rosters('Renegade Raiders', [{ name: 'Lord', models: [legionary], enhancements: ['Despot’s Claim'] }]));
  const bearer = state.models![0];
  bearer.position = { x: 26.1, y: 10 };
  assert.equal(commandCpEnhancementOptions(state, 1)[0]?.bonus, 0);
  bearer.position = { x: 27, y: 10 };
  assert.equal(commandCpEnhancementOptions(state, 1)[0]?.bonus, 1);
  bearer.position = null;
  assert.equal(commandCpEnhancementOptions(state, 1).length, 0);
});

test('Dread Reaver rerolls both failed attack stages only near hostile deployment', () => {
  const state = withDeployment(rosters('Renegade Raiders', [{ name: 'Lord', models: [{ ...legionary,
    weapons: [gun, { ...sword, attacks: 1 }] }], enhancements: ['Dread Reaver'] }]));
  const [bearer, rival] = state.models!;
  bearer.position = { x: 27, y: 10 };
  rival.position = { x: 28, y: 10 };
  const contest = shotPool(state, 1, bearer.id, rival.id, false, [1, 5, 1, 5, 6], true);
  assert.equal(contest?.hitRerolls[0]?.source, 'Dread Reaver');
  assert.equal(contest?.woundRerolls[0]?.source, 'Dread Reaver');
  bearer.position = { x: 26.1, y: 10 };
  rival.position = { x: 27.1, y: 10 };
  assert.equal(shotPool(state, 1, bearer.id, rival.id, false, [1, 5, 1, 5, 6], true)?.hitRerolls.length, 0);
});

test('Veterans’ Warmaster’s Gift and Eager for Vengeance apply against the chosen Focus', () => {
  const state = rosters('Veterans of the Long War', [{ name: 'Lord', models: [legionary], enhancements: ['Warmaster’s Gift'] },
    { name: 'Veterans', models: [legionary], enhancements: ['Eager for Vengeance'] }]);
  const [warmaster, eager, target] = state.models!;
  const command: Snapshot = { ...state, firstPlayer: 1, phaseOpening: '1:1:0' };
  const focused = applyAction(command, [], 1, { type: 'chooseChaosMarkedEnemy', unit: '2-0' }).state;
  assert.equal(shotPool({ ...state, phaseOpening: undefined }, 1, warmaster.id, target.id)?.wound.critical, 6);
  assert.equal(shotPool({ ...focused, phaseOpening: undefined }, 1, warmaster.id, target.id)?.wound.critical, 5);
  target.position = { x: 17, y: 12 };
  const retreated: Snapshot = { ...focused, phaseOpening: undefined, fallBacks: { '1-1': { turn: cpTurn(focused), mode: 'ordered', moved: true } } };
  assert.equal(shotPool(retreated, 1, eager.id, target.id)?.hit.threshold, 2);
  const charge = withRecordedMatchRandom([4, 4], () => applyAction({ ...retreated, phase: 3 }, [], 1,
    { type: 'rollCharge', id: eager.id, targets: ['2-0'] })).state;
  assert.equal(charge.charges?.['1-1']?.bonus, 1);
});

for (const [detachment, rule, minimum] of [['Soulforged Warpack', 'Soul Harvester', 5], ['Veterans of the Long War', 'Eye of Abaddon', 4]] as const) {
  test(rule + ' grants CP on the correct roll after an eligible enemy unit is destroyed', () => {
    const state = rosters(detachment, [{ name: 'Lord', models: [{ ...legionary, weapons: [{ ...gun, attacks: 1 }] }], enhancements: [rule] }]);
    const [source, target] = state.models!;
    target.wounds = 1;
    const shooting: Snapshot = { ...state, firstPlayer: 1, phase: 2, chaosMarkedTargets: { 1: { expires: 4, unit: '2-0' } } };
    const staged = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    const finish = (payoff: number) => withRecordedMatchRandom([5, 5, 1, payoff], () => applyAction(staged, [], 2, { type: 'approve' })).state;
    const before = shooting.scores?.[1]?.cp ?? 0;
    assert.equal(finish(minimum - 1).scores?.[1]?.cp ?? 0, before);
    assert.equal(finish(minimum).scores?.[1]?.cp, before + 1);
  });
}

test('Weaponised Hatred lets the bearer retarget Vendetta after the current enemy is destroyed', () => {
  const state = rosters('Renegade Warband', [{ name: 'Lord', models: [{ ...legionary, weapons: [{ ...gun, attacks: 1 }] }],
    enhancements: ['Weaponised Hatred'] }]);
  const [source, target] = state.models!;
  target.wounds = 1;
  state.armies![2]!.push({ name: 'Next enemy', models: [{ ...legionary, keywords: ['INFANTRY'] }] });
  state.models!.push({ ...target, id: '2-1-0-0', unit: 'Next enemy', wounds: 2, position: { x: 15, y: 8 } });
  const shooting: Snapshot = { ...state, firstPlayer: 1, phase: 2, chaosMarkedTargets: { 1: { expires: 4, unit: '2-0' } } };
  const pending = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const destroyed = withRecordedMatchRandom([5, 5, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.deepEqual(destroyed.postShotChoice?.find(choice => choice.rule === 'Weaponised Hatred')?.targets, ['2-1']);
  const marked = applyAction(destroyed, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-1' }).state;
  assert.equal(chaosMarkedEnemy(marked, 1), '2-1');
  assert.equal(marked.attackAbilityUses?.['1:Weaponised Hatred'], 'round:1');
});

const apostle = { ...legionary, name: 'Dark Apostle', sourceUnit: 'Dark Apostle', keywords: [...legionary.keywords, 'DARK APOSTLE'] };
const cultist = { ...legionary, name: 'Cultist', keywords: ['HERETIC ASTARTES', 'DAMNED', 'INFANTRY'] };

test('Incendiary Goad uses strength rules for a wounded single-model bearer', () => {
  const state = rosters('Chaos Cult', [{ name: 'Cultist champion', models: [{ ...cultist, wounds: 4, keywords: [...cultist.keywords, 'CHARACTER'] }],
    enhancements: ['Incendiary Goad'] }]);
  const bearer = state.models![0];
  const profile = () => boardModelProfile(state, bearer)!.weapons![1];
  assert.deepEqual([profile().strength, profile().attacks], [5, 2]);
  bearer.wounds = 2;
  assert.deepEqual([profile().strength, profile().attacks], [6, 2]);
  bearer.wounds = 1;
  assert.deepEqual([profile().strength, profile().attacks], [6, 3]);
});

test('Cultist’s Brand grants both rerolls only if all other living models are eligible', () => {
  const state = rosters('Chaos Cult', [{ name: 'Apostle and Cultists', models: [apostle, cultist], enhancements: ['Cultist’s Brand'] }]);
  const [bearer, disciple] = state.models!;
  assert.equal(leaderAdvanceReroll(state, bearer.id), 'Cultist’s Brand');
  assert.equal(freeChargeRerollRule(state, 1, bearer.id), 'Cultist’s Brand');
  disciple.keywords = ['HERETIC ASTARTES', 'INFANTRY'];
  assert.equal(leaderAdvanceReroll(state, bearer.id), undefined);
  assert.equal(freeChargeRerollRule(state, 1, bearer.id), undefined);
});

test('Warped Foresight gives the attached leader Scouts when its bodyguard has the rule', () => {
  const build = (bearerRules: string[], bodyguardRules: string[]) => rosters('Chaos Cult', [{ name: 'Apostle and Cultists',
    models: [{ ...apostle, rules: bearerRules }, { ...cultist, rules: bodyguardRules }], enhancements: ['Warped Foresight'] }]);
  const scouting = build([], ['Scouts 6']);
  assert.ok(hasModelRule(boardModelProfile(scouting, scouting.models![0])!, 'Scouts 6'));
  const noScouts = build(['Scouts 6'], []);
  assert.equal(hasModelRule(boardModelProfile(noScouts, noScouts.models![1])!, 'Scouts 6'), false);
});

test('Amulet of Tainted Vigour queues the D3 allowance for slain non-Character Damned models only', () => {
  const state = rosters('Chaos Cult', [{ name: 'Apostle and Cultists', models: [apostle, cultist, { ...cultist, keywords: [...cultist.keywords, 'CHARACTER'] }],
    enhancements: ['Amulet of Tainted Vigour'] }]);
  const [bearer, bodyguard, character] = state.models!;
  for (const model of [bodyguard, character]) { model.wounds = 0; model.position = null; }
  const command: Snapshot = { ...state, firstPlayer: 1 };
  const restored = withRecordedMatchRandom([5], () => applyAction(command, [], 1,
    { type: 'restoreDestroyedModels', id: bearer.id, rule: 'Amulet of Tainted Vigour', target: '1-0' })).state;
  assert.equal(restored.reanimation?.queue[0]?.remaining, 3);
  assert.deepEqual(restored.reanimation?.queue[0]?.eligibleModels, [bodyguard.id]);
});

test('Fratricidal Trophies reports the unit’s Hit rerolls after Default to Doctrine', () => {
  const state = rosters('Renegade Warband', [{ name: 'Terminators', models: [{ ...legionary,
    keywords: [...legionary.keywords, 'TERMINATOR'] }], enhancements: ['Fratricidal Trophies'] }]);
  const [bearer, target] = state.models!;
  const moving: Snapshot = { ...state, firstPlayer: 1, phase: 1 };
  const tested = withRecordedMatchRandom([5, 5], () => applyAction(moving, [], 1, { type: 'useTwistedDoctrine', id: bearer.id })).state;
  const chosen = applyAction(tested, [], 1, { type: 'useTwistedDoctrine', id: bearer.id, mode: 'advance' }).state;
  assert.equal(shotPool(chosen, 1, bearer.id, target.id, false, [1, 5, 5, 1])?.hitRerolls[0]?.source, 'Fratricidal Trophies');
  assert.equal(shotPool(moving, 1, bearer.id, target.id, false, [1, 5, 5, 1])?.hitRerolls.length, 0);
});

test('Tempting Addendum adds a mortal wound for the failed Vehicle Pact but grants Hit rerolls', () => {
  const state = rosters('Soulforged Warpack', [{ name: 'Lord', models: [legionary], enhancements: ['Tempting Addendum'] },
    { name: 'Defiler', models: [{ ...legionary, wounds: 12, keywords: ['HERETIC ASTARTES', 'VEHICLE', 'DAEMON'] }] }]);
  const [lord, machine, target] = state.models!;
  const shooting: Snapshot = { ...state, firstPlayer: 1, phase: 2 };
  const shot = { type: 'proposeShot', attacker: machine.id, target: target.id, weapon: 0 } as const;
  const pact = { ...shot, darkPact: { mode: 'lethal', contract: true } } as const;
  const invoked = withRecordedMatchRandom([1, 1, 1], () => applyAction(shooting, [], 1, pact)).state;
  assert.equal(invoked.models?.find(model => model.id === machine.id)?.wounds, 10);
  const hit = shotPool(invoked, 1, machine.id, target.id, false, [1, 5, 5, 1]);
  assert.equal(hit?.hitRerolls[0]?.source, 'Tempting Addendum');
  lord.position = { x: 10, y: 3 };
  const distant = withRecordedMatchRandom([1, 1, 1], () => applyAction(shooting, [], 1, pact)).state;
  assert.equal(distant.models?.find(model => model.id === machine.id)?.wounds, 11);
});

test('Terrorglut Parasite tests enemies engaged with the bearer at start of Fight', () => {
  const state = rosters('Nightmare Hunt', [{ name: 'Lord', models: [legionary], enhancements: ['Terrorglut Parasite'] }]);
  const [source, target] = state.models!;
  target.position = { x: 11, y: 10 };
  const opening: Snapshot = { ...state, firstPlayer: 1, phase: 4, phaseOpening: '1:1:4' };
  const offer = moraleAbilityOptions(opening, 1, source.id).find(option => option.rule === 'Terrorglut Parasite');
  const targets = offer?.targets.find(choice => choice.units.includes('2-0'));
  assert.ok(targets);
  const resolved = withRecordedMatchRandom([4, 3], () => applyAction(opening, [], 1,
    { type: 'useMoraleAbility', id: source.id, rule: 'Terrorglut Parasite', target: targets.key })).state;
  assert.equal(resolved.models?.find(model => model.id === target.id)?.battleShocked, true);
  assert.equal(moraleAbilityOptions({ ...opening, phaseOpening: undefined }, 1, source.id).some(option => option.rule === 'Terrorglut Parasite'), false);
});

test('Sorrowscent Vulture grants Scouts to a Warp Talons unit with the Jump Pack Lord attached', () => {
  const state = rosters('Nightmare Hunt', [{ name: 'Warp Talons', models: [{ ...legionary, name: 'Warp Talon',
    keywords: ['HERETIC ASTARTES', 'INFANTRY', 'FLY', 'WARP TALONS'] }] }, { name: 'Chaos Lord with Jump Pack',
    attachedTo: 0, models: [{ ...legionary, keywords: [...legionary.keywords, 'JUMP PACK'] }], enhancements: ['Sorrowscent Vulture'] }]);
  const members = state.models!.filter(model => model.owner === 1);
  assert.equal(state.armies?.[1]?.length, 1);
  assert.equal(members.length, 2);
  assert.ok(members.every(model => hasModelRule(boardModelProfile(state, model)!, 'Scouts 6')));
});

test('Dread Reputation tests an enemy outside six inches when the bearer Deep Strikes', () => {
  const state = withDeployment(rosters('Huron’s Marauders', [{ name: 'Lord', models: [{ ...legionary, rules: ['Deep Strike'] }],
    enhancements: ['Dread Reputation'] }]));
  const [source, enemy] = state.models!;
  source.position = null;
  enemy.position = { x: 16, y: 10 };
  const moving: Snapshot = { ...state, firstPlayer: 1, phase: 1, round: 2,
    setup: { ...state.setup!, formations: { 1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } } };
  const arrived = withRecordedMatchRandom([1, 1], () => applyAction(moving, [], 1,
    { type: 'arriveUnit', id: source.id, placements: [{ id: source.id, position: { x: 27, y: 10 } }] }));
  assert.match(arrived.label, /Dread Reputation/);
  assert.equal(arrived.state.models?.find(model => model.id === enemy.id)?.battleShocked, true);
});

test('Bastion Plate can cancel damage from a failed save once in the round', () => {
  const state = rosters('Fellhammer Siege-host', [{ name: 'Lord', models: [legionary], enhancements: ['Bastion Plate'] }]);
  state.armies![2]![0].models[0].weapons![0] = { ...gun, attacks: 1 };
  const [defender, attacker] = state.models!;
  const shooting: Snapshot = { ...state, firstPlayer: 1, active: 2, phase: 2 };
  const fire = (from: Snapshot, seed = 1119) => {
    const pending = applyAction(from, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
    return withEvaluationSeed(seed, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  };
  const offer = fire(shooting);
  assert.equal(offer.attackRollWindow?.rule, 'Bastion Plate', JSON.stringify({ shot: offer.lastShot?.dicePools, pending: offer.pending }));
  assert.equal(offer.attackRollWindow?.stage, 'allocation');
  assert.equal(offer.attackRollWindow?.diceStage?.rolls[0], 1);
  assert.equal(fire(shooting, 1129).attackRollWindow?.rule, undefined);
  const stopped = applyAction(offer, [], 1, { type: 'resolveAttackRoll', choice: 'change' }).state;
  assert.equal(stopped.models?.find(model => model.id === defender.id)?.wounds, 2);
  const repeated = fire({ ...shooting, attackAbilityUses: stopped.attackAbilityUses });
  assert.equal(repeated.attackRollWindow?.rule, undefined);
  assert.equal(repeated.models?.find(model => model.id === defender.id)?.wounds, 1);
});

test('Mark of Legend rerolls a die for no CP and records its use once per turn', () => {
  const state = rosters('Veterans of the Long War', [{ name: 'Lord', models: [{ ...legionary, weapons: [{ ...gun, attacks: 1 }] }],
    enhancements: ['Mark of Legend'] }]);
  const [source, target] = state.models!;
  const shooting: Snapshot = { ...state, firstPlayer: 1, phase: 2 };
  const pending = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const offered = withEvaluationSeed(1989, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(offered.attackRollWindow?.stage, 'hit');
  const used = withEvaluationSeed(1119, () => applyAction(offered, [], 1,
    { type: 'resolveAttackRoll', choice: { commandReroll: 'Mark of Legend', rerollIndex: 0 } })).state;
  assert.equal(used.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Mark of Legend');
  assert.equal(used.attackAbilityUses?.[source.id + ':Mark of Legend'], String(cpTurn(shooting)));
  assert.equal(used.scores?.[1]?.cp ?? 0, shooting.scores?.[1]?.cp ?? 0);
});

test('Iron Fortitude only modifies stronger ranged attacks against non-Damned units', () => {
  for (const keywords of [legionary.keywords, [...legionary.keywords, 'DAMNED']]) {
    const state = rosters('Fellhammer Siege-host', [{ name: 'Defender', models: [{ ...legionary, keywords }] }]);
    const [defender, attacker] = state.models!;
    state.armies![2]![0].models[0].weapons![0] = { ...gun, strength: 8 };
    assert.equal(shotPool(state, 2, attacker.id, defender.id)?.wound.threshold, keywords.includes('DAMNED') ? 2 : 3);
    state.armies![2]![0].models[0].weapons![0] = { ...gun, strength: 4 };
    assert.equal(shotPool(state, 2, attacker.id, defender.id)?.wound.threshold, 4);
  }
});

test('Ironbound Enmity improves the actual Wound threshold in objective range', () => {
  const state = rosters('Fellhammer Siege-host', [{ name: 'Lord', models: [legionary], enhancements: ['Ironbound Enmity'] }]);
  const [attacker, defender] = state.models!;
  state.armies![1]![0].models[0].weapons![0] = { ...gun, strength: 4 };
  const atObjective: Snapshot = { ...state, layout: { id: 'test', name: 'Test', terrain: [], objectives: [{ marker: attacker.position!, name: 'Point' }] } };
  assert.equal(shotPool(state, 1, attacker.id, defender.id)?.wound.threshold, 4);
  assert.equal(shotPool(atObjective, 1, attacker.id, defender.id)?.wound.threshold, 3);
});

test('Empyric Wellspring raises ranged Strength only after the eligible Psyker unit makes a Pact', () => {
  const state = rosters('Cabal of Chaos', [{ name: 'Sorcerer', models: [{ ...legionary, keywords: [...legionary.keywords, 'PSYKER'],
    weapons: [{ ...gun, strength: 4 }, sword] }] }]);
  const [attacker, defender] = state.models!;
  assert.equal(shotPool(state, 1, attacker.id, defender.id)?.wound.threshold, 4);
  assert.equal(shotPool(state, 1, attacker.id, defender.id, true, [5, 5, 3, 3])?.wound.threshold, 3);
});

test('Empyric Wellspring improves a non-Khorne Daemon Prince’s melee Strength and AP', () => {
  for (const mark of [[], ['KHORNE']]) {
    const state = rosters('Cabal of Chaos', [{ name: 'Daemon Prince', models: [{ ...legionary, keywords: ['HERETIC ASTARTES', 'DAEMON', ...mark],
      weapons: [gun, { ...sword, strength: 6 }] }] }]);
    const [attacker, defender] = state.models!;
    defender.position = { x: 11, y: 10 };
    const dice = [5, 5, 5, 5, 6, 6];
    const normal = shotPool(state, 1, attacker.id, defender.id, false, dice, true);
    const pledged = shotPool(state, 1, attacker.id, defender.id, true, dice, true);
    assert.equal(normal?.wound.threshold, 3);
    assert.equal(normal?.saves[0]?.threshold, 4);
    assert.equal(pledged?.wound.threshold, mark.length ? 3 : 2);
    assert.equal(pledged?.saves[0]?.threshold, mark.length ? 4 : 5);
  }
});

test('Prey on the Weak grants an offensive reroll and defensive penalty only against a weak opponent', () => {
  const state = rosters('Murdertalon Raiders', [{ name: 'Raptors', models: [{ ...legionary, keywords: [...legionary.keywords, 'FLY'] }] }]);
  const [raptor, rival] = state.models!;
  assert.equal(shotPool(state, 2, rival.id, raptor.id)?.hit.threshold, 3);
  assert.equal(shotPool(state, 1, raptor.id, rival.id, false, [1, 5, 5, 5])?.hitRerolls.length, 0);
  rival.wounds = 1;
  assert.equal(shotPool(state, 2, rival.id, raptor.id)?.hit.threshold, 4);
  assert.ok(shotPool(state, 1, raptor.id, rival.id, false, [1, 5, 5, 5])?.hitRerolls.length);
  rival.wounds = rival.maxWounds;
  rival.battleShocked = true;
  assert.equal(shotPool(state, 2, rival.id, raptor.id)?.hit.threshold, 4);
});

test('Rain of Ruin grants Heavy to the eligible datasheets’ ranged weapons only', () => {
  for (const unit of ['Havocs', 'Obliterators', 'Legionaries']) {
    const state = rosters('Devotees of Destruction', [{ name: unit, models: [legionary] }]);
    const profile = boardModelProfile(state, state.models![0])!;
    assert.equal(profile.weapons![0].keywords.includes('Heavy'), unit !== 'Legionaries');
    assert.equal(profile.weapons![1].keywords.includes('Heavy'), false);
  }
});

test('Creations of Bile uses Living Carapace in token initialization and grants Surgical Precision only in melee', () => {
  const state = rosters('Creations of Bile', [{ name: 'Lord', models: [legionary], enhancements: ['Living Carapace'] },
    { name: 'Lord', models: [legionary], enhancements: ['Surgical Precision'] }]);
  const [tough, precise] = state.models!;
  assert.equal(tough.maxWounds, 3);
  assert.equal(tough.wounds, 3);
  assert.ok(hasModelRule(boardModelProfile(state, tough)!, 'Feel No Pain 5+'));
  const weapon = boardModelProfile(state, precise)!.weapons!;
  assert.equal(automaticWeaponAbilities(weapon[0])?.precision, undefined);
  assert.equal(automaticWeaponAbilities(weapon[1])?.precision, true);
});

test('Prime Test Subject adds melee damage and reports the bearer’s Hit reroll', () => {
  const state = rosters('Creations of Bile', [{ name: 'Lord', models: [{ ...legionary, weapons: [gun, { ...sword, attacks: 1 }] }],
    enhancements: ['Prime Test Subject'] }]);
  const [source, target] = state.models!;
  target.position = { x: 11, y: 10 };
  const weapons = boardModelProfile(state, source)!.weapons!;
  assert.equal(weapons[0].damage, 1);
  assert.equal(weapons[1].damage, 2);
  assert.equal(shotPool(state, 1, source.id, target.id, false, [1, 5, 5, 6], true)?.hitRerolls[0]?.source, 'Prime Test Subject');
});

for (const [detachment, rule, melee] of [['Fellhammer Siege-host', 'Warp Tracer', false], ['Dread Talons', 'Willbreaker', true]] as const) {
  test(rule + ' offers only a unit hit by the bearer and resolves its phase effect', () => {
    const state = rosters(detachment, [{ name: 'Lord', models: [{ ...legionary, weapons: [{ ...(melee ? sword : gun), attacks: 1 }] }],
      enhancements: [rule] }]);
    const [source, target] = state.models!;
    state.firstPlayer = 1;
    state.phase = melee ? 4 : 2;
    if (melee) {
      target.position = { x: 11, y: 10 };
      state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    }
    const pending = applyAction(state, [], 1, { type: 'proposeShot', mode: melee ? 'melee' : undefined,
      attacker: source.id, target: target.id, weapon: 0 }).state;
    const miss = withRecordedMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
    assert.equal(miss.postShotChoice?.length ?? 0, 0);
    const hit = withRecordedMatchRandom([5, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
    assert.equal(hit.postShotChoice?.[0]?.rule, rule);
    assert.deepEqual(hit.postShotChoice?.[0]?.targets, ['2-0']);
    const marked = withRecordedMatchRandom([1, 1], () => applyAction(hit, [], 1,
      { type: 'resolvePostShotImpact', id: source.id, target: '2-0' })).state;
    if (melee) assert.equal(marked.models?.find(model => model.id === target.id)?.battleShocked, true);
    else {
      assert.equal(activePostShotEffects(marked, target.id)[0]?.rule, rule);
      assert.equal(activePostShotEffects({ ...marked, phase: 3 }, target.id).length, 0);
    }
  });
}

test('Voice of the Tyrant grants both modes and Eager for Bloodshed adds Infiltrators', () => {
  const state = rosters('Huron’s Marauders', [{ name: 'Leader', models: [legionary], enhancements: ['Voice of the Tyrant'] },
    { name: 'Scout', models: [legionary], enhancements: ['Eager for Bloodshed'] }]);
  const [leader, scout] = state.models!;
  assert.equal(huronMotivationApplies(state, leader, 'Huron’s Elite'), true);
  assert.equal(huronMotivationApplies(state, leader, 'Mobile Marauders'), true);
  assert.equal(huronMotivationApplies(state, scout, 'Mobile Marauders'), false);
  assert.ok(hasModelRule(boardModelProfile(state, scout)!, 'Infiltrators'));
});

test('Raid Leader allows charge eligibility when disembarking following a Normal move', () => {
  const state = rosters('Huron’s Marauders', [{ name: 'Leader', models: [legionary], enhancements: ['Raid Leader'] },
    { name: 'Rhino', models: [{ ...legionary, keywords: ['HERETIC ASTARTES', 'TRANSPORT', 'VEHICLE'] }] }]);
  const [, transport] = state.models!;
  const movement: Snapshot = { ...state, firstPlayer: 1, phase: 1 };
  assert.equal(assaultRampMode(movement, transport, '1-0'), undefined);
  assert.equal(assaultRampMode({ ...movement, lastMovement: { phase: '1:1:1', units: ['1-1'] } }, transport, '1-0'), 'assault');
});

test('Invigorated Mechatendrils add four inches to the Warpsmith’s actual movement budget', () => {
  const state = rosters('Soulforged Warpack', [{ name: 'Warpsmith', models: [{ ...legionary, keywords: [...legionary.keywords, 'WARPSMITH'] }],
    enhancements: ['Invigorated Mechatendrils'] }]);
  const warpsmith = state.models![0];
  assert.equal(boardModelProfile(state, warpsmith)?.movement, 10);
  assert.equal(movementCharacteristic({ ...state, firstPlayer: 1, phase: 1 }, warpsmith, true), 10);
});

test('Tzagulla improves the bearer’s weapon characteristics and adds temporary damage after ingress', () => {
  const state = rosters('Warpstrike Champions', [{ name: 'Chaos Lord', models: [{ ...legionary, rules: ['Dark Pacts', 'Deep Strike'] }],
    enhancements: ['Tzagulla'] }]);
  const source = state.models![0];
  const weapon = (snapshot: Snapshot) => boardModelProfile(snapshot, source)!.weapons![0];
  assert.deepEqual([weapon(state).attacks, weapon(state).strength, weapon(state).ap, weapon(state).damage], [3, 6, -1, 1]);
  const arrived: Snapshot = { ...state, firstPlayer: 1, arrivals: { '1-0': { method: 'reserve', round: 1, active: 1 } } };
  assert.equal(weapon(arrived).damage, 2);
  assert.equal(weapon({ ...arrived, active: 2 }).damage, 1);
});

test('Akshur’s Binding Runes only allows first-round arrival via Deep Strike', () => {
  const state = rosters('Warpstrike Champions', [{ name: 'Lord', models: [{ ...legionary, rules: ['Deep Strike'] }],
    enhancements: ['Akshur’s Binding Runes'] }]);
  const deployment: Snapshot = { ...state, firstPlayer: 1, phase: 1, setup: { sideWinner: 1, ready: [1, 2],
    formations: { 1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } } };
  assert.equal(!!mayEnterReserveInFirstRound(deployment, '1-0'), false);
  deployment.setup!.formations![1].deepStrike = [0];
  assert.equal(mayEnterReserveInFirstRound(deployment, '1-0'), true);
  assert.equal(!!mayEnterReserveInFirstRound(deployment, '1-0', true), false);
});

test('Infernal Fulgurite permits one free Rapid Ingress independently of the ordinary phase use', () => {
  const state = withDeployment(rosters('Warpstrike Champions', [{ name: 'Lord', models: [{ ...legionary, rules: ['Deep Strike'] }],
    enhancements: ['Infernal Fulgurite'] }]));
  const [source] = state.models!;
  source.position = null;
  const reaction: Snapshot = { ...state, firstPlayer: 1, active: 2, round: 2, phase: 1, rapidIngressUses: { '1:Rapid Ingress': '2:2:1' },
    setup: { ...state.setup!, formations: { 1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    pending: { type: 'transition', approvals: [2], reaction: 1 } };
  const payment = rapidIngressOptions(reaction, 1, source.id).find(option => option.discount === 'infernalFulgurite:1-0');
  assert.equal(payment?.cost, 0);
  const arrived = applyAction(reaction, [], 1, { type: 'arriveUnit', id: source.id, placements: [{ id: source.id, position: { x: 40, y: 30 } }],
    rapidIngress: { rule: 'normal', discount: payment!.discount } }).state;
  assert.equal(arrived.stratagemDiscountUses?.['1-0:Infernal Fulgurite'], 1);
  assert.equal(arrived.scores?.[1]?.cp ?? 0, reaction.scores?.[1]?.cp ?? 0);
  assert.equal(rapidIngressOptions({ ...reaction, round: 3, stratagemDiscountUses: arrived.stratagemDiscountUses }, 1, source.id)
    .some(option => option.discount === payment!.discount), false);
});

test('Eye of the Warp applies a free Charge reroll only in the arrival turn', () => {
  const state = rosters('Warpstrike Champions', [{ name: 'Lord', models: [{ ...legionary, rules: ['Deep Strike'] }],
    enhancements: ['Eye of the Warp'] }]);
  const first: Snapshot = { ...state, firstPlayer: 1, phase: 3 };
  assert.equal(freeChargeRerollRule(first, 1, '1-0-0-0'), undefined);
  const arrived: Snapshot = { ...first, arrivals: { '1-0': { method: 'reserve', round: 1, active: 1 } } };
  assert.equal(freeChargeRerollRule(arrived, 1, '1-0-0-0'), 'Eye of the Warp');
  assert.equal(freeChargeRerollRule({ ...arrived, active: 2 }, 1, '1-0-0-0'), undefined);
});

for (const [detachment, rule] of [['Dread Talons', 'Warp-Fuelled Thrusters'], ['Nightmare Hunt', 'Warp-fuelled Thrusters']] as const) {
  test(detachment + ' Thrusters return the Jump Pack Lord to Strategic Reserves at opponent turn end', () => {
    const state = withDeployment(rosters(detachment, [{ name: 'Chaos Lord with Jump Pack', models: [{ ...legionary,
      keywords: [...legionary.keywords, 'JUMP PACK'] }], enhancements: [rule] }]));
    const [source, foe] = state.models!;
    const ending: Snapshot = { ...state, firstPlayer: 2, active: 2, phase: 4,
      setup: { ...state.setup!, formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } },
      pending: { type: 'transition', approvals: [2], reaction: null, endTurn: true } };
    assert.ok(reserveReturnOptions(ending, 1, source.id).some(option => option.rule === rule));
    const returned = applyAction(ending, [], 1, { type: 'returnToReserves', id: source.id, mode: 'reserve', source: { kind: 'datasheet', rule } }).state;
    assert.equal(returned.models?.find(model => model.id === source.id)?.position, null);
    assert.deepEqual(returned.setup?.formations?.[1]?.reserves, [0]);
    foe.position = { x: 11, y: 10 };
    assert.equal(reserveReturnOptions(ending, 1, source.id).some(option => option.rule === rule), false);
  });
}

test('Helm of All-Seeing prohibits reserve placement touching the twelve-inch exclusion area', () => {
  const state = rosters('Creations of Bile', [{ name: 'Lord', models: [legionary], enhancements: ['Helm of All-Seeing'] }]);
  const [bearer, arrival] = state.models!;
  assert.match(reservePlacementDenial(state, arrival, { x: 22.5, y: 10 }, 0) ?? '', /Helm of All-Seeing/);
  assert.equal(reservePlacementDenial(state, arrival, { x: 24, y: 10 }, 0), undefined);
  bearer.position = null;
  assert.equal(reservePlacementDenial(state, arrival, { x: 22.5, y: 10 }, 0), undefined);
});

test('Greyveil Hex preserves Stealth and prevents long-range attacks while the unit controls an objective', () => {
  const state = rosters('Nightmare Hunt', [{ name: 'Lord', models: [legionary], enhancements: ['Greyveil Hex'] }]);
  const [source, enemy] = state.models!;
  enemy.position = { x: 30, y: 10 };
  const title = 'Controlled point';
  const controlled: Snapshot = { ...state, layout: { id: 'control', name: title, terrain: [], objectives: [{ marker: source.position!, name: title }] } };
  assert.ok(hasModelRule(boardModelProfile(controlled, source)!, 'Stealth'));
  assert.throws(() => shotPool(controlled, 2, enemy.id, source.id), /Greyveil Hex/);
  assert.equal(shotPool(state, 2, enemy.id, source.id)?.hit.threshold, 4);
  enemy.position = { x: 26, y: 10 };
  assert.equal(shotPool(controlled, 2, enemy.id, source.id)?.hit.threshold, 4);
});

test('Terror Made Manifest forces morale and changes Hit and Wound for the specified states', () => {
  const state = rosters('Nightmare Hunt', [{ name: 'Lord', models: [legionary] }]);
  const [source, enemy] = state.models!;
  enemy.maxWounds = 5;
  enemy.wounds = 4;
  const command: Snapshot = { ...state, firstPlayer: 1, active: 2 };
  assert.deepEqual(commandBattleShockTest(command, 2, enemy.id)?.auras, [{ name: 'Terror Made Manifest', range: 12, penalty: 1 }]);
  assert.equal(shotPool(state, 1, source.id, enemy.id)?.hit.threshold, 3);
  enemy.wounds = 2;
  assert.equal(shotPool(state, 1, source.id, enemy.id)?.hit.threshold, 2);
  enemy.battleShocked = true;
  assert.equal(shotPool(state, 1, source.id, enemy.id)?.wound.threshold, 2);
  assert.equal(shotPool(state, 2, enemy.id, source.id)?.hit.threshold, 4);
});

test('Forge’s Blessing targets a nearby Vehicle and expires in the next friendly Command', () => {
  const state = rosters('Soulforged Warpack', [{ name: 'Lord', models: [legionary], enhancements: ['Forge’s Blessing'] },
    { name: 'Defiler', models: [{ ...legionary, keywords: ['HERETIC ASTARTES', 'VEHICLE'] }] }]);
  const [lord, vehicle] = state.models!;
  const command: Snapshot = { ...state, firstPlayer: 1 };
  const action = { type: 'useForgeBlessing', id: lord.id, target: '1-1' } as const;
  const granted = applyAction(command, [], 1, action).state;
  assert.equal(feelNoPainThreshold(granted, vehicle), 6);
  assert.equal(feelNoPainThreshold({ ...granted, active: 2 }, vehicle), 6);
  assert.equal(feelNoPainThreshold({ ...granted, round: 2 }, vehicle), undefined);
  assert.throws(() => applyAction(granted, [], 1, action));
});

test('Eye of Tzeentch grants one extra CP on a successful Pact result of eight or more', () => {
  const state = rosters('Pactbound Zealots', [{ name: 'Lord', models: [legionary], enhancements: ['Eye of Tzeentch'] }]);
  const [lord, rival] = state.models!;
  const shooting: Snapshot = { ...state, firstPlayer: 1, phase: 2 };
  const declaration = { type: 'proposeShot', attacker: lord.id, target: rival.id, weapon: 0, darkPact: { mode: 'lethal' } } as const;
  const resolve = (roll: number[]) => withRecordedMatchRandom(roll, () => applyAction(shooting, [], 1, declaration)).state;
  const before = shooting.scores?.[1]?.cp ?? 0;
  assert.equal(resolve([3, 4]).scores?.[1]?.cp ?? 0, before);
  assert.equal(resolve([4, 4]).scores?.[1]?.cp, before + 1);
});

test('Intoxicating Elixir provides Feel No Pain and offers morale after a hit from a successful Pact', () => {
  const state = rosters('Pactbound Zealots', [{ name: 'Lord', models: [{ ...legionary, weapons: [{ ...gun, attacks: 1 }] }],
    enhancements: ['Intoxicating Elixir'] }]);
  const [source, target] = state.models!;
  const shooting: Snapshot = { ...state, firstPlayer: 1, phase: 2 };
  const shot = { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 } as const;
  assert.equal(feelNoPainThreshold(shooting, source), 5);
  const fire = (from: Snapshot) => {
    const pending = applyAction(from, [], 1, shot).state;
    return withRecordedMatchRandom([5, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  };
  assert.equal(fire(shooting).postShotChoice?.length ?? 0, 0);
  const pledged = withRecordedMatchRandom([5, 5], () => applyAction(shooting, [], 1, { ...shot, darkPact: { mode: 'sustained' } })).state;
  const hit = fire(pledged);
  assert.equal(hit.postShotChoice?.[0]?.rule, 'Intoxicating Elixir');
  const shaken = withRecordedMatchRandom([1, 1], () => applyAction(hit, [], 1,
    { type: 'resolvePostShotImpact', id: source.id, target: '2-0' })).state;
  assert.equal(shaken.models?.find(model => model.id === target.id)?.battleShocked, true);
});

test('Orbs of Unlife adds one to the end-of-Fight roll only after a successful Pact', () => {
  const state = rosters('Pactbound Zealots', [{ name: 'Lord', models: [legionary], enhancements: ['Orbs of Unlife'] }]);
  const [source, target] = state.models!;
  target.position = { x: 13, y: 10 };
  const ending: Snapshot = { ...state, firstPlayer: 1, phase: 4,
    pending: { type: 'transition', approvals: [1], reaction: null } };
  const finish = (from: Snapshot) => withRecordedMatchRandom([3, 3], () => applyAction(from, [], 2, { type: 'approve' }));
  assert.equal(finish(ending).state.models?.find(model => model.id === target.id)?.wounds, 2);
  const withPact = finish({ ...ending, rosterStratagemEffects: { ['Pactbound passed:' + source.id.split('-').slice(0, 2).join('-')]: '1:1:4' } });
  assert.match(withPact.label, /Orbs of Unlife.*D6: 3 \+ 1/);
  assert.ok((withPact.state.models?.find(model => model.id === target.id)?.wounds ?? Infinity) < 2);
});

test('Eye of Oblivion increases detection only for its marked target and until the Warpsmith has shot', () => {
  const state = rosters('Devotees of Destruction', [{ name: 'Warpsmith', models: [{ ...legionary, keywords: [...legionary.keywords, 'WARPSMITH'] }],
    enhancements: ['Eye of Oblivion'] }]);
  const [source, target] = state.models!;
  target.position = { x: 28, y: 10 };
  const shooting: Snapshot = { ...state, firstPlayer: 1, phase: 2 };
  const marked = applyAction(shooting, [], 1, { type: 'useEyeOfOblivion', id: source.id, target: '2-0' }).state;
  assert.equal(increasedDetectionRange(marked, 1, target, '1-0'), 6);
  assert.equal(increasedDetectionRange(marked, 1, target, '1-1'), 0);
  const declared = applyAction(marked, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const spent = withRecordedMatchRandom([1, 1], () => applyAction(declared, [], 2, { type: 'approve' })).state;
  assert.equal(increasedDetectionRange(spent, 1, target, '1-0'), 0);
});

test('Pact of Destruction offers a Leadership reroll and heals the unit after a Pact and kill', () => {
  const state = rosters('Devotees of Destruction', [{ name: 'Warpsmith', models: [{ ...legionary, wounds: 5,
    keywords: [...legionary.keywords, 'WARPSMITH'], weapons: [{ ...gun, attacks: 1, damage: 3 }] }], enhancements: ['Pact of Destruction'] }]);
  const [source, target] = state.models!;
  source.wounds = 2;
  target.wounds = 1;
  const shooting: Snapshot = { ...state, firstPlayer: 1, phase: 2 };
  const shot = { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 } as const;
  const failed = withRecordedMatchRandom([1, 1], () => applyAction(shooting, [], 1, { ...shot, darkPact: { mode: 'lethal' } })).state;
  assert.equal(failed.darkPactTest?.rerollSource, 'Pact of Destruction');
  const passed = withRecordedMatchRandom([5, 5], () => applyAction(failed, [], 1, { type: 'resolveDarkPact', reroll: true })).state;
  const pending = applyAction(passed, [], 1, shot).state;
  const resolved = withRecordedMatchRandom([5, 5, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.models?.find(model => model.id === target.id)?.wounds, 0);
  assert.equal(resolved.models?.find(model => model.id === source.id)?.wounds, 5);
});

test('Cybinfernal Font grants Soul Forge to the unit and Mark of the Soul Forges changes bearer criticals', () => {
  const bodyguard = { ...legionary, keywords: ['HERETIC ASTARTES', 'INFANTRY'] };
  const state = rosters('Cult of the Arkifane', [{ name: 'Lord and Legionary', models: [legionary, bodyguard], enhancements: ['Cybinfernal Font'] },
    { name: 'Marked Lord', models: [legionary], enhancements: ['Mark of the Soul Forges'] }]);
  const [lord, guard, marked, rival] = state.models!;
  for (const model of [lord, guard]) {
    assert.ok(boardModelProfile(state, model)?.keywords.includes('SOUL FORGE'));
    assert.equal(boardModelProfile(state, model)?.invulnerable, 5);
  }
  assert.equal(shotPool(state, 1, marked.id, rival.id, false, [5, 5, 1, 1])?.hit.critical, 5);
  assert.equal(shotPool(state, 1, lord.id, rival.id, false, [5, 5, 1, 1])?.hit.critical, 6);
});

test('Eyes of the Hunter equips the whole unit and Empyric Symbiote adds a single movement roll bonus', () => {
  const bodyguard = { ...legionary, keywords: ['HERETIC ASTARTES', 'INFANTRY'] };
  const state = rosters('Renegade Warband', [{ name: 'Hunter squad', models: [legionary, bodyguard], enhancements: ['Eyes of the Hunter'] },
    { name: 'Symbiote squad', models: [legionary, bodyguard], enhancements: ['Empyric Symbiote'] }]);
  for (const model of state.models!.slice(0, 2)) {
    const weapons = boardModelProfile(state, model)!.weapons!;
    assert.equal(automaticWeaponAbilities(weapons[0])?.ignoresCover, true);
    assert.equal(automaticWeaponAbilities(weapons[1])?.ignoresCover, undefined);
  }
  assert.equal(datasheetMovementRollBonus(state, '1-0-0-0'), 0);
  assert.equal(datasheetMovementRollBonus(state, '1-1-0-0'), 1);
  assert.equal(datasheetMovementRollBonus(state, '1-1-1-0'), 1);
});

test('Crown of Worms extends the Warpsmith’s vehicle protection from 3 to 6 inches', () => {
  const warpsmith = { ...legionary, name: 'Warpsmith', keywords: ['HERETIC ASTARTES', 'WARPSMITH', 'INFANTRY', 'CHARACTER'],
    rules: ['Warpsmith', 'Master of Mechanisms', 'Enrage Machine Spirits'] };
  const vehicle = { ...legionary, name: 'Defiler', keywords: ['HERETIC ASTARTES', 'VEHICLE'] };
  const list = [{ name: 'Warpsmith', models: [warpsmith] }, { name: 'Defiler', models: [vehicle] }];
  const plain = rosters('Cult of the Arkifane', list);
  const crowned = rosters('Cult of the Arkifane', [{ ...list[0], enhancements: ['Crown of Worms'] }, list[1]]);
  for (const state of [plain, crowned]) state.models![1].position = { x: 16, y: 10 };
  assert.equal(loneOperativeDistance(plain, [plain.models![0]]), undefined);
  assert.equal(loneOperativeDistance(crowned, [crowned.models![0]]), 12);
  assert.equal(repairOptions({ ...plain, firstPlayer: 1 }, 1, '1-0-0-0')?.targets.has('1-1-0-0'), false);
  assert.equal(repairOptions({ ...crowned, firstPlayer: 1 }, 1, '1-0-0-0')?.targets.get('1-1-0-0')?.buff, 'hit');
  for (const state of [plain, crowned]) Object.assign(state.models![2], { position: { x: 24.5, y: 10 }, keywords: ['VEHICLE'] });
  const endMovement = (state: Snapshot): Snapshot => ({ ...state, firstPlayer: 1, phase: 1,
    pending: { type: 'transition', approvals: [1], reaction: null } });
  assert.equal(timedEnemyMarkOptions(endMovement(plain), 1, '1-0-0-0').length, 0);
  assert.equal(timedEnemyMarkOptions(endMovement(crowned), 1, '1-0-0-0')[0]?.targets.has('2-0'), true);
});

test('Renegade Raiders grants Assault, Scouts and the bearer’s Advance reroll', () => {
  const state = rosters('Renegade Raiders', [{ name: 'Chaos Lord', models: [legionary], enhancements: ['Tyrant’s Lash'] }]);
  const scout = rosters('Renegade Raiders', [{ name: 'Chaos Lord', models: [legionary], enhancements: ['Mark of the Hound'] }]);
  const model = state.models![0];
  const profile = boardModelProfile(state, model)!;
  assert.equal(automaticWeaponAbilities(profile.weapons![0])?.assault, true);
  assert.ok(hasModelRule(boardModelProfile(scout, scout.models![0])!, 'Scouts 6'));
  assert.equal(leaderAdvanceReroll(state, model.id), 'Tyrant’s Lash');
});

test('Deceptors weapon and protection enhancements affect only the bearer', () => {
  const make = (enhancement: string) => rosters('Deceptors', [{ name: 'Legionaries', models: [legionary,
    { ...legionary, keywords: ['HERETIC ASTARTES', 'INFANTRY'] }], enhancements: [enhancement] }]);
  const state = make('Cursed Fang'), shroud = make('Shroud of Obfuscation');
  const [bearer, bodyguard] = state.models!;
  const profile = boardModelProfile(state, bearer)!;
  assert.equal(profile.weapons![1].ap, -1);
  assert.equal(automaticWeaponAbilities(profile.weapons![1])?.precision, true);
  assert.equal(profile.weapons![0].ap, 0);
  assert.ok(hasModelRule(boardModelProfile(shroud, shroud.models![0])!, 'Stealth'));
  assert.equal(loneOperativeDistance(shroud, [shroud.models![0]]), 12);
  assert.equal(loneOperativeDistance(shroud, shroud.models!.slice(0, 2)), undefined);
  assert.equal(boardModelProfile(state, bodyguard)?.weapons?.[1].ap, 0);
});

test('Iron Artifice applies both Anti abilities to every weapon carried by the bearer', () => {
  const state = rosters('Fellhammer Siege-host', [{ name: 'Lord', models: [legionary], enhancements: ['Iron Artifice'] }]);
  const profile = boardModelProfile(state, state.models![0])!;
  for (const weapon of profile.weapons!) {
    assert.ok(weapon.keywords.includes('Anti-Vehicle 4+'));
    assert.ok(weapon.keywords.includes('Anti-Fortification 4+'));
  }
});

test('Murdertalon enhancements apply the invulnerable save to the unit and Pinions to the Jump Pack Lord', () => {
  const lord = { ...legionary, keywords: [...legionary.keywords, 'CHAOS LORD WITH JUMP PACK'] };
  const raptor = { ...legionary, keywords: ['HERETIC ASTARTES', 'INFANTRY', 'JUMP PACK'], invulnerable: 4 };
  const make = (enhancement: string) => rosters('Murdertalon Raiders', [{ name: 'Raptors', models: [lord, raptor], enhancements: [enhancement] }]);
  const state = make('Shadowcowl Talisman'), pinions = make('Pact of Cursed Pinions');
  const [bearer, bodyguard] = state.models!;
  const profile = boardModelProfile(state, bearer)!;
  assert.equal(profile.invulnerable, 5);
  assert.equal(boardModelProfile(state, bodyguard)?.invulnerable, 4);
  const pact = boardModelProfile(pinions, pinions.models![0])!;
  assert.ok(pact.keywords.includes('DAEMON'));
  assert.equal(pact.weapons![1].attacks, 3);
  assert.equal(pact.weapons![0].attacks, 2);
  assert.equal(boardModelProfile(pinions, pinions.models![1])?.weapons?.[1].attacks, 2);
});

test('Cabal enhancements grant Psychic and Lance to eligible bearers and reject Khorne models', () => {
  const ci = ['HERETIC ASTARTES', 'DAEMON', 'CHARACTER'];
  for (const allegiance of [[], ['KHORNE']]) {
    const make = (enhancement: string) => rosters('Cabal of Chaos', [{ name: 'Daemon Prince', models: [{ ...legionary, keywords: [...ci, ...allegiance] }], enhancements: [enhancement] }]);
    const touched = make('Touched by the Warp'), conduit = make('Conduit of Chaos');
    const profile = boardModelProfile(touched, touched.models![0])!;
    const lance = boardModelProfile(conduit, conduit.models![0])!;
    assert.equal(profile.keywords.includes('PSYKER'), !allegiance.length);
    assert.equal(profile.weapons![0].keywords.includes('Psychic'), !allegiance.length);
    assert.equal(lance.weapons![1].keywords.includes('Lance'), !allegiance.length);
    assert.equal(lance.weapons![0].keywords.includes('Lance'), false);
  }
});

test('Pactbound Mark can be chosen before the match and a Psyker cannot be marked Khorne', () => {
  const state = rosters('Pactbound Zealots', [{ name: 'Legionaries', models: [legionary] },
    { name: 'Sorcerer', models: [{ ...legionary, keywords: [...legionary.keywords, 'PSYKER'] }] }]);
  assert.equal(pactboundMark(state, 1, 0), 'CHAOS UNDIVIDED');
  const configured = applyAction(state, [], 1, { type: 'setChaosMark', unit: 0, mark: 'NURGLE' }).state;
  assert.equal(pactboundMark(configured, 1, 0), 'NURGLE');
  assert.ok(boardModelProfile(configured, configured.models![0])?.keywords.includes('NURGLE'));
  assert.throws(() => applyAction(configured, [], 1, { type: 'setChaosMark', unit: 1, mark: 'KHORNE' }));
});

test('A successful Pact applies the Talisman’s D3 bonus to the bearer for one phase', () => {
  const state = rosters('Pactbound Zealots', [{ name: 'Chaos Lord', models: [legionary], enhancements: ['Talisman of Burning Blood'] }]);
  const [source, target] = state.models!;
  const shooting: Snapshot = { ...state, firstPlayer: 1, phase: 2 };
  assert.equal(boardModelProfile(shooting, source)?.weapons?.[1].attacks, 3);
  const declared = withRecordedMatchRandom([4, 4, 5], () => applyAction(shooting, [], 1,
    { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0, darkPact: { mode: 'lethal' } }));
  assert.match(declared.label!, /Talisman of Burning Blood · D3: 3/);
  assert.equal(boardModelProfile(declared.state, source)?.weapons?.[1].attacks, 5);
  assert.equal(boardModelProfile({ ...declared.state, phase: 4 }, source)?.weapons?.[1].attacks, 3);
});

test('Terror Descends forces a starting-strength loss test even above half strength', () => {
  const state = rosters('Dread Talons', [{ name: 'Chaos Lord', models: [legionary], enhancements: ['Night’s Shroud'] }]);
  const [source, target] = state.models!;
  target.maxWounds = 4;
  target.wounds = 3;
  const command: Snapshot = { ...state, firstPlayer: 1, active: 2 };
  assert.ok(hasModelRule(boardModelProfile(command, source)!, 'Stealth'));
  assert.deepEqual(commandBattleShockTest(command, 2, target.id)?.auras, [{ name: 'Terror Descends (Aura)', range: 12, penalty: 1 }]);
});

test('Twisted Doctrine makes the Battle-shock roll before the player can select Advance and Charge', () => {
  const state = rosters('Renegade Warband', [{ name: 'Legionaries', models: [legionary] }]);
  const source = state.models![0];
  const profile = boardModelProfile(state, source)!;
  assert.equal(hasModelRule(profile, 'Dark Pacts'), false);
  assert.equal(automaticWeaponAbilities(profile.weapons![0])?.assault, true);
  const movement: Snapshot = { ...state, phase: 1, firstPlayer: 1 };
  assert.throws(() => applyAction(movement, [], 1, { type: 'useTwistedDoctrine', id: source.id, mode: 'advance' }));
  const tested = withRecordedMatchRandom([1, 1], () => applyAction(movement, [], 1, { type: 'useTwistedDoctrine', id: source.id })).state;
  assert.equal(tested.models?.find(model => model.id === source.id)?.battleShocked, true);
  const chosen = applyAction(tested, [], 1, { type: 'useTwistedDoctrine', id: source.id, mode: 'advance' }).state;
  assert.equal(canChargeAfterAdvance(chosen, 1, [source]), true);
  assert.equal(canChargeAfterAdvance({ ...chosen, active: 2 }, 1, [source]), false);
});

test('Deceptors formation uses separate caps and Falsehood replaces one model with a reserve leader', () => {
  const state = rosters('Deceptors', [
    { name: 'Chaos Lord', models: [legionary], enhancements: ['Falsehood'] },
    { name: 'Legionaries', models: [{ ...legionary, count: 2, keywords: ['HERETIC ASTARTES', 'INFANTRY'] }] },
  ]);
  const [source, victim] = state.models!;
  assert.equal(deceptorFormationOptions(state, 1, 1000).limit, 2);
  assert.equal(deceptorFormationOptions(state, 1, 3000).limit, 4);
  assert.deepEqual(deceptorFormationOptions(state, 1).options.map(option => option.index), [1]);
  source.position = null;
  const moving: Snapshot = { ...state, phase: 1, firstPlayer: 1, setup: { sideWinner: 1, ready: [],
    formations: { 1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } } };
  const used = applyAction(moving, [], 1, { type: 'useCsmEnhancement', id: source.id, rule: 'Falsehood', target: victim.id }).state;
  assert.equal(used.models?.find(model => model.id === victim.id)?.wounds, 0);
  assert.equal(used.models?.find(model => model.id === '1-1-1-0')?.unit, 'Legionaries');
  assert.equal(used.armies?.[1]?.[1].models[1].sourceUnit, 'Chaos Lord');
  assert.deepEqual(used.setup?.formations?.[1].reserves, []);
});

test('Soul Link works from reserve, preserves the bearer’s loadout and expires at its next Command', () => {
  const state = rosters('Deceptors', [
    { name: 'Chaos Lord', models: [{ ...legionary, rules: ['Dark Pacts', 'Leader', 'Lord of Chaos'] }], enhancements: ['Soul Link'] },
    { name: 'Sorcerer', models: [{ ...legionary, rules: ['Dark Pacts', 'Leader', 'Deep Strike', 'Prescience', 'Death Hex'], weapons: [sword] }] },
  ]);
  const [bearer, donor] = state.models!;
  bearer.position = null;
  const command: Snapshot = { ...state, firstPlayer: 1, phase: 0, active: 1, phaseOpening: '1:1:0' };
  const linked = applyAction(command, [], 1, { type: 'useCsmEnhancement', id: bearer.id, target: donor.id, rule: 'Soul Link' }).state;
  const borrowed = boardModelProfile({ ...linked, active: 2 }, bearer)!;
  assert.ok(hasModelRule(borrowed, 'Prescience'));
  assert.ok(hasModelRule(borrowed, 'PSYKER'));
  assert.ok(hasModelRule(borrowed, 'Deep Strike'));
  assert.ok(hasModelRule(borrowed, 'Dark Pacts'));
  assert.equal(hasModelRule(borrowed, 'Lord of Chaos'), false);
  assert.equal(borrowed.weapons?.[0]?.name, 'Boltgun');
  linked.models![0].position = { x: 10, y: 10 };
  const shooting: Snapshot = { ...linked, phase: 2, phaseOpening: '1:1:2' };
  assert.ok(shootingPowerOptions(shooting, 1).some(option => option.source.id === bearer.id && option.rule.name === 'Death Hex'));
  const cast = withRecordedMatchRandom([5], () => applyAction(shooting, [], 1,
    { type: 'useShootingPower', id: bearer.id, target: '2-0', rule: 'Death Hex', visible: true })).state;
  assert.equal(cast.deathHexes?.['2-0'], 2);
  const nextCommand: Snapshot = { ...cast, round: 2, phase: 0, phaseOpening: '2:1:0' };
  assert.equal(deathHexAttackApplies(nextCommand, bearer.id, '2-0'), true);
  const replaced = applyAction(nextCommand, [], 1, { type: 'useCsmEnhancement', id: bearer.id, target: donor.id, rule: 'Soul Link' }).state;
  assert.equal(deathHexAttackApplies(replaced, bearer.id, '2-0'), false);
  assert.equal(deathHexAttackApplies(replaced, donor.id, '2-0'), true);
  assert.equal(deathHexAttackApplies({ ...replaced, phase: 1 }, donor.id, '2-0'), false);
  const restored = boardModelProfile({ ...linked, round: 2 }, bearer)!;
  assert.ok(hasModelRule(restored, 'Lord of Chaos'));
  assert.equal(hasModelRule(restored, 'Prescience'), false);
  assert.equal(hasModelRule(restored, 'Deep Strike'), false);
});

test('Soul Link applies copied Prescience and Warptime only while the bearer leads a live bodyguard', () => {
  const state = rosters('Deceptors', [{ name: 'Legionaries', models: [{ ...legionary, keywords: ['HERETIC ASTARTES', 'INFANTRY'] }] },
    { name: 'Chaos Lord', attachedTo: 0, models: [legionary], enhancements: ['Soul Link'] },
    { name: 'Sorcerer', models: [{ ...legionary, rules: ['Prescience'] }] },
    { name: 'Sorcerer in Terminator Armour', models: [{ ...legionary, rules: ['Warptime'] }] }]);
  const [guard, bearer, prescience, warptime, enemy] = state.models!;
  const command: Snapshot = { ...state, firstPlayer: 1, phaseOpening: '1:1:0' };
  const borrow = (id: string) => applyAction(command, [], 1, { type: 'useCsmEnhancement', rule: 'Soul Link', id: bearer.id, target: id }).state;
  const defended = borrow(prescience.id);
  assert.equal(shotPool(command, 2, enemy.id, guard.id)?.hit.threshold, 3);
  assert.equal(shotPool(defended, 2, enemy.id, guard.id)?.hit.threshold, 4);
  const quickened = borrow(warptime.id);
  assert.equal(leaderAdvanceReroll(quickened, guard.id), 'Warptime');
  assert.equal(freeChargeRerollRule(quickened, 1, guard.id), 'Warptime');
  quickened.models!.find(model => model.id === guard.id)!.wounds = 0;
  assert.equal(leaderAdvanceReroll(quickened, bearer.id), undefined);
});

test('Soul Link gives Formidably Resilient only to the bearer and rounds odd damage up', () => {
  const state = rosters('Deceptors', [{ name: 'Lord', models: [{ ...legionary, wounds: 7 }], enhancements: ['Soul Link'] },
    { name: 'Chaos Lord in Terminator Armour', models: [{ ...legionary, rules: ['Formidably Resilient'] }] }]);
  const [bearer, donor, attacker] = state.models!;
  state.armies![2]![0].models[0].weapons![0] = { ...gun, attacks: 1, damage: 5 };
  const command: Snapshot = { ...state, firstPlayer: 1, phaseOpening: '1:1:0' };
  const linked = applyAction(command, [], 1, { type: 'useCsmEnhancement', rule: 'Soul Link', id: bearer.id, target: donor.id }).state;
  assert.equal(shotPool(command, 2, attacker.id, bearer.id, false, [5, 5, 1])?.damage[0]?.rolled, 5);
  assert.equal(shotPool(linked, 2, attacker.id, bearer.id, false, [5, 5, 1])?.damage[0]?.rolled, 3);
  assert.equal(shotPool({ ...linked, round: 2 }, 2, attacker.id, bearer.id, false, [5, 5, 1])?.damage[0]?.rolled, 5);
});

test('Soul Link resolves copied Warp-sighted Butcher and Fiery Faith for the bearer’s unit', () => {
  const state = rosters('Deceptors', [{ name: 'Bodyguard', models: [{ ...legionary,
    keywords: ['HERETIC ASTARTES', 'INFANTRY'], weapons: [gun, { ...sword, attacks: 1 }] }] },
    { name: 'Lord', attachedTo: 0, models: [legionary], enhancements: ['Soul Link'] },
    { name: 'Master of Executions', models: [{ ...legionary, rules: ['Warp-sighted Butcher'] }] },
    { name: 'Cultist Firebrand', models: [{ ...legionary, rules: ['Fiery Faith'] }] }]);
  const [guard, bearer, butcher, firebrand, target] = state.models!;
  target.position = { x: 11, y: 10 };
  target.maxWounds = 5;
  target.wounds = 2;
  const command: Snapshot = { ...state, firstPlayer: 1, phaseOpening: '1:1:0' };
  const borrow = (id: string) => applyAction(command, [], 1, { type: 'useCsmEnhancement', rule: 'Soul Link', id: bearer.id, target: id }).state;
  const butchered = borrow(butcher.id);
  const pool = shotPool(butchered, 1, guard.id, target.id, false, [1, 5, 1, 5, 6], true);
  assert.equal(pool?.hitRerolls[0]?.source, 'Warp-sighted Butcher');
  assert.equal(pool?.woundRerolls[0]?.source, 'Warp-sighted Butcher');
  const inspired: Snapshot = { ...borrow(firebrand.id), phase: 2, phaseOpening: undefined };
  inspired.models!.find(model => model.id === target.id)!.position = { x: 16, y: 10 };
  const pact = withRecordedMatchRandom([1, 1], () => applyAction(inspired, [], 1,
    { type: 'proposeShot', attacker: guard.id, target: target.id, weapon: 0, darkPact: { mode: 'lethal' } })).state;
  assert.equal(pact.darkPactTest?.rerollSource, 'Fiery Faith');
});

test('Soul Link borrows Cruel Hunter for a leader and Brutal Raider only after a charge', () => {
  const state = rosters('Deceptors', [{ name: 'Bodyguard', models: [{ ...legionary, keywords: ['HERETIC ASTARTES', 'INFANTRY'] }] },
    { name: 'Lord', attachedTo: 0, models: [{ ...legionary, weapons: [gun, { ...sword, strength: 4 }] }], enhancements: ['Soul Link'] },
    { name: 'Chaos Lord with Jump Pack', models: [{ ...legionary, rules: ['Cruel Hunter'] }] },
    { name: 'Red Corsairs Reave-Captain', models: [{ ...legionary, rules: ['Brutal Raider'] }] }]);
  const [guard, bearer, hunter, raider, target] = state.models!;
  const command: Snapshot = { ...state, firstPlayer: 1, phaseOpening: '1:1:0' };
  const borrow = (id: string) => applyAction(command, [], 1, { type: 'useCsmEnhancement', rule: 'Soul Link', id: bearer.id, target: id }).state;
  assert.equal(fightMoveDistance({ ...borrow(hunter.id), phase: 4 }, guard), 6);
  const raiding = borrow(raider.id);
  raiding.models!.find(model => model.id === target.id)!.position = { x: 11, y: 12 };
  const rolled = [5, 5, 5, 5, 6, 6];
  const charged: Snapshot = { ...raiding, charges: { '1-0': { phase: '1:1:3', dice: [4, 4], successful: true, moved: true, movedModels: [bearer.id] } } };
  assert.equal(shotPool(raiding, 1, bearer.id, target.id, false, rolled, true)?.wound.threshold, 4);
  const boosted = shotPool(charged, 1, bearer.id, target.id, false, rolled, true);
  assert.equal(boosted?.wound.threshold, 3);
  assert.equal(boosted?.saves[0]?.threshold, 5);
});

test('Mutated Bodyguard protects the Character only while a Traitor Ogryn lives', () => {
  const state = rosters('Deceptors', [{ name: 'Traitor Enforcer', models: [{ ...legionary, rules: ['Mutated Bodyguard'] },
    { ...legionary, name: 'Traitor Ogryn', keywords: ['HERETIC ASTARTES', 'INFANTRY', 'DAMNED'] }] }]);
  const [character, ogryn] = state.models!;
  assert.equal(feelNoPainThreshold(state, character), 4);
  assert.equal(feelNoPainThreshold(state, ogryn), undefined);
  ogryn.wounds = 0;
  assert.equal(feelNoPainThreshold(state, character), undefined);
});

test('Soul Link’s borrowed Trophy Taker awards CP to the bearer for an enemy Character kill', () => {
  const state = rosters('Deceptors', [{ name: 'Lord', models: [{ ...legionary, weapons: [{ ...gun, attacks: 1 }] }], enhancements: ['Soul Link'] },
    { name: 'Master of Executions', models: [{ ...legionary, rules: ['Trophy Taker'] }] }]);
  const [bearer, donor, victim] = state.models!;
  victim.keywords = ['INFANTRY', 'CHARACTER'];
  victim.wounds = 1;
  const command: Snapshot = { ...state, firstPlayer: 1, phaseOpening: '1:1:0' };
  const linked = applyAction(command, [], 1, { type: 'useCsmEnhancement', id: bearer.id, target: donor.id, rule: 'Soul Link' }).state;
  const shoot = (from: Snapshot) => {
    const ready: Snapshot = { ...from, phase: 2, phaseOpening: undefined };
    const pending = applyAction(ready, [], 1, { type: 'proposeShot', attacker: bearer.id, target: victim.id, weapon: 0 }).state;
    return withRecordedMatchRandom([5, 5, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  };
  assert.equal(shoot(command).scores?.[1]?.cp ?? 0, 0);
  assert.equal(shoot(linked).scores?.[1]?.cp, 1);
});

test('Soul Link tracks once-per-battle abilities independently from the donor’s earlier use', () => {
  const state = rosters('Deceptors', [{ name: 'Recipient', models: [legionary], enhancements: ['Soul Link'] },
    { name: 'Chaos Lord', models: [{ ...legionary, rules: ['Chance for Glory'] }] }]);
  const [recipient, donor] = state.models!;
  const firstFight: Snapshot = { ...state, firstPlayer: 1, phase: 4, phaseOpening: '1:1:4' };
  const spent = applyAction(firstFight, [], 1, { type: 'activatePhaseAttackAbility', id: donor.id, rule: 'Chance for Glory' }).state;
  const command: Snapshot = { ...spent, round: 2, phase: 0, phaseOpening: '2:1:0' };
  const linked = applyAction(command, [], 1, { type: 'useCsmEnhancement', id: recipient.id, target: donor.id, rule: 'Soul Link' }).state;
  const nextFight: Snapshot = { ...linked, phase: 4, phaseOpening: '2:1:4' };
  assert.equal(phaseAttackAbilityAvailable(nextFight, 1, donor.id, 'Chance for Glory'), false);
  assert.equal(phaseAttackAbilityAvailable(nextFight, 1, recipient.id, 'Chance for Glory'), true);
  const borrowerSpent = applyAction(nextFight, [], 1, { type: 'activatePhaseAttackAbility', id: recipient.id, rule: 'Chance for Glory' }).state;
  assert.equal(phaseAttackAbilityAvailable(borrowerSpent, 1, recipient.id, 'Chance for Glory'), false);
});

test('Dark Zealotry and Faithful Flock require the matching living model in the attached unit', () => {
  for (const [ability, keyword] of [['Dark Zealotry', 'DARK APOSTLE'], ['Faithful Flock', 'CULT DEMAGOGUE']] as const) {
    const state = rosters('Deceptors', [{ name: 'Followers', models: [{ ...legionary, save: 6, keywords: ['HERETIC ASTARTES', 'INFANTRY'],
      weapons: [gun, { ...sword, strength: 4 }] }] }, { name: 'Leader', attachedTo: 0,
      models: [{ ...legionary, keywords: [...legionary.keywords, keyword], rules: [ability] }] }]);
    const [follower, leader, enemy] = state.models!;
    if (ability === 'Dark Zealotry') {
      enemy.position = { x: 11, y: 10 };
      assert.equal(shotPool(state, 1, follower.id, enemy.id, false, [5, 5, 5, 5, 6, 6], true)?.wound.threshold, 3);
      leader.wounds = 0;
      assert.equal(shotPool(state, 1, follower.id, enemy.id, false, [5, 5, 5, 5, 6, 6], true)?.wound.threshold, 4);
    } else {
      assert.equal(shotPool(state, 2, enemy.id, follower.id, false, [5, 5, 5, 5, 6, 6])?.saves[0]?.threshold, 5);
      leader.wounds = 0;
      assert.equal(shotPool(state, 2, enemy.id, follower.id, false, [5, 5, 5, 5, 6, 6])?.saves[0]?.threshold, 6);
    }
  }
});

test('Tyrannical Motivation applies through the opponent turn and expires at the next friendly Command', () => {
  const state = rosters('Huron’s Marauders', [{ name: 'Legionaries', models: [legionary] }]);
  const command = { ...state, firstPlayer: 1 as const };
  const chosen = applyAction({ ...command, phaseOpening: movementPhaseKey(command) }, [], 1, { type: 'chooseHuronMotivation', mode: 'Mobile Marauders' }).state;
  const model = chosen.models![0];
  assert.ok(huronMotivationApplies(chosen, model, 'Mobile Marauders'));
  assert.equal(huronMotivationApplies(chosen, model, 'Huron’s Elite'), false);
  assert.ok(huronMotivationApplies({ ...chosen, active: 2 }, model, 'Mobile Marauders'));
  assert.equal(huronMotivationApplies({ ...chosen, round: chosen.round + 1 }, model, 'Mobile Marauders'), false);
});
