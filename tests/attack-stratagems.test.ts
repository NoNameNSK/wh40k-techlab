import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeAcquisitionObjectives, baseDistance, imperativeActive } from '@techlab/protocol';
import { activePostShotEffects, attackBoostRollEffects, attackBoostStratagemNames, attackBoostStratagems, attackBoostWeaponGrant, boardModelProfile, chaosMarkedEnemy, chaosMarkedEnemyReroll, chargeLimit, commandAttackPenaltyProtection, commandHealingStratagems, darkPactOptions, feelNoPainThreshold, fightMoveDistance, fightOrder, initial, manualStratagemCards, postShotSupportApplies, reactiveMovementStratagemEntries, unitRangedAssault,
  phaseDefenceSave, rangedLethalStratagemApplies, rangedLethalStratagemNames, rangedLethalStratagems, snapshot,
  rangedLethalStratagemTargets, rosterStratagemActive, rosterStratagemPayments, rosterStratagemTargets,
  attackDefenceStratagemNames, attackDefenceStratagems, type ModelProfile, type Seat, type Snapshot } from '@techlab/protocol';
import { chargeMortalStratagemOptions, chargeMortalStratagems, combatDoctrineActive, consolidationObjectives, increasedDetectionRange, movementPhaseKey, objectiveControlForState, objectiveStratagemNames, objectiveStratagemTargets,
  postShotImpactRules, postShotStratagems, reservePlacementDenial, shadowBattleShock } from '@techlab/protocol';
import { objectiveStratagemCard } from '../packages/protocol/objective-stratagems.ts';
import { activePlague, contagionRange, counteroffensiveOptions, counteroffensiveOwner, hasActivePlague, nurglePlagues } from '@techlab/protocol';
import { hasKeyword, legacyOfTheAngel, lightOfTheEmperorApplies, stratagemDiscounts, temporaryCharacterUnit } from '@techlab/protocol';
import { attackDefenceTargetRange, guardOrderOptions, guardOrderStratagems, hasGuardOrder, missionTacticsActive, modelScreenCover, rangedEngagementIssue, visibleToShooter } from '@techlab/protocol';
import { bloodTitheActive, daemonicFuryMelee, isHidden, khorneIdolAura, khorneIdolOptions, manualFightTargetUnits, rosterStratagemAttackTargetIssue, unitActionPermissions } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { candidates } from '../apps/server/ai-policy.ts';
import { practiceOpponent } from '../apps/server/ai-room.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { simulate, visibleFrame } from '../scripts/training/learning.ts';
import type { Database } from '../apps/server/database.ts';
import type { Room, Command, MatchEvent } from '@techlab/protocol';
import { withEvaluationSeed, withRecordedMatchRandom } from '../apps/server/match-random.ts';
import { fallBackStratagemNames, mobilityStratagemNames, terrainStratagemNames } from '../packages/protocol/weapon-stratagems.ts';
import { activeProximityShot, attackBoostChargeBonus, attackBoostChargePenalty, canChargeAfterAdvance, canShootAfterRetreat, chargeDraftIssues, cpTurn, declareChargeIssue, fallBackOptions, fixedAdvance, freeChargeRerollRule, rapidIngressOptions, recentAdvanceStratagemOptions, recentFallBackStratagemOptions, shootingReactionStratagemPayments, votannUnitDoctrine,
  attackBoostProfile, datasheetMovementRollBonus, movementCharacteristic, movementDraftIssues, pileInAssessment, terrainBypassMode, unitLeadershipCharacteristic, unrestrictedModelMovement } from '@techlab/protocol';

const shooter: ModelProfile = {
  name: 'Rangers', count: 1, movement: 6, wounds: 2, toughness: 3, save: 5, leadership: 7, oc: 1,
  keywords: [], footprint: { shape: 'round', diameter: 25.4 },
  weapons: [{ name: 'Rifle', range: 30, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] }],
};
const enemy: ModelProfile = { ...shooter, name: 'Tank', keywords: ['Vehicle'], wounds: 8, toughness: 7 };

for (const [rule, detachment] of [['Instant of Grace', 'Angelic Inheritors'], ['Birth of a Saga', 'Champions of Fenris']] as const) {
  test(rule + ' grants Character to the unit only through the next own Command phase', () => {
    const state = lethalFixture(detachment, ['ADEPTUS ASTARTES', 'INFANTRY', 'BLOOD ANGELS']);
    const [source] = state.models!;
    state.phase = 0;
    const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
    assert.equal(temporaryCharacterUnit(state, source.id), false);
    const invalid = structuredClone(state);
    invalid.models![0].keywords = ['ADEPTUS ASTARTES', 'MONSTER'];
    invalid.armies![1]![0].models[0].keywords = ['ADEPTUS ASTARTES', 'MONSTER'];
    assert.throws(() => applyAction(invalid, [], 1, use), new RegExp(rule));
    const paid = snapshot.parse(applyAction(state, [], 1, use).state);
    assert.equal(paid.scores?.[1]?.cp, 0);
    const enemyPhase = { ...paid, active: 2 as const, phase: 3 };
    assert.equal(temporaryCharacterUnit(enemyPhase, source.id), true);
    assert.equal(hasKeyword(boardModelProfile(enemyPhase, source)?.keywords, 'CHARACTER'), false);
    if (rule === 'Instant of Grace') assert.equal(legacyOfTheAngel(enemyPhase, source), true);
    else assert.equal(stratagemDiscounts(enemyPhase, 1, '1-0', 'heroicIntervention').get('fenris:' + source.id)?.name, 'Countercharge');
    assert.equal(temporaryCharacterUnit({ ...paid, round: 2 }, source.id), false);
  });
}

test('Wind-Swift Evasion grants paid Normal or Fall Back movement to Mounted fighters at phase end', () => {
  for (const engaged of [false, true]) {
    const state = lethalFixture('Stormlance Task Force', ['ADEPTUS ASTARTES', 'MOUNTED']);
    state.phase = 4;
    const phase = movementPhaseKey(state);
    state.fightMovement = { phase, pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [1, 2], moved: [] } };
    state.fighting = { phase, used: ['1-0', '2-0'], eligible: ['1-0', '2-0'] };
    const [rider, enemy] = state.models!;
    enemy.position = { x: engaged ? 21 : 26, y: 20 };
    const offered = applyAction(state, [], 1, { type: 'request' }).state;
    assert.deepEqual(offered.proximityMove?.options, [{ unit: '1-0', rule: 'Wind-Swift Evasion', endFight: engaged ? 'retreat' : 'normal' }]);
    assert.throws(() => applyAction(offered, [], 1, { type: 'acceptProximityMove', unit: '1-0', retreat: engaged ? undefined : 'ordered' }));
    const paid = applyAction(offered, [], 1, { type: 'acceptProximityMove', unit: '1-0', retreat: engaged ? 'ordered' : undefined }).state;
    assert.equal(paid.scores?.[1]?.cp, 0);
    assert.equal(paid.proximityMove?.options[0].limit, movementCharacteristic(state, rider));
    const moved = applyAction(paid, [], 1, { type: 'finishProximityMove', unit: '1-0',
      moves: [{ id: rider.id, position: { x: 16, y: 20 } }] }).state;
    assert.equal(moved.models?.[0]?.position?.x, 16);
    assert.equal(applyAction(moved, [], 1, { type: 'request' }).state.pending?.type, 'transition');
  }
});

test('Transhuman Swiftness selects an eligible Tacticus unit on an objective after an enemy has fought in either turn', () => {
  const source = 'Transhuman Swiftness';
  for (const active of [1, 2] as const) {
    const state = lethalFixture('Tacticus Attack Force', ['ADEPTUS ASTARTES', 'TACTICUS']);
    const [fighter, opponent] = state.models!;
    opponent.position = { x: 21, y: 20 };
    state.phase = 4;
    state.active = active;
    state.fighting = { phase: movementPhaseKey(state), used: ['2-0'] };
    assert.equal(counteroffensiveOwner(state), 1);
    assert.equal(counteroffensiveOptions(state, 1), undefined);
    state.layout = { id: 'goal', name: 'Goal', terrain: [], objectives: [{ name: 'Objective', marker: fighter.position! }] };
    assert.equal(counteroffensiveOptions(state, 1)?.choices[0].costs[0].stratagem, source);
    const paid = applyAction(state, [], 1, { type: 'resolveCounteroffensive', id: fighter.id, stratagem: source }).state;
    assert.equal(paid.scores?.[1]?.cp, 0);
    assert.equal(paid.detachmentStratagemUses?.['1:' + source], movementPhaseKey(state));
    assert.equal(paid.counteroffensiveUsed?.[1], undefined);
    assert.deepEqual(fightOrder(paid).selectable.map(fighter => [fighter.id, fighter.first]), [['1-0', true]]);
    assert.equal(counteroffensiveOptions(paid, 1), undefined);
  }
});

test('Carnival of Excess grants a Slaanesh character the next fight on either turn', () => {
  const rule = 'Carnival of Excess';
  for (const active of [1, 2] as const) {
    const state = lethalFixture('Lords of the Warp', ['LEGIONES DAEMONICA', 'CHARACTER', 'SLAANESH']);
    const [fighter, opponent] = state.models!;
    opponent.position = { x: 21, y: 20 };
    state.phase = 4;
    state.active = active;
    state.fighting = { phase: movementPhaseKey(state), used: ['2-0'] };
    const use = { type: 'resolveCounteroffensive', id: fighter.id, stratagem: rule } as const;
    const paid = applyAction(state, [], 1, use).state;
    assert.equal(paid.scores?.[1]?.cp, 0);
    assert.deepEqual(fightOrder(paid).selectable.map(fighter => [fighter.id, fighter.first]), [['1-0', true]]);
    fighter.keywords!.push('MONSTER');
    assert.throws(() => applyAction(state, [], 1, use));
  }
});

test('Plague of Woes pays before Miasma and forces a different target within 9 inches of the source', () => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Plague Legion'],
    roster: [{ name: 'Plague host', models: [{ ...shooter, keywords: ['LEGIONES DAEMONICA', 'NURGLE'] }] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster',
    roster: Array.from({ length: 3 }, (_, index) => ({ name: 'Enemy ' + index, models: [{ ...enemy, leadership: 7 }] })) }).state;
  const state: Snapshot = { ...ready, round: 1, phase: 0, active: 2, firstPlayer: 1,
    models: ready.models?.map((model, index) => ({ ...model, position: { x: [20, 24, 26, 45][index], y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const pay = { type: 'resolvePlagueMiasma', unit: '1-0', pay: true } as const;
  assert.throws(() => applyAction(state, [], 2, { type: 'request' }), /Melancholic Miasma/);
  const paid = applyAction(state, [], 1, pay).state;
  const first = withRecordedMatchRandom([6, 6], () => applyAction(paid, [], 1,
    { type: 'resolvePlagueMiasma', unit: '2-0' })).state;
  assert.throws(() => applyAction(first, [], 1, pay));
  assert.throws(() => applyAction(first, [], 1, { type: 'resolvePlagueMiasma', unit: '2-0' }));
  assert.throws(() => applyAction(first, [], 1, { type: 'resolvePlagueMiasma', unit: '2-2' }));
  const second = withRecordedMatchRandom([1, 1, 1], () => applyAction(first, [], 1,
    { type: 'resolvePlagueMiasma', unit: '2-1' })).state;
  assert.equal(second.models?.[2].battleShocked, true);
  assert.equal(second.scores?.[1]?.cp, 0);
});

test('Mutate Landscape rolls only when an enemy move ends by the controlled mutated marker', () => {
  const state = lethalFixture('Warpforged Cabal', ['THOUSAND SONS', 'PSYKER']);
  const enemyUnit = state.models![1].id;
  state.phase = 0;
  state.layout = { id: 'mutated', name: 'Mutated', terrain: [], objectives: [
    { name: 'Mutated marker', marker: { x: 20, y: 20 } },
  ] };
  const used = applyAction(state, [], 1, { type: 'useObjectiveStratagem', rule: 'Mutate Landscape',
    unit: '1-0', objective: 0 }).state;
  used.models![0].position = { x: 20, y: 30 };
  used.active = 2;
  used.phase = 1;
  const action = { type: 'moveUnit' as const, id: enemyUnit, position: { x: 24, y: 20 } };
  const miss = withRecordedMatchRandom([3], () => applyAction(used, [], 2, action));
  assert.match(miss.label, /Mutate Landscape.*D6: 3/);
  assert.equal(miss.state.models![1].wounds, 8);
  const hit = withRecordedMatchRandom([4, 5], () => applyAction(used, [], 2, action));
  assert.match(hit.label, /Mutate Landscape.*D6: 4/);
  assert.equal(hit.state.models![1].wounds, 5);
  const outside = withRecordedMatchRandom([], () => applyAction(used, [], 2, { ...action, position: { x: 25, y: 20 } }));
  assert.doesNotMatch(outside.label, /Mutate Landscape/);
  const enemyControl = structuredClone(used);
  enemyControl.objectiveState![0].controller = 2;
  assert.doesNotMatch(withRecordedMatchRandom([], () => applyAction(enemyControl, [], 2, action)).label, /Mutate Landscape/);
});

test('Vengeful Animus sets the unit’s Deadly Demise roll to an unmodified six', () => {
  const rule = 'Vengeful Animus';
  const opening = lethalFixture("Medusa's Wrath", ['ADEPTUS ASTARTES', 'VEHICLE']);
  const [source, target] = opening.models!;
  opening.armies![1]![0].models[0].rules = ['Deadly Demise 2'];
  target.position = { x: 24, y: 20 };
  const destroyed = applyAction(opening, [], 1, { type: 'destroyModels', ids: [source.id] }).state;
  const pay = { type: 'recordManualStratagem' as const, name: rule, cost: 1, units: ['1-0'] };
  const used = applyAction(destroyed, [], 1, pay).state;
  const resolved = withRecordedMatchRandom([], () =>
    applyAction(used, [], 1, { type: 'resolveDeadlyDemise', id: source.id }), true);
  assert.match(resolved.label, /D6: 6.*Vengeful Animus/);
  assert.equal(resolved.state.models![1].wounds, target.wounds - 2);
  assert.equal(resolved.state.scores?.[1]?.cp, 0);
});

for (const rule of ['Measured Strategist', 'Doctrinal Flexibility', 'Tactical Mastery', 'Adaptive Tactics', 'Ultramarian Adaptivity', 'Adaptive Strategy',
  'Feint and Thrust', 'Wrath and Ruin', "Grimnar's Command"] as const) {
  const card = attackBoostStratagems[rule];
  test(rule + ' sets only a legal local Combat Doctrine', () => {
    const state = lethalFixture(card.detachment, [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? [])]);
    state.armies![1]![0].models[0].rules = ['Combat Doctrines'];
    const source = state.models![0];
    state.phase = 0;
    const turn = cpTurn(state);
    state.combatDoctrines = { 1: { turn, mode: 'devastator', used: ['devastator'] } };
    const modes = card.combatDoctrine!.modes;
    const command = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
    assert.throws(() => applyAction(state, [], 1, command), new RegExp(rule));
    if (!modes.includes('devastator')) {
      assert.throws(() => applyAction(state, [], 1, { ...command, doctrineMode: 'devastator' }), new RegExp(rule));
    }
    const use = { ...command, doctrineMode: 'tactical' as const };
    assert.throws(() => applyAction({ ...state, phase: 1 }, [], 1, use), new RegExp(rule));
    assert.throws(() => applyAction({ ...state, active: 2 }, [], 1, use), new RegExp(rule));
    if (card.excludedKeywords) for (const keyword of card.excludedKeywords) {
      const prohibited = structuredClone(state);
      prohibited.models![0].keywords!.push(keyword);
      assert.throws(() => applyAction(prohibited, [], 1, use), new RegExp(rule));
    }
    const used = snapshot.parse(applyAction(state, [], 1, use).state);
    assert.equal(used.scores?.[1]?.cp, 0);
    assert.deepEqual(used.unitDoctrines?.['1-0'], { turn, modes: ['tactical'], additive: rule === 'Feint and Thrust' });
    assert.equal(combatDoctrineActive(used, source, 'tactical'), true);
    assert.equal(combatDoctrineActive(used, source, 'devastator'), rule === 'Feint and Thrust');
    assert.equal(combatDoctrineActive({ ...used, active: 2 }, source, 'tactical'), true);
    assert.equal(combatDoctrineActive({ ...used, round: 2 }, source, 'tactical'), false);
    assert.deepEqual(used.combatDoctrines?.[1]?.used, ['devastator']);
    if (rule === 'Feint and Thrust') {
      const existing = { ...state, unitDoctrines: { '1-0': { turn, modes: ['assault' as const], additive: false } } };
      const merged = applyAction(existing, [], 1, use).state;
      assert.deepEqual(merged.unitDoctrines?.['1-0'], { turn, modes: ['assault', 'tactical'], additive: false });
    }
  });
}

for (const [rule, card] of Object.entries(chargeMortalStratagems) as [keyof typeof chargeMortalStratagems,
  (typeof chargeMortalStratagems)[keyof typeof chargeMortalStratagems]][]) {
  test(rule + ' rolls once per engaged model, with the printed wound limit', () => {
    const state = lethalFixture(card.detachment, [card.keyword, ...(rule === 'Grind Them Underfoot' ? ['GREY KNIGHTS'] : []),
      ...(rule === 'Cavalcade of Blades' ? ['LEGIONES DAEMONICA'] : [])]);
    state.phase = 3;
    const [source, target] = state.models!;
    target.position = { x: 21, y: 20 };
    if (rule === 'Wall of Steel') {
      target.keywords = ['INFANTRY'];
      state.armies![2]![0].models[0].keywords = ['INFANTRY'];
    }
    const copies = Array.from({ length: 7 }, (_, index) => ({ ...source, id: '1-0-0-' + (index + 1),
      position: { x: index === 6 ? 12 : 20, y: 20 } }));
    state.models!.push(...copies);
    const action = { type: 'useChargeMortalStratagem' as const, rule, id: source.id, target: '2-0' };
    assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
    state.crushingImpactWindow = '1-0';
    state.charges = { '1-0': { phase: '1:1:3', successful: true, moved: true, dice: [4, 4], target: '2-0' } };
    const dice = rule === 'Crushing Strides' || rule === 'Wall of Steel' ? 8 : 7;
    assert.equal(chargeMortalStratagemOptions(state, 1)[0]?.targets.get('2-0')?.dice, dice);
    assert.throws(() => applyAction(state, [], 1, { ...action, target: '2-1' }), new RegExp(rule));
    const threshold = 'threshold' in card ? card.threshold : 3;
    if (threshold > 3) {
      const failed = withRecordedMatchRandom(Array(dice).fill(threshold - 1), () => applyAction(state, [], 1, action), true);
      assert.equal(failed.state.models?.find(model => model.id === target.id)?.wounds, target.wounds);
    }
    const result = withRecordedMatchRandom(Array(dice).fill(threshold), () => applyAction(state, [], 1, action), true);
    assert.equal(result.state.scores?.[1]?.cp, 0);
    assert.equal(result.state.models?.find(model => model.id === target.id)?.wounds, target.wounds - ('limit' in card ? card.limit : dice));
    assert.ok(result.label.includes(dice + 'D6: ' + Array(dice).fill(threshold).join(', ')));
    assert.equal(chargeMortalStratagemOptions(result.state, 1).length, 0);
    assert.equal(chargeMortalStratagemOptions({ ...state, active: 2 }, 1).length, 0);
    if (rule === 'Wall of Steel') {
      const spend = { ...action, spendYield: 2 as const };
      assert.throws(() => applyAction(state, [], 1, spend), /Yield Points/);
      state.yieldPoints = { 1: 2 };
      const paid = withRecordedMatchRandom(Array(dice + 2).fill(4), () => applyAction(state, [], 1, spend), true);
      assert.equal(paid.state.yieldPoints?.[1], 0);
      assert.equal(paid.state.yieldLedger?.[1]?.spent, 2);
      assert.match(paid.label, /10D6/);
      target.keywords = ['VEHICLE'];
      assert.equal(chargeMortalStratagemOptions(state, 1).length, 0);
    }
  });
}

for (const melee of [true, false]) test((melee ? 'Righteous Blows' : 'Rites of Fire') + ' offers Battle-shock after a qualifying kill', () => {
  const rule = melee ? 'Righteous Blows' : 'Rites of Fire';
  const state = lethalFixture('Bringers of Flame', ['ADEPTA SORORITAS']);
  const [source, target] = state.models!;
  const phase = melee ? 4 : 2;
  state.phase = phase;
  target.position = { x: melee ? 21 : 24, y: 20 };
  target.wounds = 1;
  state.models!.push({ ...target, id: '2-0-0-1', position: { x: target.position.x, y: 21 } });
  state.armies![2]![0].models[0].count = 2;
  state.armies![2]![0].models[0].toughness = 4;
  if (melee) {
    state.armies![1]![0].models[0].weapons![0].range = null;
    state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  } else {
    state.layout = { id: 'point', name: 'Point', objectives: [{ name: 'Objective', marker: target.position }], terrain: [] };
    state.arrivals = { '1-0': { round: 1, active: 1, phase: 1, method: 'transport' } };
  }
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  if (!melee) assert.equal(attackBoostRollEffects(paid, source, [target], shooter.weapons![0])?.woundBonus, true);
  const attack = (opening: Snapshot, dice: number[]) => withRecordedMatchRandom(dice, () =>
    applyAction(applyAction(opening, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id,
      mode: melee ? 'melee' : undefined, weapon: 0 }).state, [], 2, { type: 'approve' })).state;
  assert.equal(attack(paid, [1]).postShotChoice, undefined);
  const killed = attack(paid, melee ? [6, 1] : [4, 3, 1]);
  assert.deepEqual(killed.postShotChoice?.[0]?.targets, ['2-0']);
  assert.equal(killed.postShotChoice?.[0]?.rule, rule);
  const shocked = withRecordedMatchRandom([1, 1], () =>
    applyAction(killed, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' })).state;
  assert.equal(shocked.models?.find(model => model.owner === 2 && model.wounds > 0)?.battleShocked, true);
  assert.equal(shocked.scores?.[1]?.cp, 0);
});

test('Devastating Reprise is offered after an Exorcist hits and grants Devastating Wounds only against the chosen qualifying unit', () => {
  const rule = 'Devastating Reprise';
  const state = lethalFixture('Chorus of Condemnation', ['ADEPTA SORORITAS', 'EXORCIST'], 'Exorcist');
  const [source, target] = state.models!;
  target.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  const keywords = ['ADEPTA SORORITAS', 'INFANTRY', 'FLY'];
  const fly = { ...source, id: '1-1-0-0', unit: 'Seraphim', keywords, position: { x: 20, y: 23 } };
  state.models!.push(fly);
  state.armies![1]!.push({ name: fly.unit, models: [{ ...shooter, keywords }] });
  const use = { type: 'useRosterStratagem', rule, units: ['1-1'], enemyTarget: '2-0' } satisfies Parameters<typeof applyAction>[3];
  const shoot = (opening: Snapshot, seed: number) => {
    const staged = applyAction(opening, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    return withEvaluationSeed(seed, () => applyAction(staged, [], 2, { type: 'approve' })).state;
  };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  const miss = shoot(state, 1);
  assert.deepEqual(miss.shootingCompletionStratagemWindow?.hits, [], JSON.stringify(miss.lastShot?.hitRolls));
  assert.throws(() => applyAction(miss, [], 1, use), new RegExp(rule));
  const hit = shoot(state, 1104);
  assert.deepEqual(hit.shootingCompletionStratagemWindow?.hits, ['2-0']);
  assert.deepEqual(rosterStratagemTargets(hit, 1, rule).map(entry => entry.unit), ['1-1']);
  const heavy = structuredClone(hit);
  heavy.models![1].keywords = ['VEHICLE'];
  assert.throws(() => applyAction(heavy, [], 1, use), new RegExp(rule));
  const paid = applyAction(hit, [], 1, use).state;
  assert.equal(attackBoostWeaponGrant(paid, fly, false, [target])?.devastatingWounds, true);
  assert.equal(attackBoostWeaponGrant(paid, source, false, [target])?.devastatingWounds, undefined);
  assert.equal(paid.scores?.[1]?.cp, 0);
});

test('Divine Intervention spends selected Miracle dice and restores an independent character at phase end', () => {
  const faction = 'ADEPTA SORORITAS';
  const state = lethalFixture('Hallowed Martyrs', [faction, 'INFANTRY']);
  const [bodyguard] = state.models!;
  const leader = { ...bodyguard, id: '1-0-1-0', name: 'Canoness', position: { x: 20, y: 21 },
    keywords: [faction, 'CHARACTER'], wounds: 5, maxWounds: 5 };
  state.models!.push(leader);
  state.armies![1]![0].models.push({ ...shooter, name: leader.name, sourceUnit: leader.name, keywords: leader.keywords, wounds: 5 });
  state.miracleDice = { 1: [{ id: 1, value: 1 }, { id: 2, value: 4 }, { id: 3, value: 6 }] };
  const killed = applyAction(state, [], 1, { type: 'setWounds', id: leader.id, wounds: 0 }).state;
  assert.equal(killed.divineIntervention?.[0]?.id, leader.id);
  const choose = { type: 'resolveDivineIntervention' as const, id: leader.id, discard: [1, 3] };
  assert.throws(() => applyAction(killed, [], 1, { ...choose, discard: [1, 1] }), /Divine Intervention/);
  const paid = applyAction(killed, [], 1, choose).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.deepEqual(paid.miracleDice?.[1]?.map(die => die.id), [2]);
  assert.equal(paid.willOfIron?.[0]?.roll, undefined);
  const requested = applyAction(paid, [], 1, { type: 'request' }).state;
  const approved = applyAction(requested, [], 1, { type: 'approve' }).state;
  const rolled = withRecordedMatchRandom([4], () => applyAction(approved, [], 2, { type: 'approve' })).state;
  const offer = rolled.willOfIron?.[0];
  assert.ok(offer?.roll && offer.roll >= 1 && offer.roll <= 3);
  assert.equal(offer.wounds, offer.roll + 2);
  assert.deepEqual(offer?.nearest, leader.position);
  const revived = applyAction(rolled, [], 1, { type: 'placeWillOfIron', id: leader.id, position: offer!.nearest }).state;
  assert.equal(revived.models?.find(model => model.id === '1-1-0-0')?.wounds, offer.wounds);
  assert.equal(revived.armies?.[1]?.[1].models[0].count, 1);
  const killedAgain = applyAction({ ...revived, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } }, [], 1,
    { type: 'setWounds', id: '1-1-0-0', wounds: 0 }).state;
  assert.equal(killedAgain.divineIntervention?.length ?? 0, 0);
});

test('Light of the Emperor applies to its beneficiary and nearby Sisters until the end of either turn', () => {
  const rule = 'Light of the Emperor';
  const sisters = 'ADEPTA SORORITAS';
  const state = lethalFixture('Army of Faith', [sisters, 'INFANTRY', 'JUMP PACK']);
  state.phase = 0;
  state.active = 2;
  state.scores![1]!.cp = 2;
  const [source] = state.models!;
  const ally = { ...source, id: '1-1-0-0', position: { x: 22, y: 20 }, keywords: [sisters, 'INFANTRY'] };
  state.models!.push(ally);
  state.armies![1]!.push({ name: 'Sisters', models: [{ ...shooter, keywords: ally.keywords }] });
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.equal(lightOfTheEmperorApplies(state, ally), false);
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.ok(lightOfTheEmperorApplies(paid, source));
  assert.ok(lightOfTheEmperorApplies({ ...paid, phase: 4 }, ally));
  assert.equal(lightOfTheEmperorApplies({ ...paid, active: 1, round: 2 }, ally), false);
  paid.models!.find(model => model.id === ally.id)!.position = { x: 25, y: 20 };
  assert.equal(lightOfTheEmperorApplies(paid, ally), false);
});

test('Shield of Faith opens only after a mortal wound is lost and can protect nearby units via a Jump Pack target', () => {
  const sisters = 'ADEPTA SORORITAS';
  const state = lethalFixture('Army of Faith', [sisters, 'INFANTRY'], 'Battle Sisters');
  const [source] = state.models!;
  source.maxWounds = source.wounds = 5;
  const jump = { ...source, id: '1-1-0-0', unit: 'Seraphim', position: { x: 22, y: 20 }, keywords: [sisters, 'JUMP PACK'] };
  state.models!.push(jump);
  state.armies![1]!.push({ name: jump.unit, models: [{ ...shooter, keywords: jump.keywords }] });
  state.floatingDeathDamage = { target: '1-0', wounds: 2 };
  const choose = { type: 'resolveShieldOfFaith' as const, unit: '1-1' };
  assert.throws(() => applyAction(state, [], 1, choose), /Shield of Faith/);
  const wound = { type: 'allocateFloatingDeath' as const, id: source.id };
  const intermediate = applyAction(state, [], 1, wound).state;
  assert.equal(intermediate.models![0].wounds, 4);
  assert.equal(intermediate.floatingDeathDamage?.wounds, 1);
  assert.equal(intermediate.shieldOfFaithWindow?.unit, '1-0');
  const protectedState = applyAction(intermediate, [], 1, choose).state;
  assert.equal(feelNoPainThreshold(protectedState, source, true), 5);
  assert.equal(feelNoPainThreshold(protectedState, jump, true), 5);
  assert.equal(feelNoPainThreshold(protectedState, source), undefined);
  assert.equal(feelNoPainThreshold({ ...protectedState, phase: 3 }, source, true), undefined);
  assert.equal(protectedState.scores?.[1]?.cp, 0);
  const resolved = withRecordedMatchRandom([5], () => applyAction(protectedState, [], 1, wound)).state;
  assert.equal(resolved.models![0].wounds, 4);
});

test('Shield of Faith interrupts Devastating Wounds after the first loss and protects only the remaining damage', () => {
  const state = lethalFixture('Army of Faith', ['ADEPTA SORORITAS', 'INFANTRY']);
  state.active = 2;
  const [source, attacker] = state.models!;
  source.maxWounds = source.wounds = 5;
  state.armies![2]![0].models[0].weapons = [{ ...shooter.weapons![0], damage: 3, keywords: ['DEVASTATING WOUNDS'] }];
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: source.id, weapon: 0 }).state;
  let offered: Snapshot | undefined;
  for (let index = 0; index < 50 && !offered; index++) {
    const resolved = withEvaluationSeed(1104 + index * 197, () => applyAction(pending, [], 1, { type: 'approve' })).state;
    if (resolved.attackRollWindow?.rule === 'Shield of Faith') offered = resolved;
  }
  assert.ok(offered?.attackRollWindow);
  const payment = offered.attackRollWindow.saveDamageDiscounts?.[0]?.source;
  assert.ok(payment);
  const resolved = applyAction(offered, [], 1, { type: 'resolveAttackRoll', choice: { saveDamageDiscount: payment } }).state;
  assert.equal(resolved.scores?.[1]?.cp, 0);
  assert.equal(resolved.lastShot?.feelNoPainRolls?.length, 2);
  assert.equal(resolved.lastShot?.feelNoPainRolls?.[0].threshold, 5);
});

test('Refusal to be Outdone offers a free reroll only for a declared charge that includes an engaged enemy', () => {
  const rule = 'Refusal to be Outdone';
  const state = lethalFixture('Slaanesh’s Chosen', ['EMPEROR’S CHILDREN', 'CHARACTER']);
  state.phase = 3;
  const [source, target] = state.models!;
  const declaration = { type: 'rollCharge' as const, id: source.id, targets: ['2-0'] };
  const normal = withRecordedMatchRandom([3, 3], () => applyAction(state, [], 1, declaration)).state;
  assert.equal(normal.pendingChargeDeclaration, undefined);
  state.armies![1]!.push({ name: 'Engaging ally', models: [shooter] });
  state.models!.push({ ...source, id: '1-1-0-0', position: { x: target.position!.x, y: 21 } });
  const offered = applyAction(state, [], 1, declaration).state;
  assert.equal(offered.pendingChargeDeclaration?.id, source.id);
  const paid = withRecordedMatchRandom([3, 3], () =>
    applyAction(offered, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] })).state;
  assert.equal(paid.pendingChargeDeclaration, undefined);
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(freeChargeRerollRule(paid, 1, source.id), rule);
});

test('Favoured Champions cards open after a claim and only grant Strength to other Character units', () => {
  const faction = 'EMPEROR’S CHILDREN';
  const keywords = [faction, 'CHARACTER'];
  const state = lethalFixture('Slaanesh’s Chosen', keywords);
  state.scores![1]!.cp = 2;
  const [source, killed] = state.models!;
  killed.wounds = 1;
  state.armies![1]!.push({ name: 'Second Lord', models: [{ ...shooter, keywords }] });
  state.models!.push({ ...source, id: '1-1-0-0', position: { x: 20, y: 22 } });
  state.armies![2]!.push({ name: 'Survivor', models: [{ ...enemy, toughness: 5 }] });
  state.models!.push({ ...killed, id: '2-1-0-0', wounds: 8, position: { x: 25, y: 22 } });
  const fire = (opening: Snapshot, attacker: string, target: string, seed = 1104) => {
    const pending = applyAction(opening, [], 1, { type: 'proposeShot', attacker, target, weapon: 0 }).state;
    return withEvaluationSeed(seed, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  };
  const claim = Array.from({ length: 24 }, (_, index) => 1104 + index * 197)
    .map(seed => fire(state, source.id, killed.id, seed)).find(result => result.favouredChampions?.[1]?.unit === '1-0');
  assert.ok(claim);
  assert.equal(claim.favouredChampions?.[1]?.unit, '1-0');
  assert.equal(claim.rosterStratagemEffects?.['Favoured Champions changed:1-0'], '1:1:2');
  const use = { type: 'useRosterStratagem' as const, units: ['1-0'] };
  const jealous = applyAction(claim, [], 1, { ...use, rule: 'Heightened Jealousy' }).state;
  assert.equal(fire(jealous, '1-1-0-0', '2-1-0-0').lastShot?.dicePools?.[0]?.wound.threshold, 4);
  const majesty = applyAction(claim, [], 1, { ...use, rule: 'Diabolic Majesty' }).state;
  assert.equal(majesty.rosterStratagemEffects?.['Diabolic Majesty round:1'], '1');
  const check = majesty.battleShockResults?.at(-1);
  assert.equal(check?.unit, '2-1');
  assert.equal(check?.penalty, 1);
  assert.throws(() => applyAction({ ...majesty, stratagemTargetsUsed: {}, detachmentStratagemUses: {} }, [], 1,
    { ...use, rule: 'Diabolic Majesty' }), /Diabolic Majesty/);
});

test('Reactive Disembarkation lands a single passenger wholly within six before resolving the declared attack', () => {
  const faction = 'EMPEROR’S CHILDREN';
  const rule = 'Reactive Disembarkation';
  const state = lethalFixture('Rapid Evisceration', [faction, 'TRANSPORT', 'VEHICLE'], 'Rhino');
  state.active = 2;
  const [carrier, attacker] = state.models!;
  const passenger = { ...carrier, id: '1-1-0-0', unit: 'Passenger', keywords: [faction, 'INFANTRY'], position: null };
  const other = { ...passenger, id: '1-2-0-0', unit: 'Other' };
  state.armies![1]!.push(...[passenger, other].map(model => ({ name: model.unit, models: [{ ...shooter, keywords: model.keywords }] })));
  state.models!.push(passenger, other);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [1, 2].map(unit => ({ unit, transport: carrier.id })) }, 2: { reserves: [], passengers: [] },
  } };
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), /Reactive Disembarkation/);
  const staged = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: carrier.id, weapon: 0 }).state;
  const paid = applyAction(staged, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.throws(() => applyAction(paid, [], 1, { type: 'approve' }));
  const arrive = (id: string, y: number) => ({ type: 'arriveUnit' as const, id, placements: [{ id, position: { x: 20, y } }] });
  assert.throws(() => applyAction(paid, [], 1, arrive(passenger.id, 27)));
  const landed = applyAction(paid, [], 1, arrive(passenger.id, 25)).state;
  assert.equal(landed.proximityMove, undefined);
  assert.equal(landed.pending?.type, 'shot');
  assert.throws(() => applyAction(landed, [], 1, arrive(other.id, 25)));
  assert.ok(applyAction(landed, [], 1, { type: 'approve' }).state.lastShot);
});

test('Terrifying Spectacle requires a charge move and a kill last turn and resolves one test per nearby enemy', () => {
  const rule = 'Terrifying Spectacle';
  const state = lethalFixture('Peerless Bladesmen', ['EMPEROR’S CHILDREN']);
  state.phase = 0;
  state.active = 2;
  const [source, enemy] = state.models!;
  enemy.position = { x: 25, y: 20 };
  enemy.wounds = 3;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  state.rosterStratagemEffects = { ['Fight kill turn:1-0']: String(cpTurn(state) - 1) };
  assert.throws(() => applyAction(state, [], 1, use), /Terrifying Spectacle/);
  state.rosterStratagemEffects['Charge moved turn:1-0'] = String(cpTurn(state) - 1);
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.battleShockResults?.at(-1)?.unit, '2-0');
  assert.equal(paid.battleShockResults?.at(-1)?.penalty, 1);
  assert.equal(paid.rosterStratagemEffects?.['Terrifying Spectacle tested:2-0'], movementPhaseKey(state));
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.models?.find(model => model.id === source.id)?.wounds, source.wounds);
});

test('On to the Next can embark a unit that disembarked earlier after it destroyed an enemy in Fight', () => {
  const rule = 'On to the Next';
  const faction = 'EMPEROR’S CHILDREN';
  const state = lethalFixture('Rapid Evisceration', [faction, 'INFANTRY']);
  state.phase = 4;
  state.pending = { type: 'transition', approvals: [], reaction: null };
  const [source] = state.models!;
  const carrier = { ...source, id: '1-1-0-0', unit: 'Rhino', keywords: [faction, 'TRANSPORT'],
    position: { x: 20, y: 25 } };
  state.armies![1]!.push({ name: 'Rhino', models: [{ ...shooter, keywords: carrier.keywords, transport: { capacity: 6, accepts: [faction] } }] });
  state.models!.push(carrier);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  state.arrivals = { '1-0': { round: 1, active: 1, phase: 1, method: 'transport' } };
  const use = { type: 'useMoveOut', rule, transport: carrier.id, unit: '1-0' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), /On to the Next/);
  state.rosterStratagemEffects = { 'Fight kill phase:1-0': movementPhaseKey(state) };
  const paid = applyAction(state, [], 1, use).state;
  assert.deepEqual(paid.setup?.formations?.[1]?.passengers, [{ unit: 0, transport: carrier.id }]);
  assert.equal(paid.models![0].position, null);
  assert.equal(paid.scores?.[1]?.cp, 0);
});

test('Sustained by Agony restores a wounded daemon or returns Daemonettes after an Emperor’s Children kill', () => {
  const state = lethalFixture('Carnival of Excess', ['EMPEROR’S CHILDREN', 'INFANTRY']);
  state.phase = 4;
  const [source] = state.models!;
  const keywords = ['LEGIONS OF EXCESS'];
  const ally = { ...source, id: '1-1-0-0', unit: 'Fiend', wounds: 1, maxWounds: 5, keywords, position: { x: 22, y: 22 } };
  state.models!.push(ally);
  state.armies![1]!.push({ name: ally.unit, models: [{ ...shooter, keywords }] });
  const use = { type: 'useSustainedByAgony' as const, unit: '1-0', target: ally.id };
  assert.throws(() => applyAction(state, [], 1, use), /Sustained by Agony/);
  state.rosterStratagemEffects = { 'Carnival kill phase:1-0': movementPhaseKey(state) };
  const healed = applyAction(state, [], 1, use).state;
  assert.equal(healed.models?.find(model => model.id === ally.id)?.wounds, 4);
  const daemonettes = structuredClone(state);
  const live = daemonettes.models!.find(model => model.id === ally.id)!;
  daemonettes.armies![1]![1].models[0].keywords.push('DAEMONETTES');
  daemonettes.armies![1]![1].models[0].count = 6;
  live.keywords!.push('DAEMONETTES');
  for (let index = 1; index <= 5; index++) daemonettes.models!.push({ ...live, id: '1-1-0-' + index, wounds: 0, position: null });
  const resurrect = withRecordedMatchRandom([2], () => applyAction(daemonettes, [], 1, use)).state;
  assert.equal(resurrect.reanimation?.queue[0].remaining, 4);
  assert.equal(resurrect.reanimation?.queue[0].fullModels, true);
});

for (const retreat of [true, false]) test((retreat ? 'Cut Down the Weak' : 'Ecstatic Slaughter') + ' completes a charge outside the Charge phase', () => {
  const rule = retreat ? 'Cut Down the Weak' : 'Ecstatic Slaughter';
  const state = lethalFixture(retreat ? 'Peerless Bladesmen' : 'Carnival of Excess', ['EMPEROR’S CHILDREN', 'INFANTRY']);
  state.phase = retreat ? 1 : 4;
  state.active = 2;
  state.scores![1]!.cp = retreat ? 2 : 1;
  const [charger, target] = state.models!;
  target.position = { x: 25, y: 20 };
  if (retreat) state.fallBacks = { '2-0': { turn: cpTurn(state), mode: 'ordered', moved: true } };
  else {
    state.models!.push({ ...charger, id: '1-1-0-0', position: { x: 19, y: 23 }, keywords: ['LEGIONS OF EXCESS'] });
    state.armies![1]!.push({ name: 'Daemonettes', models: [{ ...shooter, keywords: ['LEGIONS OF EXCESS'] }] });
  }
  state.outOfPhaseCharge = { owner: 1, rule, trigger: retreat ? '2-0' : '1-1' };
  const use = { type: 'resolveOutOfPhaseCharge' as const, unit: '1-0', targets: ['2-0'] };
  const rolled = withRecordedMatchRandom([6, 6], () => applyAction(state, [], 1, use)).state;
  assert.equal(rolled.scores?.[1]?.cp, 0);
  assert.equal(rolled.pending?.type === 'transition' && rolled.pending.reaction, 1);
  const moved = applyAction(rolled, [], 1, { type: 'reformUnit', id: charger.id,
    moves: [{ id: charger.id, position: { x: 23.5, y: 20 } }] }).state;
  assert.equal(moved.charges?.['1-0']?.successful, true);
  const done = applyAction(moved, [], 1, { type: 'finishReaction' }).state;
  assert.equal(done.phase, state.phase);
  assert.equal(done.pending, null);
  assert.equal(done.outOfPhaseCharge, undefined);
});

test('Eager for the Kill gives two Wych units a fixed six-inch Advance at the beginning of Movement', () => {
  const rule = 'Eager for the Kill';
  const keywords = ['DRUKHARI', 'WYCHES'];
  const state = lethalFixture('Realspace Raiders', keywords);
  state.phase = 1;
  const [source] = state.models!;
  state.armies![1]!.push({ name: 'Wyches', models: [{ ...shooter, keywords }] });
  state.models!.push({ ...source, id: '1-1-0-0', position: { x: 20, y: 23 } });
  const use = { type: 'useRosterStratagem', rule, units: ['1-0', '1-1'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), /Eager for the Kill/);
  state.phaseOpening = movementPhaseKey(state);
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(fixedAdvance(paid, source.id)?.distance, 6);
  assert.equal(fixedAdvance(paid, '1-1-0-0')?.distance, 6);
  assert.equal(fixedAdvance({ ...paid, phase: 2 }, source.id), undefined);
});

test('Preternatural Agility preserves model crossing into Charge and ignores move penalties only in its activation phase', () => {
  const rule = 'Preternatural Agility';
  const state = lethalFixture('Spectacle of Spite', ['DRUKHARI', 'WYCH CULT']);
  state.phase = 1;
  const [source] = state.models!;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  state.tanglestrikeEffects = { '1-0': 99 };
  assert.ok(movementCharacteristic(state, source) < source.movement);
  assert.throws(() => applyAction(state, [], 1, use), /Preternatural Agility/);
  state.phaseOpening = movementPhaseKey(state);
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(movementCharacteristic(paid, source), source.movement);
  assert.equal(unrestrictedModelMovement(paid, source, 'move')?.modelsOnly, true);
  assert.equal(unrestrictedModelMovement({ ...paid, phase: 3 }, source, 'charge')?.modelsOnly, true);
  assert.equal(unrestrictedModelMovement({ ...paid, phase: 3, active: 2 }, source, 'charge'), undefined);
});

test('Staged Death offers to return a destroyed Harlequin character at half wounds at phase end', () => {
  const state = lethalFixture('Ghosts of the Webway', ['HARLEQUINS', 'CHARACTER'], 'Shadowseer');
  const [source] = state.models!;
  source.wounds = source.maxWounds = 5;
  state.armies![1]![0].models[0].wounds = 5;
  const killed = applyAction(state, [], 1, { type: 'setWounds', id: source.id, wounds: 0 }).state;
  assert.equal(killed.stagedDeaths?.[0]?.id, source.id);
  const paid = applyAction(killed, [], 1, { type: 'resolveStagedDeath', id: source.id, accept: true }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  const pending = applyAction(paid, [], 1, { type: 'request' }).state;
  const confirmed = applyAction(pending, [], 1, { type: 'approve' }).state;
  const ready = applyAction(confirmed, [], 2, { type: 'approve' }).state;
  assert.equal(ready.willOfIron?.[0]?.wounds, 3);
  const placed = applyAction(ready, [], 1, { type: 'placeWillOfIron', id: source.id, position: ready.willOfIron?.[0]?.nearest }).state;
  assert.equal(placed.models?.[0].wounds, 3);
});

test('Bloody Dance opens at the end of enemy Charge and may charge two enemies within six inches', () => {
  const state = lethalFixture('Ghosts of the Webway', ['HARLEQUINS', 'INFANTRY']);
  state.phase = 3;
  state.active = 2;
  const [, enemy] = state.models!;
  enemy.position = { x: 25, y: 20 };
  state.models!.push({ ...enemy, id: '2-1-0-0', position: { x: 25, y: 23 } });
  state.armies![2]!.push({ name: 'Enemy B', models: [shooter] });
  const offered = applyAction(state, [], 2, { type: 'request' }).state;
  assert.equal(offered.outOfPhaseCharge?.rule, 'Bloody Dance');
  const rolled = withRecordedMatchRandom([6, 6], () => applyAction(offered, [], 1, { type: 'resolveOutOfPhaseCharge',
    unit: '1-0', targets: ['2-0', '2-1'] })).state;
  assert.deepEqual(rolled.charges?.['1-0']?.targets, ['2-0', '2-1']);
  assert.equal(rolled.scores?.[1]?.cp, 0);
});

test('Postmortality spends Pain tokens to restore a destroyed independent Haemonculus at phase end', () => {
  const state = lethalFixture('Covenite Coterie', ['DRUKHARI', 'HAEMONCULUS', 'CHARACTER'], 'Haemonculus');
  const [source] = state.models!;
  source.wounds = source.maxWounds = 4;
  state.armies![1]![0].models[0].wounds = 4;
  state.painTokens = { 1: 2 };
  const killed = applyAction(state, [], 1, { type: 'setWounds', id: source.id, wounds: 0 }).state;
  const use = { type: 'resolvePostmortality' as const, id: source.id, tokens: 2 };
  assert.equal(killed.postmortality?.[0]?.id, source.id);
  assert.throws(() => applyAction(killed, [], 1, { ...use, tokens: 3 }), /Postmortality/);
  const paid = applyAction(killed, [], 1, use).state;
  assert.equal(paid.painTokens?.[1], 0);
  assert.equal(paid.scores?.[1]?.cp, 0);
  const pending = applyAction(paid, [], 1, { type: 'request' }).state;
  const approved = applyAction(pending, [], 1, { type: 'approve' }).state;
  const ready = applyAction(approved, [], 2, { type: 'approve' }).state;
  assert.equal(ready.willOfIron?.[0]?.wounds, 2);
  const restored = applyAction(ready, [], 1, { type: 'placeWillOfIron', id: source.id, position: ready.willOfIron?.[0]?.nearest }).state;
  assert.equal(restored.models?.find(model => model.id === '1-1-0-0')?.wounds, 2);
});

test('A Challenge Met can choose multiple retreating units within maximum charge range', () => {
  const state = lethalFixture('Spectacle of Spite', ['DRUKHARI', 'WYCH CULT']);
  state.active = 2;
  state.phase = 1;
  state.scores![1]!.cp = 2;
  const [source, enemy] = state.models!;
  enemy.position = { x: 25, y: 20 };
  state.models!.push({ ...enemy, id: '2-1-0-0', position: { x: 30, y: 20 } });
  state.armies![2]!.push({ name: 'Second enemy', models: [shooter] });
  state.fallBacks = { '2-0': { turn: cpTurn(state), mode: 'ordered', moved: true } };
  state.outOfPhaseCharge = { owner: 1, rule: 'A Challenge Met', trigger: '2-0' };
  const use = { type: 'resolveOutOfPhaseCharge' as const, unit: '1-0', targets: ['2-0', '2-1'] };
  assert.throws(() => applyAction(state, [], 1, use), /A Challenge Met/);
  state.fallBacks['2-1'] = state.fallBacks['2-0'];
  const rolled = withRecordedMatchRandom([6, 6], () => applyAction(state, [], 1, use)).state;
  assert.deepEqual(rolled.charges?.['1-0']?.targets, ['2-0', '2-1']);
  assert.equal(rolled.scores?.[1]?.cp, 0);
  assert.equal(rolled.models![0].id, source.id);
});

test('Fool’s Flight requires a nearby retreat and permits multiple other retreating targets', () => {
  const rule = 'Fool’s Flight';
  const state = lethalFixture('Blood Legion', ['LEGIONES DAEMONICA', 'KHORNE']);
  state.active = 2;
  state.phase = 1;
  state.scores![1]!.cp = 2;
  const [source, enemy] = state.models!;
  enemy.position = { x: 25, y: 20 };
  state.models!.push({ ...enemy, id: '2-1-0-0', position: { x: 30, y: 20 } });
  state.armies![2]!.push({ name: 'Second enemy', models: [shooter] });
  state.fallBacks = { '2-0': { turn: cpTurn(state), mode: 'ordered', moved: true } };
  state.outOfPhaseCharge = { owner: 1, rule, trigger: '2-0' };
  const use = { type: 'resolveOutOfPhaseCharge', unit: '1-0', targets: ['2-0', '2-1'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), /Flight/);
  state.fallBacks['2-1'] = state.fallBacks['2-0'];
  const rolled = withRecordedMatchRandom([6, 6], () => applyAction(state, [], 1, use)).state;
  assert.deepEqual(rolled.charges?.['1-0']?.targets, ['2-0', '2-1']);
  assert.equal(rolled.charges?.['1-0']?.countercharge, 'foolsFlight');
  assert.equal(rolled.scores?.[1]?.cp, 0);
  assert.equal(rolled.models![0].id, source.id);
});

test('Unnatural Aggression offers an end-of-charge reaction only into nearby units', () => {
  const rule = 'Unnatural Aggression';
  const state = lethalFixture('Cursed Legion', ['NECRONS', 'INFANTRY']);
  state.active = 2;
  state.phase = 3;
  state.scores![1]!.cp = 2;
  state.models![1].position = { x: 25, y: 20 };
  const offered = applyAction(state, [], 2, { type: 'request' }).state;
  assert.equal(offered.outOfPhaseCharge?.rule, rule);
  const action = { type: 'resolveOutOfPhaseCharge', unit: '1-0', targets: ['2-0'] } satisfies Parameters<typeof applyAction>[3];
  const result = withRecordedMatchRandom([6, 6], () => applyAction(offered, [], 1, action)).state;
  assert.equal(result.charges?.['1-0']?.countercharge, 'unnaturalAggression');
  assert.equal(result.scores?.[1]?.cp, 0);
  state.models![0].keywords!.push('VEHICLE');
  assert.equal(applyAction(state, [], 2, { type: 'request' }).state.outOfPhaseCharge, undefined);
});

test('Selfless Service caps the resulting charge move at six inches', () => {
  const state = lethalFixture('Emissaries Imperatus', ['ADEPTUS CUSTODES', 'INFANTRY']);
  state.active = 2;
  state.phase = 3;
  state.models![1].position = { x: 25, y: 20 };
  const offered = applyAction(state, [], 2, { type: 'request' }).state;
  assert.equal(offered.outOfPhaseCharge?.rule, 'Selfless Service');
  const result = withRecordedMatchRandom([6, 6], () => applyAction(offered, [], 1,
    { type: 'resolveOutOfPhaseCharge', unit: '1-0', targets: ['2-0'] })).state;
  assert.equal(result.charges?.['1-0']?.countercharge, 'selflessService');
  assert.equal(result.charges?.['1-0']?.failed, undefined);
  assert.equal(result.scores?.[1]?.cp, 0);
});

test('Unleash the Lions separates surviving Terminators into independent one-model units', () => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Lions of the Emperor'], roster: [
    { name: 'Terminators', models: [{ ...shooter, count: 3, keywords: ['ADEPTUS CUSTODES', 'TERMINATOR'] }] },
  ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0,
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    models: own.models?.map((model, index) => ({ ...model, wounds: index === 0 ? 0 : model.wounds,
      position: index === 0 ? null : { x: 20 + index * 2, y: 20 } })) };
  const split = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Unleash the Lions', units: ['1-0'] }).state;
  assert.deepEqual(split.models?.map(model => model.id), ['1-0-0-0', '1-1-0-0']);
  assert.deepEqual(split.models?.map(model => model.position?.x), [22, 24]);
  assert.deepEqual(split.armies?.[1]?.map(unit => unit.models[0].count), [1, 1]);
  assert.equal(split.splitCasualties?.length, 1);
  assert.equal(split.scores?.[1]?.cp, 0);
});

test('Gilded Champion renews an expended Custodes Character ability once after its original phase', () => {
  const ability = 'Archeotech Teleport‑shunter (Once per battle, per unit)';
  const state = lethalFixture('Auric Champions', ['ADEPTUS CUSTODES', 'CHARACTER', 'TERMINATOR']);
  state.phase = 1;
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  state.armies![1]![0].models[0].rules = [ability, 'Deep Strike'];
  const id = state.models![0].id;
  const action = { type: 'returnToReserves', id, mode: 'reserve', source: { kind: 'datasheet', rule: ability } } as const;
  const used = applyAction(state, [], 1, action).state;
  const accept = { type: 'resolveGildedChampion', id, ability, accept: true } as const;
  assert.throws(() => applyAction(state, [], 1, accept), /Gilded Champion/);
  const renewed = applyAction(used, [], 1, accept).state;
  assert.equal(renewed.scores?.[1]?.cp, 0);
  renewed.models![0].position = { x: 16, y: 20 };
  assert.throws(() => applyAction(renewed, [], 1, action), /недоступна/);
  renewed.round = 2;
  const repeated = applyAction(renewed, [], 1, action).state;
  assert.equal(repeated.models?.[0].position, null);
  repeated.models![0].position = { x: 16, y: 20 };
  repeated.round = 3;
  assert.throws(() => applyAction(repeated, [], 1, action), /недоступна/);
});

test('Shield of Honour gives an engaged enemy −1 on both Hit and Wound against a different unit', () => {
  const state = lethalFixture('Guardians of the Throne', ['ADEPTUS CUSTODES', 'INFANTRY']);
  state.phase = 4;
  state.active = 2;
  state.phaseOpening = '1:2:4';
  const [guardian, foe] = state.models!;
  foe.position = { x: 21.5, y: 20 };
  const bodyguard = { ...guardian, id: '1-1-0-0', position: { x: 23, y: 20 } };
  state.models!.push(bodyguard);
  state.armies![1]!.push({ name: 'Second squad', models: [structuredClone(shooter)] });
  state.armies![2]![0].models[0].weapons![0].range = null;
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Shield of Honour', units: ['1-0'] }).state;
  paid.fightMovement = { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const report = (target: string) => {
    const shot = applyAction(paid, [], 2, { type: 'proposeShot', mode: 'melee', attacker: foe.id, target, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 1], () => applyAction(shot, [], 1, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  };
  const protectedUnit = report(guardian.id);
  const otherUnit = report(bodyguard.id);
  assert.ok(otherUnit && protectedUnit?.hit.threshold !== undefined && protectedUnit.wound.threshold !== undefined);
  assert.equal(otherUnit.hit.threshold, protectedUnit.hit.threshold + 1);
  assert.equal(otherUnit.wound.threshold, protectedUnit.wound.threshold + 1);
});

function lethalFixture(detachment: string, keywords: string[], unit = 'Rangers'): Snapshot {
  const forgepact = detachment === 'Questor Forgepact' && keywords.includes('ADEPTUS MECHANICUS');
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    ...(forgepact ? { armyFaction: 'Imperial Knights' } : {}),
    roster: [{ name: forgepact ? 'Skitarii Rangers' : unit, models: [{ ...structuredClone(shooter), keywords }] },
      ...(forgepact ? [{ name: 'Knight Errant', models: [{ ...structuredClone(enemy), keywords: ['IMPERIAL KNIGHTS', 'VEHICLE'] }] }] : [])] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Tank', models: [structuredClone(enemy)] }] }).state;
  const models = ready.models?.filter(model => !forgepact || !model.id.startsWith('1-1-'));
  return { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: models?.map((model, index) => ({ ...model, position: { x: 20 + index * 10, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
}

test('Marshal the Defence grants two unmoved Knights +3 Move only during the Movement phase', () => {
  const state = lethalFixture('Gate Warden Lance', ['IMPERIAL KNIGHTS']);
  state.phase = 1;
  const knight = state.models![0];
  state.armies![1]!.push(structuredClone(state.armies![1]![0]));
  const partner = { ...knight, id: '1-1-0-0', position: { x: 28, y: 21 } };
  state.models!.push(partner);
  const action = { type: 'useRosterStratagem' as const, rule: 'Marshal the Defence' as const, units: ['1-0', '1-1'] };
  const paid = applyAction(state, [], 1, action).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(movementCharacteristic(paid, knight), knight.movement + 3);
  assert.equal(movementCharacteristic(paid, partner), partner.movement + 3);
  assert.equal(movementCharacteristic({ ...paid, phase: 2 }, partner), partner.movement);
});

test('Ground-shaking Strides grants the selected Dominus +2 Move and expires in Shooting', () => {
  const rule = 'Ground-shaking Strides';
  const state = lethalFixture('Dominus Foebreakers', ['IMPERIAL KNIGHTS', 'DOMINUS']);
  state.phase = 1;
  const [knight] = state.models!;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(movementCharacteristic(paid, knight), knight.movement + 2);
  assert.equal(movementCharacteristic({ ...paid, phase: 2 }, knight), knight.movement);
  knight.movedOnTurn = cpTurn(state);
  assert.equal(rosterStratagemTargets(state, 1, rule).length, 0);
});

test('Neural Lash clears a nearby shocked Armiger during either Command phase', () => {
  const rule = 'Neural Lash';
  const state = lethalFixture('Throne-bonded Outriders', ['IMPERIAL KNIGHTS', 'TITANIC']);
  state.phase = 0;
  state.active = 2;
  const armiger = { ...state.models![0], id: '1-1-0-0', unit: 'Armiger', position: { x: 26, y: 20 }, keywords: ['ARMIGER'] };
  state.armies![1]!.push({ name: armiger.unit, models: [{ ...shooter, keywords: ['ARMIGER'] }] });
  state.models!.push(armiger);
  const use = { type: 'useRosterStratagem', rule, units: ['1-0', '1-1'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use));
  const shocked = { ...armiger, battleShocked: true };
  state.models![2] = shocked;
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.models?.find(model => model.id === armiger.id)?.battleShocked, false);
});

test('Honoured to Serve lets an Armiger start an action after shooting', () => {
  const rule = 'Honoured to Serve';
  const state = lethalFixture('Throne-bonded Outriders', ['IMPERIAL KNIGHTS', 'ARMIGER']);
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, action));
  state.shootingCompletionStratagemWindow = { unit: '1-0', phase: movementPhaseKey(state) };
  const paid = applyAction(state, [], 1, action).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(rosterStratagemActive(paid, rule, '1-0', true), true);
  assert.equal(unitActionPermissions(paid, '1-0').shooting, true);
  assert.equal(paid.shootingCompletionStratagemWindow, undefined);
});

test('Helm Conditioning pays for a Bondsman target outside 12 inches and within 18', () => {
  const state = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Throne-bonded Outriders'], roster: [
    { name: 'Knight Errant', models: [{ ...shooter, keywords: ['IMPERIAL KNIGHTS'], rules: ['Errant’s Duty'] }] },
    { name: 'Armiger', models: [{ ...shooter, keywords: ['IMPERIAL KNIGHTS', 'ARMIGER'] }] },
  ] }).state;
  Object.assign(state, { firstPlayer: 1, active: 1, phase: 0, round: 1, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } });
  const [source, armiger] = state.models!;
  source.position = { x: 10, y: 20 };
  armiger.position = { x: 26, y: 20 };
  const action = { type: 'assignBondsman', id: source.id, target: armiger.id } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, action));
  const paid = applyAction(state, [], 1, { ...action, helmConditioning: true }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.bondsmanGrants?.[armiger.id].source, source.id);
  armiger.position = { x: 32, y: 20 };
  assert.throws(() => applyAction(state, [], 1, { ...action, helmConditioning: true }));
});

for (const [detachment, cp, fixed] of [['Valourstrike Lance', 2, false], ['Freeblade Company', 1, true]] as const) {
  test('Full Tilt uses the correct cost and advance for ' + detachment, () => {
    const state = lethalFixture(detachment, ['IMPERIAL KNIGHTS', 'ARMIGER']);
    state.phase = 1;
    state.scores![1]!.cp = cp;
    const [knight] = state.models!;
    const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Full Tilt', units: ['1-0'] }).state;
    assert.equal(paid.scores?.[1]?.cp, 0);
    assert.equal(movementCharacteristic(paid, knight), knight.movement + (fixed ? 0 : 2));
    const advanced = withRecordedMatchRandom([4], () => applyAction(paid, [], 1, { type: 'rollAdvance', id: knight.id }), true).state;
    assert.equal(snapshot.parse(advanced).advances?.['1-0']?.roll, fixed ? 9 : 4);
    assert.equal(advanced.advances?.['1-0']?.bonus, fixed ? undefined : 2);
  });
}

test('Fortress of Intimidation tests the charging unit at minus one and resumes its charge', () => {
  const rule = 'Fortress of Intimidation';
  const state = lethalFixture('Gate Warden Lance', ['IMPERIAL KNIGHTS', 'TITANIC']);
  state.active = 2;
  state.phase = 3;
  state.phaseOpening = movementPhaseKey(state);
  state.knightFoundations = { 1: [0, 1] };
  state.layout = { id: 'line', name: 'Defensive line', terrain: [], objectives: [
    { name: 'West', marker: { x: 16, y: 20 } }, { name: 'East', marker: { x: 26, y: 20 } },
  ] };
  const [, charger] = state.models!;
  charger.position = { x: 25, y: 20 };
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  const { state: resolved, label } = withRecordedMatchRandom([3, 4, 4, 4], () =>
    applyAction(paid, [], 2, { type: 'rollCharge', id: charger.id, targets: ['1-0'] }), true);
  assert.match(label, /Fortress of Intimidation.*[−-]1/);
  assert.equal(resolved.models?.find(model => model.id === charger.id)?.battleShocked, true);
  assert.equal(resolved.pendingChargeDeclaration, undefined);
  assert.ok(resolved.charges?.['2-0']?.dice);
});

test('In the Shadow of Giants preserves action eligibility when Adeptus Mechanicus declares Advance', () => {
  const rule = 'In the Shadow of Giants';
  const state = lethalFixture('Questor Forgepact', ['ADEPTUS MECHANICUS']);
  state.phase = 1;
  const id = state.models![0].id;
  const declared = applyAction(state, [], 1, { type: 'rollAdvance', id }).state;
  assert.equal(declared.pendingAdvanceRoll?.id, id);
  const paid = withRecordedMatchRandom([4], () => applyAction(declared, [], 1,
    { type: 'useRosterStratagem', rule, units: ['1-0'] }), true).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.pendingAdvanceRoll, undefined);
  const shooting = { ...paid, phase: 2 };
  assert.equal(unitActionPermissions(shooting, id).advanced, true);
  assert.equal(unitActionPermissions(shooting, id).shooting, false);
});

for (const [rule, phase] of [['Virtue of Courage', 4], ['Exemplar’s Wisdom', 2], ['Thin Their Ranks', 2],
  ['Mantle of the Mentor', 2], ['Squires of the Hunt', 4]] as const) {
  test(rule + ' selects only active Bondsman recipients and applies only to the chosen Armigers', () => {
    const state = lethalFixture('Spearhead-at-Arms', ['IMPERIAL KNIGHTS', 'TITANIC']);
    const [knight, enemy] = state.models!;
    const first = { ...knight, id: '1-1-0-0', unit: 'First Armiger', keywords: ['IMPERIAL KNIGHTS', 'ARMIGER'], position: { x: 6, y: 20 } };
    const second = { ...first, id: '1-2-0-0', unit: 'Other Armiger', position: { x: 16, y: 20 } };
    state.models!.push(first, second);
    for (const model of [first, second]) state.armies![1]!.push({ name: model.unit, models: [{ ...shooter, keywords: model.keywords }] });
    state.phase = phase;
    state.active = rule === 'Squires of the Hunt' ? 2 : 1;
    state.phaseOpening = rule === 'Exemplar’s Wisdom' ? undefined : movementPhaseKey(state);
    state.bondsmanGrants = { [first.id]: { rule: 'Errant’s Duty', source: knight.id, turn: 2 },
      [second.id]: { rule: 'Errant’s Duty', source: '1-3-0-0', turn: 2 } };
    if (rule === 'Squires of the Hunt') {
      state.setup = { sideWinner: 1, defender: 1, ready: [1, 2] };
      state.pending = { type: 'transition', approvals: [], reaction: null };
    }
    if (rule === 'Exemplar’s Wisdom') state.shootingCompletionStratagemWindow = { unit: '1-0', phase: movementPhaseKey(state), hits: ['2-0'] };
    if (rule === 'Mantle of the Mentor') state.fallBacks = {
      '1-1': { turn: cpTurn(state), mode: 'ordered', moved: true }, '1-2': { turn: cpTurn(state), mode: 'ordered', moved: true },
    };
    const enemyTarget = rule === 'Virtue of Courage' || rule === 'Exemplar’s Wisdom' ? '2-0' : undefined;
    const use = { type: 'useRosterStratagem', rule, units: ['1-0'], beneficiaries: ['1-1'], enemyTarget } satisfies Parameters<typeof applyAction>[3];
    assert.throws(() => applyAction(state, [], 1, { ...use, beneficiaries: ['1-2'] }));
    assert.throws(() => applyAction(state, [], 1, { ...use, beneficiaries: undefined }));
    const paid = applyAction(state, [], 1, use).state;
    assert.equal(paid.scores?.[1]?.cp, 0);
    assert.equal(rosterStratagemActive(paid, rule, knight.id), false);
    assert.equal(rosterStratagemActive(paid, rule, second.id), false);
    if (rule === 'Squires of the Hunt') {
      assert.deepEqual(paid.setup?.formations?.[1].reserves, [1]);
      assert.equal(paid.models?.find(model => model.id === first.id)?.position, null);
    } else {
      assert.equal(rosterStratagemActive(paid, rule, first.id), true);
      if (rule === 'Thin Their Ranks') assert.equal(attackBoostWeaponGrant(paid, first, false)?.rapidFire, 1);
      if (rule === 'Mantle of the Mentor') {
        assert.equal(canShootAfterRetreat(paid, first), true);
        assert.equal(canShootAfterRetreat(paid, second), false);
      }
      if (enemyTarget) {
        assert.equal(paid.rosterStratagemEffects?.['Attack boost enemy:1-1'], '2-0');
        const bonuses = attackBoostRollEffects(paid, first, [enemy], shooter.weapons![0]);
        if (rule === 'Virtue of Courage') assert.equal(bonuses?.hitBonus, true);
        else assert.equal(bonuses?.apBonus, true);
      }
    }
  });
}

test('Enemies Without Number replaces a freshly completed Contract with an eligible target', () => {
  const state = lethalFixture('Kabalite Cartel', ['DRUKHARI', 'ARCHON', 'WARLORD'], 'Archon');
  state.phase = 0;
  state.murderousAgenda = { 1: { mode: 'Sow Fear and Terror', target: '2-1', completed: true } };
  const [archon, tank] = state.models!;
  tank.keywords = ['VEHICLE'];
  const use = { type: 'selectMurderousAgenda', mode: 'Show of Strength', target: '2-0', replacement: true } as const;
  assert.throws(() => applyAction(state, [], 1, use));
  state.rosterStratagemEffects = { 'Completed Contract:1': movementPhaseKey(state) };
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.deepEqual(paid.murderousAgenda?.[1], { mode: 'Show of Strength', target: '2-0' });
  assert.equal(paid.models?.find(model => model.id === archon.id)?.wounds, archon.wounds);
});

test('Scintillating Tempo opens after an Advance declaration and shields the unit for the rest of that turn', () => {
  const state = lethalFixture('Reaper’s Wager', ['DRUKHARI', 'WYCH CULT']);
  state.phase = 1;
  const use = { type: 'useRosterStratagem', rule: 'Scintillating Tempo', units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), /Scintillating Tempo/);
  const advanced = withRecordedMatchRandom([4], () => applyAction(state, [], 1, { type: 'rollAdvance', id: '1-0-0-0' })).state;
  assert.equal(advanced.scintillatingTempoWindow?.owner, 1);
  assert.throws(() => applyAction(advanced, [], 1, { type: 'request' }), /Scintillating Tempo/);
  const protectedState = applyAction(advanced, [], 1, use).state;
  assert.equal(protectedState.scintillatingTempoWindow, undefined);
  assert.equal(protectedState.scores?.[1]?.cp, 0);
  assert.deepEqual(protectedState.overwatchBlock?.['1-0'], { rule: 'Scintillating Tempo', owner: 1, turn: cpTurn(state) });
});

test('Touch of the Arkifane enables both pact abilities before selection for this phase only', () => {
  const state = lethalFixture('Cult of the Arkifane', ['HERETIC ASTARTES', 'INFANTRY']);
  state.armies![1]![0].models[0].rules = ['Dark Pacts'];
  state.armies![1]![0].models[0].leadership = 6;
  state.armyFactions = { 1: 'Heretic Astartes' };
  const id = state.models![0].id;
  const use = { type: 'useRosterStratagem', rule: 'Touch of the Arkifane', units: ['1-0'] } as const;
  const declare = () => applyAction(state, [], 1, { ...use, units: [...use.units] }).state;
  assert.equal(darkPactOptions(state, 1, id, false)?.both, false);
  const active = declare();
  assert.equal(darkPactOptions(active, 1, id, false)?.both, true);
  assert.equal(darkPactOptions({ ...active, round: 2 }, 1, id, false)?.both, false);
  const selected: Snapshot = { ...state, shootingSelection: { unit: '1-0', phase: '1:1:2' } };
  assert.throws(() => applyAction(selected, [], 1, { ...use, units: [...use.units] }), /Touch of the Arkifane/);
  state.models![0].keywords!.push('DAMNED');
  assert.throws(declare, /Touch of the Arkifane/);
});

test('Daemonic Possession grants the effective DAEMON keyword permanently to a non-daemon vehicle', () => {
  const state = lethalFixture('Soulforged Warpack', ['HERETIC ASTARTES', 'VEHICLE']);
  const use = { type: 'useRosterStratagem' as const, rule: 'Daemonic Possession' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), /Daemonic Possession/);
  const active = applyAction({ ...state, phase: 0 }, [], 1, use).state;
  const model = active.models![0];
  assert.ok(model.keywords?.includes('DAEMON'));
  assert.ok(boardModelProfile({ ...active, round: 3, phase: 2 }, model)?.keywords.includes('DAEMON'));
  assert.equal(active.scores?.[1]?.cp, 0);
  state.models![0].keywords!.push('DAEMON');
  assert.throws(() => applyAction({ ...state, phase: 0 }, [], 1, use), /Daemonic Possession/);
});

test('Ruination’s Bounty grants both ranged abilities only when selected Havocs or Obliterators make a Dark Pact', () => {
  const rule = 'Ruination’s Bounty';
  for (const keyword of ['HAVOCS', 'OBLITERATORS', 'INFANTRY']) {
    const state = lethalFixture('Devotees of Destruction', ['HERETIC ASTARTES', keyword]);
    const [source, target] = state.models!;
    const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
    assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    if (keyword === 'INFANTRY') {
      const selected: Snapshot = { ...state, shootingSelection: { unit: '1-0', phase: '1:1:2' } };
      assert.throws(() => applyAction(selected, [], 1, use), new RegExp(rule));
      continue;
    }
    const selected = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
    const paid = applyAction(selected, [], 1, use).state;
    assert.equal(attackBoostWeaponGrant(paid, source, false, [target]), undefined);
    paid.darkPacts = { '1-0': { phase: '1:1:2', mode: 'lethal', both: false, unholy: false } };
    assert.deepEqual(attackBoostWeaponGrant(paid, source, false, [target]), { lethalHits: true, sustainedHits: 1 });
    assert.equal(attackBoostWeaponGrant(paid, source, true, [target]), undefined);
    assert.equal(paid.scores?.[1]?.cp, 0);
  }
});

test('Devotees Undying Hatred penalizes only stronger shooting and does not grant fight-on-death', () => {
  const rule = 'Undying Hatred';
  const state = lethalFixture('Devotees of Destruction', ['HERETIC ASTARTES', 'HAVOCS']);
  state.active = 2;
  const [source, attacker] = state.models!;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  const shot = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: source.id, weapon: 0 }).state;
  const paid = applyAction(shot, [], 1, use).state;
  const resolve = (toughness: number, protectedState = paid) => {
    const prepared = structuredClone(protectedState);
    prepared.armies![1]![0].models[0].toughness = toughness;
    return withRecordedMatchRandom([6, 4, 1], () => applyAction(prepared, [], 1, { type: 'approve' })).state;
  };
  assert.equal(resolve(3).lastShot?.dicePools?.[0]?.wound.threshold, 4);
  assert.equal(resolve(3, shot).lastShot?.dicePools?.[0]?.wound.threshold, 3);
  assert.equal(resolve(4).lastShot?.dicePools?.[0]?.wound.threshold, 4);
  assert.equal(resolve(4, shot).lastShot?.dicePools?.[0]?.wound.threshold, 4);
  assert.equal(paid.fightOnDeath, undefined);
  assert.equal(paid.scores?.[1]?.cp, 0);
});

test('Detonator lets an eligible enemy Character force Deadly Demise and leaves the damage die to its owner', () => {
  const state = lethalFixture('Deceptors', ['HERETIC ASTARTES', 'CHARACTER']);
  const [source, destroyed] = state.models!;
  source.wounds = source.maxWounds = 5;
  destroyed.position = { x: 25, y: 20 };
  destroyed.wounds = 0;
  state.armies![2]![0].models[0].rules = ['Deadly Demise D3'];
  state.deadlyDemise = [destroyed.id];
  const resolve = { type: 'resolveDeadlyDemise', id: destroyed.id } as const;
  assert.throws(() => applyAction(state, [], 2, resolve), /Detonator/);
  assert.throws(() => applyAction(state, [], 2, { ...resolve, detonator: '1-0' }), /Detonator/);
  const paid = applyAction(state, [], 1, { ...resolve, detonator: '1-0' }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  const detonated = withRecordedMatchRandom([4], () => applyAction(paid, [], 2, resolve));
  assert.match(detonated.label, /автоматически.*Detonator.*D3: 2/);
  assert.equal(detonated.state.models?.[0].wounds, 3);
  const skipped = applyAction(state, [], 1, { ...resolve, detonator: 'skip' }).state;
  assert.equal(skipped.scores?.[1]?.cp, 1);
  assert.match(withRecordedMatchRandom([1], () => applyAction(skipped, [], 2, resolve)).label, /D6: 1/);
  const titanic = structuredClone(state);
  titanic.models![1].keywords!.push('TITANIC');
  assert.throws(() => applyAction(titanic, [], 1, { ...resolve, detonator: '1-0' }), /Detonator/);
});

test('Diabolic Regeneration returns D3 Battleline models or one other model, excluding Characters', () => {
  const rule = 'Diabolic Regeneration';
  for (const battleline of [false, true]) {
    const state = lethalFixture('Creations of Bile', ['HERETIC ASTARTES', 'INFANTRY', ...(battleline ? ['BATTLELINE'] : [])]);
    const [survivor] = state.models!;
    state.phase = 0;
    survivor.wounds = 1;
    survivor.maxWounds = 2;
    const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
    assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    state.models!.push({ ...survivor, id: '1-0-0-3', position: null, wounds: 0, keywords: ['CHARACTER'] });
    assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    state.models!.push(...[1, 2].map(index => ({ ...survivor, id: '1-0-0-' + index, position: null, wounds: 0 })));
    const used = withRecordedMatchRandom(battleline ? [4] : [], () => applyAction(state, [], 1, use)).state;
    assert.equal(used.reanimation?.queue[0].remaining, battleline ? 2 : 1);
    assert.deepEqual(used.reanimation?.queue[0].eligibleModels, ['1-0-0-1', '1-0-0-2']);
    assert.equal(used.scores?.[1]?.cp, 0);
  }
});

for (const rule of ['Skinshift', 'Death Denied'] as const) test(rule + ' heals one model and offers a full-strength non-Character return only to Tzeentch', () => {
  for (const tzeentch of [false, true]) {
    const state = lethalFixture(commandHealingStratagems[rule].detachment,
      [rule === 'Death Denied' ? 'LEGIONES DAEMONICA' : 'HERETIC ASTARTES', ...(tzeentch ? ['TZEENTCH'] : [])]);
    const [survivor] = state.models!;
    state.phase = 0;
    survivor.wounds = 1;
    survivor.maxWounds = 5;
    const id = survivor.id;
    const use = { type: 'useCommandHealingStratagem', rule, id } as const;
    state.models!.push({ ...survivor, id: '1-0-0-1', position: null, wounds: 0 },
      { ...survivor, id: '1-0-0-2', position: null, wounds: 0, keywords: ['CHARACTER'] });
    const used = applyAction(state, [], 1, use).state;
    assert.equal(used.models?.[0].wounds, 4);
    assert.equal(used.scores?.[1]?.cp, 0);
    assert.deepEqual(used.reanimation?.queue[0].eligibleModels, tzeentch ? ['1-0-0-1'] : undefined);
    if (tzeentch) {
      survivor.wounds = survivor.maxWounds;
      assert.equal(applyAction(state, [], 1, use).state.reanimation?.queue[0].remaining, 1);
    }
  }
});

test('Foetid Resurgence returns up to D3 Battleline models and excludes Characters', () => {
  const rule = 'Foetid Resurgence';
  const state = lethalFixture('Plague Legion', ['LEGIONES DAEMONICA', 'NURGLE', 'BATTLELINE']);
  const [survivor] = state.models!;
  state.phase = 0;
  state.scores![1]!.cp = 2;
  state.models!.push(...[1, 2, 3].map(index => ({ ...survivor, id: '1-0-0-' + index, position: null, wounds: 0 })),
    { ...survivor, id: '1-0-0-4', position: null, wounds: 0, keywords: ['CHARACTER'] });
  const used = withRecordedMatchRandom([4], () => applyAction(state, [], 1,
    { type: 'useCommandHealingStratagem', rule, id: survivor.id })).state;
  assert.equal(used.reanimation?.queue[0].remaining, 2);
  assert.deepEqual(used.reanimation?.queue[0].eligibleModels, ['1-0-0-1', '1-0-0-2', '1-0-0-3']);
  assert.equal(used.scores?.[1]?.cp, 0);
});

test('Hardened Killers applies exactly one Damned unit profile modifier until its next turn', () => {
  const rule = 'Hardened Killers';
  const state = lethalFixture('Huron’s Marauders', ['HERETIC ASTARTES', 'DAMNED']);
  const model = state.models![0];
  const weapon = shooter.weapons![0];
  state.phase = 0;
  const profile = state.armies![1]![0].models[0];
  profile.save = 5;
  profile.weapons = [
    { ...weapon, attacks: 'D3', hit: 4, keywords: ['Rapid Fire 1'] },
    { ...weapon, attacks: 1, hit: 4, keywords: [] },
    { ...weapon, range: null, attacks: 1, hit: 4, keywords: [] },
  ];
  for (const [mode, save, hit, attacks] of [
    ['ballisticSkill', 5, 3, 'D3'], ['rapidFireAttacks', 5, 4, 'D3+1'], ['saveCharacteristic', 4, 4, 'D3'],
  ] as const) {
    const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'], weaponMode: mode }).state;
    for (const turn of [paid, { ...paid, active: 2 as const }]) {
      const effective = boardModelProfile(turn, model);
      assert.equal(effective?.save, save);
      assert.equal(effective?.weapons?.[0].hit, hit);
      assert.equal(effective?.weapons?.[0].attacks, attacks);
      assert.equal(effective?.weapons?.[1].attacks, 1);
      assert.equal(effective?.weapons?.[2].hit, 4);
    }
    const expired = boardModelProfile({ ...paid, round: 2 }, model);
    assert.equal(expired?.save, 5);
    assert.equal(expired?.weapons?.[0].hit, 4);
    assert.equal(expired?.weapons?.[0].attacks, 'D3');
  }
});

for (const [detachment, rule] of [['Renegade Warband', 'Vendetta'], ['Veterans of the Long War', 'Focus of Hatred']] as const)
  test(rule + ' requires an enemy target at Command opening and expires at the next own turn', () => {
    const state = lethalFixture(detachment, ['HERETIC ASTARTES', 'INFANTRY']);
    const choose = { type: 'chooseChaosMarkedEnemy' as const, unit: '2-0' };
    assert.throws(() => applyAction(state, [], 1, choose), /Focus of Hatred/);
    state.phase = 0;
    state.phaseOpening = '1:1:0';
    assert.throws(() => applyAction(state, [], 1, { type: 'request' }), new RegExp(rule));
    assert.throws(() => applyAction(state, [], 1, { ...choose, unit: '1-0' }), /Focus of Hatred/);
    const marked = applyAction(state, [], 1, choose).state;
    const [source, target] = marked.models!;
    assert.equal(chaosMarkedEnemy(marked, 1), '2-0');
    assert.equal(chaosMarkedEnemyReroll({ ...marked, phase: 4, active: 2 }, source, target.id), rule);
    assert.equal(chaosMarkedEnemyReroll(marked, { ...source, keywords: ['HERETIC ASTARTES', 'DAMNED'] }, target.id), undefined);
    assert.equal(chaosMarkedEnemyReroll(marked, source, '2-1-0-0'), undefined);
    assert.equal(chaosMarkedEnemy({ ...marked, round: 2 }, 1), undefined);
  });

test('Bringers of Despair requires engagement with the Focus and enables Fights First this phase', () => {
  const rule = 'Bringers of Despair';
  const state = lethalFixture('Veterans of the Long War', ['HERETIC ASTARTES', 'INFANTRY']);
  state.phase = 4;
  const [source, target] = state.models!;
  state.chaosMarkedTargets = { 1: { unit: '2-0', expires: 4 } };
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  target.position = { x: 21, y: 20 };
  const paid = applyAction(state, [], 1, use).state;
  assert.ok(boardModelProfile(paid, source)?.rules?.includes('Fights First'));
  assert.equal(boardModelProfile({ ...paid, round: 2 }, source)?.rules?.includes('Fights First') ?? false, false);
  state.models![0].keywords!.push('DAMNED');
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
});

test('Endless Ire retargets only after the Focus is destroyed and retains the original expiry', () => {
  const rule = 'Endless Ire';
  const state = lethalFixture('Veterans of the Long War', ['HERETIC ASTARTES', 'CHARACTER']);
  state.scores![1]!.cp = 2;
  const target = state.models![1];
  state.models!.push({ ...target, id: '2-1-0-0', position: { x: 25, y: 20 } });
  state.chaosMarkedTargets = { 1: { unit: '2-0', expires: 4 } };
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], enemyTarget: '2-1' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  state.manualStratagemCasualties = { phase: '1:1:2', models: [{ id: target.id, position: target.position! }] };
  target.wounds = 0;
  target.position = null;
  const paid = applyAction(state, [], 1, use).state;
  assert.deepEqual(paid.chaosMarkedTargets?.[1], { unit: '2-1', expires: 4 });
  assert.equal(paid.scores?.[1]?.cp, 0);
});

test('Debt to the Soul Forge penalises the Dark Pact and telegraphs the conditional Desperate Pledge AP', () => {
  const rule = 'Desperate Pledge';
  const state = lethalFixture('Soulforged Warpack', ['HERETIC ASTARTES', 'DAEMON', 'VEHICLE']);
  const profile = state.armies![1]![0].models[0];
  profile.rules = ['Dark Pacts'];
  profile.leadership = 7;
  const [source, target] = state.models!;
  source.wounds = source.maxWounds = 10;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(attackBoostRollEffects(paid, source, [target], profile.weapons![0]), undefined);
  const pact = { type: 'startManualDarkPact', id: source.id, pact: { mode: 'lethal', contract: true } } as const;
  const contracted = withRecordedMatchRandom([3, 4, 2], () => applyAction(paid, [], 1, pact));
  assert.match(contracted.label, /−1.*провален/);
  assert.equal(contracted.state.models?.[0].wounds, 9);
  assert.equal(contracted.state.darkPacts?.['1-0']?.contract, true);
  assert.equal(attackBoostRollEffects(contracted.state, source, [target], profile.weapons![0])?.apBonus, true);
  const tagged = applyAction(contracted.state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([5, 4, 1], () => applyAction(tagged, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.wound.threshold, 4);
  assert.equal(resolved.lastShot?.dicePools?.[0]?.saves[0]?.ap, -1);
});

test('Glut of Souls counts enemy models destroyed in the fight, healing only on 5+ with a contract', () => {
  const rule = 'Glut of Souls';
  const state = lethalFixture('Soulforged Warpack', ['HERETIC ASTARTES', 'DAEMON', 'VEHICLE']);
  state.phase = 4;
  state.active = 2;
  state.fightMovement = { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const [source, target] = state.models!;
  source.wounds = 2;
  source.maxWounds = 8;
  target.wounds = 1;
  target.position = { x: 21, y: 20 };
  state.armies![1]![0].models[0].weapons![0].range = null;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  const paid = applyAction(state, [], 1, use).state;
  paid.darkPacts = { '1-0': { phase: '1:2:4', mode: 'lethal', both: false, unholy: false, contract: true } };
  paid.fightActivation = { phase: '1:2:4', unit: '1-0' };
  const pending = applyAction(paid, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: target.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([6, 1, 1, 1, 5], () => applyAction(pending, [], 2, { type: 'approve' }));
  assert.equal(resolved.state.models?.[1].wounds, 0);
  assert.equal(resolved.state.models?.[0].wounds, 3);
  assert.match(resolved.label, /Glut of Souls.*5.*восстановлено ран: 1/);
});

test('Desperate Devotion increases normal and advance movement and charge rolls but rules out reserve arrivals', () => {
  const state = lethalFixture('Chaos Cult', ['HERETIC ASTARTES', 'DAMNED']);
  state.armies![1]![0].models[0].rules = ['Dark Pacts'];
  state.armies![1]![0].models[0].leadership = 7;
  const [source, target] = state.models!;
  const pact = { type: 'startDesperatePact', id: source.id } as const;
  assert.throws(() => applyAction(state, [], 1, pact), /Desperate Devotion/);
  state.phase = 1;
  const moved = withRecordedMatchRandom([4, 4], () => applyAction(state, [], 1, pact)).state;
  assert.equal(movementCharacteristic(moved, source), source.movement + 2);
  assert.throws(() => applyAction(moved, [], 1, pact), /Desperate Devotion/);
  const reserved = { ...state, arrivals: { '1-0': { round: 1, active: 1 as const, method: 'reserve' as const, phase: 1 } } };
  assert.throws(() => applyAction(reserved, [], 1, pact), /Desperate Devotion/);
  state.phase = 3;
  target.position = { x: 25, y: 20 };
  const prepared = withRecordedMatchRandom([4, 4], () => applyAction(state, [], 1, pact)).state;
  const charged = withRecordedMatchRandom([2, 2], () => applyAction(prepared, [], 1,
    { type: 'rollCharge', id: source.id, targets: ['2-0'] })).state;
  assert.equal(charged.charges?.['1-0'].bonus, 2);
});

test('Merciless Pursuit opens at the opponent Movement close, charges one nearby retreater and grants no charge bonus', () => {
  const rule = 'Merciless Pursuit';
  const state = lethalFixture('Dread Talons', ['HERETIC ASTARTES', 'INFANTRY']);
  state.phase = 1;
  state.active = 2;
  const [source, target] = state.models!;
  target.position = { x: 25, y: 20 };
  state.models!.push({ ...target, id: '2-1-0-0', position: { x: 23, y: 24 } });
  state.fallBacks = { '2-0': { turn: cpTurn(state), mode: 'ordered', moved: true } };
  const declare = { type: 'resolveOutOfPhaseCharge', unit: '1-0', targets: ['2-0'] } as const;
  assert.throws(() => applyAction(state, [], 1, { ...declare, targets: [...declare.targets] }), /реактивного чарджа/);
  const offered = applyAction(state, [], 2, { type: 'request' }).state;
  assert.equal(offered.outOfPhaseCharge?.rule, rule);
  assert.throws(() => applyAction(offered, [], 1, { ...declare, targets: ['2-1'] }), new RegExp(rule));
  assert.throws(() => applyAction(offered, [], 1, { ...declare, targets: ['2-0', '2-1'] }), new RegExp(rule));
  const paid = withRecordedMatchRandom([4, 4], () => applyAction(offered, [], 1, { ...declare, targets: [...declare.targets] })).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.charges?.['1-0']?.countercharge, 'mercilessPursuit');
  const fight: Snapshot = { ...paid, phase: 4, pending: null };
  assert.equal(fightOrder(fight).selectable.find(option => option.id === source.id.slice(0, 3))?.first ?? false, false);
  const skipped = applyAction(offered, [], 1, { type: 'resolveOutOfPhaseCharge' }).state;
  assert.equal(applyAction(skipped, [], 2, { type: 'request' }).state.outOfPhaseCharge, undefined);
});

test('Screaming Descent lands eligible Jump Pack reserves over six inches away and takes one infantry Battle-shock target', () => {
  const rule = 'Screaming Descent';
  const state = lethalFixture('Dread Talons', ['HERETIC ASTARTES', 'JUMP PACK']);
  state.phase = 1;
  state.round = 2;
  const [source, target] = state.models!;
  source.position = null;
  target.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].leadership = 7;
  state.setup = { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  const arrive = (x: number) => ({ type: 'arriveUnit', id: source.id, placements: [{ id: source.id, position: { x, y: 20 } }],
    closeDeepStrike: rule } satisfies Parameters<typeof applyAction>[3]);
  assert.throws(() => applyAction(state, [], 1, arrive(24)), /6″/);
  assert.throws(() => applyAction({ ...state, round: 1 }, [], 1, arrive(22)), new RegExp(rule));
  const landed = applyAction(state, [], 1, arrive(22)).state;
  assert.equal(landed.arrivals?.['1-0']?.closeDeepStrike, rule);
  assert.throws(() => applyAction(landed, [], 1, { type: 'request' }), new RegExp(rule));
  const shocked = withRecordedMatchRandom([1, 1], () => applyAction(landed, [], 1,
    { type: 'resolveScreamingDescent', target: '2-0' })).state;
  assert.equal(shocked.scores?.[1]?.cp, 0);
  assert.equal(shocked.models?.[1].battleShocked, true);
  assert.match(declareChargeIssue({ ...shocked, phase: 3 }, 1, [shocked.models![0]]) ?? '', new RegExp(rule));
});

test('Eye of the Gods upgrades only the chosen Character after an enemy unit is destroyed', () => {
  const state = lethalFixture('Pactbound Zealots', ['HERETIC ASTARTES', 'CHARACTER']);
  state.phase = 4;
  const [source, victim] = state.models!;
  const profile = state.armies![1]![0].models[0];
  const weapon = profile.weapons![0];
  profile.weapons!.push({ ...weapon, range: null, attacks: 2, strength: 5, damage: 'D3' });
  const use = { type: 'useEyeOfTheGods', id: source.id } as const;
  assert.throws(() => applyAction(state, [], 1, use), /Eye of the Gods/);
  state.manualStratagemCasualties = { phase: '1:1:4', models: [{ id: victim.id, position: victim.position!, destroyedByUnit: '1-0' }] };
  victim.wounds = 0;
  victim.position = null;
  const paid = applyAction(state, [], 1, use).state;
  const enhanced = paid.models![0];
  const later = { ...paid, phase: 2, round: 5 };
  const effective = boardModelProfile(later, enhanced);
  assert.equal(movementCharacteristic(later, enhanced), source.movement + 1);
  assert.equal(enhanced.maxWounds, source.maxWounds + 1);
  assert.equal(enhanced.wounds, source.wounds + 1);
  assert.equal(effective?.toughness, profile.toughness! + 1);
  assert.deepEqual(effective?.weapons?.[0], weapon);
  assert.equal(effective?.weapons?.[1].attacks, 3);
  assert.equal(effective?.weapons?.[1].strength, 6);
  assert.equal(effective?.weapons?.[1].damage, 'D3+1');
  source.keywords!.push('EPIC HERO');
  assert.throws(() => applyAction(state, [], 1, use), /Eye of the Gods/);
});

test('Opportunistic Raiders grants six or twelve inches out of combat, otherwise Fall Back as normal', () => {
  const rule = 'Opportunistic Raiders';
  for (const type of ['INFANTRY', 'MOUNTED']) for (const engaged of [true, false]) {
    const state = lethalFixture('Renegade Raiders', ['HERETIC ASTARTES', type]);
    state.phase = 4;
    const phase = movementPhaseKey(state);
    state.fightMovement = { phase, pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [1, 2], moved: [] } };
    state.fighting = { phase, used: ['1-0', '2-0'], eligible: ['1-0', '2-0'] };
    const [source, target] = state.models!;
    target.position = { x: engaged ? 21 : 30, y: 20 };
    const offered = applyAction(state, [], 1, { type: 'request' }).state;
    assert.equal(offered.proximityMove?.options[0].rule, rule);
    const paid = applyAction(offered, [], 1, { type: 'acceptProximityMove', unit: '1-0', retreat: engaged ? 'ordered' : undefined }).state;
    assert.equal(paid.proximityMove?.options[0].limit, engaged ? movementCharacteristic(state, source) : type === 'MOUNTED' ? 12 : 6);
    const moved = applyAction(paid, [], 1, { type: 'finishProximityMove', unit: '1-0',
      moves: [{ id: source.id, position: { x: 16, y: 20 } }] }).state;
    assert.equal(moved.scores?.[1]?.cp, 0);
    assert.equal(moved.rosterStratagemEffects?.[rule + ' moved:1-0'], phase);
  }
});

test('Predatory Pursuit is a paid six-inch Normal move that must take the closest legal approach', () => {
  const rule = 'Predatory Pursuit';
  const state = lethalFixture('Soulforged Warpack', ['HERETIC ASTARTES', 'VEHICLE']);
  state.phase = 1;
  state.active = 2;
  const [source, trigger] = state.models!;
  const arrived = applyAction(state, [], 2, { type: 'moveUnit', id: trigger.id, position: { x: 29, y: 20 } }).state;
  assert.equal(arrived.proximityMove?.options[0]?.rule, rule);
  const paid = applyAction(arrived, [], 1, { type: 'acceptProximityMove', unit: '1-0' }).state;
  assert.equal(paid.proximityMove?.options[0].limit, 6);
  assert.equal(paid.proximityMove?.options[0].surge, undefined);
  const finish = (x: number) => ({ type: 'finishProximityMove', unit: '1-0',
    moves: [{ id: source.id, position: { x, y: 20 } }] } satisfies Parameters<typeof applyAction>[3]);
  assert.throws(() => applyAction(paid, [], 1, finish(24)), /более близкая/);
  assert.throws(() => applyAction(paid, [], 1, finish(26)), /в зоне боя/);
  const moved = applyAction(paid, [], 1, finish(25.75)).state;
  assert.equal(moved.models?.[0].position?.x, 25.75);
  assert.equal(moved.scores?.[1]?.cp, 0);
});

test('Delayed Mutations applies one temporary augmentation after D3 damage in addition to the battle choices', () => {
  const state = lethalFixture('Creations of Bile', ['HERETIC ASTARTES', 'INFANTRY']);
  state.phase = 0;
  state.scores![1]!.cp = 2;
  state.models![0].wounds = state.models![0].maxWounds = 6;
  const start = applyAction(state, [], 1, { type: 'chooseBileAugmentations', mode: 'Hyperadrenal Infusion' }).state;
  const source = start.models![0];
  assert.equal(movementCharacteristic(start, source), source.movement + 2);
  const paid = withRecordedMatchRandom([4], () => applyAction(start, [], 1,
    { type: 'useRosterStratagem', rule: 'Delayed Mutations', units: ['1-0'] })).state;
  assert.equal(paid.models?.[0].wounds, 4);
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.throws(() => applyAction(paid, [], 1, { type: 'request' }), /Delayed Mutations/);
  const selected = applyAction(paid, [], 1, { type: 'selectDelayedMutation', mode: 'Supracutaneous Chitination' }).state;
  assert.equal(boardModelProfile(selected, source)?.toughness, 4);
  assert.equal(boardModelProfile({ ...selected, active: 2 }, source)?.toughness, 4);
  assert.equal(boardModelProfile({ ...selected, round: 2 }, source)?.toughness, 3);
  assert.equal(movementCharacteristic({ ...selected, round: 2 }, source), source.movement + 2);
  const duplicate = applyAction(paid, [], 1, { type: 'selectDelayedMutation', mode: 'Hyperadrenal Infusion' }).state;
  assert.equal(movementCharacteristic(duplicate, source), source.movement + 2);
});

test('Experimental Augmentations allows a Fabius Bile Warlord to reroll either die once', () => {
  const state = lethalFixture('Creations of Bile', ['HERETIC ASTARTES', 'INFANTRY', 'CHARACTER', 'WARLORD'], 'Fabius Bile');
  state.phase = 0;
  const rolled = withRecordedMatchRandom([2, 2], () => applyAction(state, [], 1,
    { type: 'chooseBileAugmentations', mode: 'random' })).state;
  assert.equal(rolled.bileAugmentations?.[1]?.awaitingReroll, true);
  assert.deepEqual(rolled.bileAugmentations?.[1]?.modes, ['Hyperadrenal Infusion']);
  const rerolled = withRecordedMatchRandom([4], () => applyAction(rolled, [], 1,
    { type: 'rerollBileAugmentations', indices: [1] })).state;
  assert.deepEqual(rerolled.bileAugmentations?.[1]?.modes, ['Hyperadrenal Infusion', 'Supracutaneous Chitination']);
  assert.throws(() => applyAction(rerolled, [], 1, { type: 'rerollBileAugmentations', indices: [0] }), /Experimental Augmentations/);
});

test('Black Crusade permits shooting after movement and stops converting critical wounds after six wounds in one pool', () => {
  const rule = 'Black Crusade';
  const state = lethalFixture('Veterans of the Long War', ['HERETIC ASTARTES', 'INFANTRY']);
  state.phase = 1;
  const [source, target] = state.models!;
  target.wounds = target.maxWounds = 10;
  Object.assign(state.armies![1]![0].models[0].weapons![0], { name: 'Boltgun', attacks: 3, damage: 3 });
  const active = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(active.rosterStratagemEffects?.['Combat after movement advanceShoot:1-0'], String(cpTurn(active)));
  assert.equal(active.rosterStratagemEffects?.['Combat after movement retreatShoot:1-0'], String(cpTurn(active)));
  const attack = { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 } as const;
  const pending = applyAction({ ...active, phase: 2 }, [], 1, attack).state;
  const fired = withRecordedMatchRandom([5, 5, 5, 6, 6, 6, 6], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(fired.rosterStratagemEffects?.['Black Crusade wounds:1-0'], '6');
  assert.equal(fired.lastShot?.dicePools?.[0]?.devastatingWounds, 2);
  assert.equal(fired.lastShot?.dicePools?.[0]?.saves[0]?.saved, true);
  assert.equal(fired.models?.[1].wounds, 4);
  const irrelevant = structuredClone(active);
  irrelevant.armies![1]![0].models[0].weapons![0].name = 'Plasma gun';
  const plasma = applyAction({ ...irrelevant, phase: 2 }, [], 1, attack).state;
  const ordinary = withRecordedMatchRandom([5, 5, 5, 6, 6, 6, 6, 6, 6], () => applyAction(plasma, [], 2, { type: 'approve' })).state;
  assert.equal(ordinary.lastShot?.dicePools?.[0]?.devastatingWounds, undefined);
  assert.equal(ordinary.rosterStratagemEffects?.['Black Crusade wounds:1-0'], '0');
});

test('Goaded Into Action offers a D6 Surge only after a wound and lets a riled unit reroll', () => {
  const state = lethalFixture('Da Big Hunt', ['ORKS', 'BEAST SNAGGA']);
  state.active = 2;
  state.riledUp = ['1-0'];
  const [source, attacker] = state.models!;
  Object.assign(state.armies![2]![0].models[0].weapons![0], { attacks: 1, damage: 1, strength: 20, range: 24 });
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: source.id, weapon: 0 }).state;
  const failed = withRecordedMatchRandom([1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.equal(failed.proximityMove, undefined);
  const hit = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.ok(hit.proximityMove?.options.some(option => option.reactionRules?.includes('Goaded Into Action')));
  const rolled = withRecordedMatchRandom([2], () => applyAction(hit, [], 1, {
    type: 'acceptProximityMove', unit: '1-0', surgeTarget: '2-0', reactionRule: 'Goaded Into Action',
  })).state;
  assert.equal(rolled.scores?.[1]?.cp, 0);
  const rerolled = withRecordedMatchRandom([5], () => applyAction(rolled, [], 1, { type: 'rerollBloodSurge', unit: '1-0' })).state;
  assert.equal(rerolled.proximityMove?.options[0].limit, 5);
  assert.throws(() => applyAction(rerolled, [], 1, { type: 'rerollBloodSurge', unit: '1-0' }));
});

test('Vengeful Sorrow offers D6+1 Surge after losing a model and never on a nonlethal wound', () => {
  const state = lethalFixture('Corsair Coterie', ['AELDARI', 'INFANTRY']);
  state.active = 2;
  const [source, attacker] = state.models!;
  const second = { ...source, id: '1-0-0-1', wounds: 1, position: { x: 20, y: 22 } };
  state.models!.push(second);
  state.armies![1]![0].models[0].count = 2;
  Object.assign(state.armies![2]![0].models[0].weapons![0], { attacks: 1, damage: 1, strength: 20, range: 24 });
  const fire = (fixture: Snapshot) => {
    const pending = applyAction(fixture, [], 2, { type: 'proposeShot', attacker: attacker.id, target: second.id, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  };
  const unhurt = structuredClone(state);
  unhurt.models!.at(-1)!.wounds = second.maxWounds;
  assert.equal(fire(unhurt).proximityMove, undefined);
  const hit = fire(state);
  assert.ok(hit.proximityMove?.options.some(option => option.reactionRules?.includes('Vengeful Sorrow')));
  const paid = withRecordedMatchRandom([2], () => applyAction(hit, [], 1, {
    type: 'acceptProximityMove', unit: '1-0', surgeTarget: '2-0', reactionRule: 'Vengeful Sorrow',
  })).state;
  assert.equal(paid.proximityMove?.options[0].limit, 3);
  assert.equal(paid.scores?.[1]?.cp, 0);
});

test('Grot Shields diverts successful hits until the Gretchin are destroyed', () => {
  const rule = 'Grot Shields';
  const state = lethalFixture('Runt Swarm', ['ORKS', 'INFANTRY']);
  state.active = 2;
  const [defender, attacker] = state.models!;
  const grots = { ...defender, id: '1-1-0-0', unit: 'Gretchin', name: 'Gretchin', keywords: ['GRETCHIN'],
    maxWounds: 1, wounds: 1, position: { x: 20, y: 22 } };
  state.models!.push(grots);
  state.armies![1]!.push({ name: grots.unit, models: [{ ...shooter, keywords: grots.keywords, wounds: 1 }] });
  Object.assign(state.armies![2]![0].models[0].weapons![0], { attacks: 3, damage: 1, strength: 20, range: 24 });
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const activated = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0', '1-1'] }).state;
  const fired = withRecordedMatchRandom([6, 6, 6, 6, 6, 1, 1], () => applyAction(activated, [], 1, { type: 'approve' })).state;
  assert.equal(fired.models?.find(model => model.id === grots.id)?.wounds, 0);
  assert.deepEqual(fired.lastShot?.dicePools?.[0]?.resolvedWounds, [6, 6]);
});

test('Flyin’ Headbutt replaces Deadly Demise with eight dice against one nearby enemy', () => {
  const state = lethalFixture('Flyboyz', ['ORKS', 'AIRCRAFT']);
  const [aircraft, enemy] = state.models!;
  const destroyed = applyAction(state, [], 1, { type: 'setWounds', id: aircraft.id, wounds: 0 }).state;
  assert.deepEqual(destroyed.deadlyDemise, [aircraft.id]);
  const action = { type: 'resolveDeadlyDemise', id: aircraft.id, headbutt: '2-0' } as const;
  const paid = withRecordedMatchRandom([1, 2, 3, 4, 5, 6, 1, 2], () => applyAction(destroyed, [], 1, action)).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.models?.[0].position, null);
  assert.equal(paid.models?.[1].wounds, enemy.wounds - 3);
});

test('Infested War Zone replaces an enemy-destroyed Gretchin unit in Strategic Reserves', () => {
  const state = lethalFixture('Runt Swarm', ['ORKS', 'GRETCHIN']);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  state.scores![1]!.cp = 2;
  const [victim] = state.models!;
  const action = { type: 'useDrawnToTheSlaughter', rule: 'Infested War Zone', unit: '1-0' } as const;
  const destroyed = applyAction(state, [], 1, { type: 'setWounds', id: victim.id, wounds: 0 }).state;
  assert.throws(() => applyAction(destroyed, [], 1, action), /Infested War Zone/);
  destroyed.manualStratagemCasualties!.models[0].destroyedByUnit = '2-0';
  const paid = applyAction(destroyed, [], 1, action).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.deepEqual(paid.setup?.formations?.[1]?.reserves, [1]);
  assert.equal(paid.models?.find(model => model.id === '1-1-0-0')?.wounds, victim.maxWounds);
});

test('Persistent Pests returns a full Nurglings unit to Strategic Reserves for one CP', () => {
  const rule = 'Persistent Pests';
  const state = lethalFixture('Tallyband Summoners', ['NURGLINGS']);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  const victim = state.models![0];
  const use = { type: 'useDrawnToTheSlaughter', rule, unit: '1-0' } as const;
  assert.throws(() => applyAction(state, [], 1, use));
  const destroyed = applyAction(state, [], 1, { type: 'setWounds', id: victim.id, wounds: 0 }).state;
  const restored = applyAction(destroyed, [], 1, use).state;
  assert.equal(restored.scores?.[1]?.cp, 0);
  assert.deepEqual(restored.setup?.formations?.[1]?.reserves, [1]);
  assert.equal(restored.models?.find(model => model.id === '1-1-0-0')?.wounds, victim.maxWounds);
});

test('Join the Hunt restores destroyed Kroot at starting strength in Strategic Reserves', () => {
  const state = lethalFixture('Kroot Hunting Pack', ['KROOT', 'INFANTRY']);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  state.scores![1]!.cp = 2;
  const victim = state.models![0];
  const destroyed = applyAction(state, [], 1, { type: 'setWounds', id: victim.id, wounds: 0 }).state;
  const restored = applyAction(destroyed, [], 1, { type: 'useDrawnToTheSlaughter', rule: 'Join the Hunt', unit: '1-0' }).state;
  assert.equal(restored.scores?.[1]?.cp, 0);
  assert.deepEqual(restored.setup?.formations?.[1]?.reserves, [1]);
  assert.equal(restored.models?.find(model => model.id === '1-1-0-0')?.wounds, victim.maxWounds);
});

test('Fail-safe Detonator offers both printed Deadly Demise outcomes and the non-Demise alternative', () => {
  const state = lethalFixture('Retaliation Cadre', ['T’AU EMPIRE', 'BATTLESUIT']);
  state.scores![1]!.cp = 2;
  const [victim, enemy] = state.models!;
  enemy.position = { x: 25, y: 20 };
  const destroy = (start: Snapshot) => applyAction(start, [], 1, { type: 'setWounds', id: victim.id, wounds: 0 }).state;
  const casualty = destroy(state);
  assert.equal(casualty.deadlyDemise?.[0], victim.id);
  const trigger = withRecordedMatchRandom([5, 4], () => applyAction(casualty, [], 1,
    { type: 'resolveDeadlyDemise', id: victim.id, failSafe: 'trigger' })).state;
  assert.equal(trigger.scores?.[1]?.cp, 0);
  assert.ok(trigger.collateralDamageQueue?.length || trigger.floatingDeathDamage || trigger.models![1].wounds < enemy.wounds);
  state.armies![1]![0].models[0].rules = ['Deadly Demise D3'];
  const deadly = destroy(state);
  const quiet = applyAction(deadly, [], 1, { type: 'resolveDeadlyDemise', id: victim.id, failSafe: 'one' }).state;
  assert.equal(quiet.deadlyDemiseDamage, undefined);
  const blast = withRecordedMatchRandom([4], () => applyAction(deadly, [], 1,
    { type: 'resolveDeadlyDemise', id: victim.id, failSafe: 'six' })).state;
  assert.ok(blast.deadlyDemiseDamage?.length || blast.models![1].wounds < enemy.wounds);
});

test('EMP Grenades worsens the selected vehicle’s ballistic skill and requires Kroot within eight inches', () => {
  const state = lethalFixture('Kroot Hunting Pack', ['KROOT', 'GRENADES']);
  state.active = 2;
  const [kroot, attacker] = state.models!;
  const declare = (snapshot: Snapshot) => applyAction(snapshot, [], 2,
    { type: 'proposeShot', attacker: attacker.id, target: kroot.id, weapon: 0 }).state;
  const use = { type: 'resolveEmpGrenades', unit: '1-0' } as const;
  assert.throws(() => applyAction(declare(state), [], 1, use), /EMP Grenades/);
  attacker.position = { x: 27, y: 20 };
  const active = applyAction(declare(state), [], 1, use).state;
  assert.equal(active.scores?.[1]?.cp, 0);
  const report = withRecordedMatchRandom([3], () => applyAction(active, [], 1, { type: 'approve' })).state.lastShot;
  assert.equal(report?.dicePools?.[0]?.hit.threshold, 4);
});

test('Pinpoint Counter-offensive names the destroyed Tau unit’s killer as the permanent hit-reroll target', () => {
  const state = lethalFixture('Mont’ka', ['T’AU EMPIRE', 'INFANTRY']);
  const [casualty, enemy] = state.models!;
  state.armies![1]!.push({ name: 'Reprisal', models: [{ ...shooter, keywords: ['T’AU EMPIRE'] }] });
  const reprisal = { ...casualty, id: '1-1-0-0', position: { x: 20, y: 24 }, keywords: ['T’AU EMPIRE'] };
  state.models!.push(reprisal);
  const destroyed = applyAction(state, [], 1, { type: 'setWounds', id: casualty.id, wounds: 0 }).state;
  destroyed.manualStratagemCasualties!.models[0].destroyedByUnit = '2-0';
  const armed = applyAction(destroyed, [], 1, { type: 'useBloodyVengeance', rule: 'Pinpoint Counter-offensive', unit: '1-0' }).state;
  assert.equal(armed.scores?.[1]?.cp, 0);
  armed.round = 2;
  const shot = applyAction(armed, [], 1, { type: 'proposeShot', attacker: reprisal.id, target: enemy.id, weapon: 0 }).state;
  const report = withRecordedMatchRandom([1, 6, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot;
  assert.equal(report?.dicePools?.[0]?.hitRerolls?.[0]?.source, 'Pinpoint Counter-offensive');
});

test('Coordinate to Engage improves the Observer’s BS only into its own Spotted target', () => {
  const rule = 'Coordinate to Engage';
  const state = lethalFixture('Kauyon', ['T’AU EMPIRE', 'INFANTRY', 'MARKERLIGHT']);
  state.phaseOpening = '1:1:2';
  state.armyFactions = { 1: 'T’au Empire' };
  state.armies![1]![0].models[0].rules = ['For the Greater Good'];
  const id = state.models![0].id;
  const observer = applyAction(state, [], 1, { type: 'setTauObserver', id, observe: true }).state;
  const armed = applyAction(observer, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const spotted = applyAction(armed, [], 1, { type: 'markTauSpotted', id, target: '2-0', visible: true }).state;
  const shot = applyAction(spotted, [], 1, { type: 'proposeShot', attacker: id, target: spotted.models![1].id, weapon: 0 }).state;
  const report = withRecordedMatchRandom([1], () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot;
  assert.equal(report?.dicePools?.[0]?.hit.threshold, 2);
});

test('A Tempting Trap fixes one allowed objective and adds one to Wound rolls into its range', () => {
  const rule = 'A Tempting Trap';
  const state = lethalFixture('Kauyon', ['T’AU EMPIRE']);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2] };
  const zone = (left: number, right: number) => [{ x: left, y: 0 }, { x: right, y: 0 }, { x: right, y: 44 }, { x: left, y: 44 }];
  state.layout = { id: 'trap', name: 'Trap', terrain: [], zones: { defender: zone(0, 10), attacker: zone(38, 60) }, objectives: [
    { name: 'Center', marker: { x: 30, y: 20 } }, { name: 'Enemy zone', marker: { x: 47, y: 20 } },
  ] };
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'], objectiveTarget: 0 } as const;
  assert.throws(() => applyAction(state, [], 1, { ...action, units: ['1-0'], objectiveTarget: 1 }), /цель на карте/);
  const paid = applyAction(state, [], 1, { ...action, units: ['1-0'] }).state;
  const [source, enemy] = paid.models!;
  const fire = (start: Snapshot) => {
    const shot = applyAction(start, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0]?.wound.threshold;
  };
  assert.equal(fire(paid), 4);
  paid.models![1].position = { x: 37, y: 20 };
  assert.equal(fire(paid), 5);
});

test('Pulse Onslaught shakes an infantry target hit by a non-Kroot Tau unit', () => {
  const rule = 'Pulse Onslaught';
  const state = lethalFixture('Mont’ka', ['T’AU EMPIRE', 'INFANTRY']);
  state.scores![1]!.cp = 2;
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  const [source, enemy] = state.models!;
  enemy.keywords = ['INFANTRY'];
  const shot = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const hit = withEvaluationSeed(22509, () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(hit.postShotChoice?.[0]?.rule, rule, JSON.stringify({ shot: hit.lastShot, pending: hit.pending }));
  const resolved = applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' }).state;
  assert.equal(resolved.scores?.[1]?.cp, 0);
  assert.equal(movementCharacteristic(resolved, enemy), 4);
});

test('The Torchstar Gambit makes a full Normal move after shooting and blocks a later charge', () => {
  const rule = 'The Torchstar Gambit';
  const state = lethalFixture('Retaliation Cadre', ['T’AU EMPIRE', 'BATTLESUIT', 'FLY']);
  const [source, enemy] = state.models!;
  const shot = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const done = withRecordedMatchRandom([1], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  const paid = applyAction(done, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(paid.proximityMove?.options[0]?.limit, 6);
  const moved = applyAction(paid, [], 1, { type: 'finishProximityMove', unit: '1-0', moves: [{ id: source.id, position: { x: 15, y: 20 } }] }).state;
  assert.equal(moved.shootingMoveChargeBlocked?.['1-0'], cpTurn(state));
});

test('The Grisly Feast makes nearby enemies test in their next Command phase, with −1 below half-strength', async () => {
  const { commandBattleShockTest } = await import('@techlab/protocol');
  const rule = 'The Grisly Feast';
  const state = lethalFixture('Kroot Hunting Pack', ['KROOT', 'INFANTRY']);
  state.phase = 4;
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  Object.assign(state.armies![1]![0].models[0].weapons![0], { range: null, strength: 15, ap: -4 });
  state.armies![2]!.push({ name: 'Witness', models: [structuredClone(enemy)] });
  state.armies![2]![0].models[0].save = 6;
  const [source, victim] = state.models!;
  victim.position = { x: 21.5, y: 20 };
  victim.wounds = 1;
  const witness = { ...victim, id: '2-1-0-0', position: { x: 24, y: 20 }, wounds: victim.maxWounds };
  state.models!.push(witness);
  const shot = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: victim.id, weapon: 0 }).state;
  const kills = withEvaluationSeed(22509, () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(kills.models?.find(model => model.id === victim.id)?.wounds, 0);
  const paid = applyAction(kills, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const command: Snapshot = { ...paid, phase: 0, active: 2, pending: null };
  assert.equal(commandBattleShockTest(command, 2, witness.id)?.auras.find(aura => aura.name === rule)?.penalty, 0);
  assert.equal(commandBattleShockTest({ ...command, round: 2 }, 2, witness.id), undefined);
  command.models!.find(model => model.id === witness.id)!.wounds = 3;
  assert.equal(commandBattleShockTest(command, 2, witness.id)?.auras.find(aura => aura.name === rule)?.penalty, 1);
});

test('Arcane Focus offers a paid reroll of all three dice before resolving a Channelling test', () => {
  const state = lethalFixture('Grand Coven', ['THOUSAND SONS', 'PSYKER']);
  state.cabalRitual = { owner: 1, source: '1-0-0-0', rule: 'Doombolt', dice: [2, 3] };
  const offered = withRecordedMatchRandom([4], () => applyAction(state, [], 1, { type: 'resolveCabalTest', channel: true })).state;
  assert.equal(offered.cabalRitual?.focusPending, true);
  assert.equal(offered.cabalRitual?.total, undefined);
  const reroll = withRecordedMatchRandom([3, 5, 6], () => applyAction(offered, [], 1,
    { type: 'resolveArcaneFocus', reroll: true })).state;
  assert.equal(reroll.scores?.[1]?.cp, 0);
  assert.deepEqual(reroll.cabalRitual?.dice, [3, 5, 6]);
  assert.equal(reroll.cabalRitual?.total, 14);
});

test('Deranged Ferocity extends Pile-in and Consolidation and lets models attack engaged targets from 3 inches', async () => {
  const { extendedMeleeTarget, fightMoveDistance } = await import('@techlab/protocol');
  const rule = 'Deranged Ferocity';
  const state = lethalFixture('Warpmeld Pact', ['TZEENTCH', 'MUTANT', 'INFANTRY']);
  state.phase = 4;
  const [front, target] = state.models!;
  target.position = { x: 21.5, y: 20 };
  const rear = { ...front, id: '1-0-0-1', position: { x: 18.1, y: 20 } };
  state.models!.push(rear);
  assert.equal(extendedMeleeTarget(state, rear, [target]), false);
  const boosted = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(extendedMeleeTarget(boosted, rear, [target]), true);
  assert.equal(fightMoveDistance(boosted, rear), 6);
  boosted.models![0].position = { x: 17, y: 20 };
  assert.equal(extendedMeleeTarget(boosted, rear, [target]), false);
});

test('Blessed Transmutations restores only the fallen Tzaangors from the selected nearby unit', () => {
  const state = lethalFixture('Warpmeld Pact', ['THOUSAND SONS', 'PSYKER']);
  state.phase = 0;
  const source = state.models![0];
  state.armies![1]!.push({ name: 'Tzaangors', models: [{ ...shooter, keywords: ['TZAANGORS'], count: 2 }] });
  const target = { ...source, id: '1-1-0-0', unit: 'Tzaangors', keywords: ['TZAANGORS'], position: { x: 24, y: 20 } };
  state.models!.push(target, { ...target, id: '1-1-0-1', wounds: 0, position: null });
  const paid = withRecordedMatchRandom([6], () => applyAction(state, [], 1, { type: 'useBlessedTransmutations', source: source.id, target: '1-1' })).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.deepEqual(paid.reanimation?.queue[0]?.eligibleModels, ['1-1-0-1']);
  assert.equal(paid.reanimation?.queue[0]?.remaining, 1);
});

for (const [rule, detachment, keywords, deep, minimum, cost] of [
  ['The Shortened Blade', 'Retaliation Cadre', ['T’AU EMPIRE', 'BATTLESUIT'], true, 6, 2],
  ['Through The Veil', 'Hexwarp Thrallband', ['THOUSAND SONS', 'RUBRIC MARINES'], false, 8, 1],
  ['Through The Veil', 'Hexwarp Thrallband', ['THOUSAND SONS', 'SCARAB OCCULT TERMINATORS'], true, 6, 1],
  ['Twisted Mirage', 'Warpmeld Pact', ['TZEENTCH', 'MUTANT', 'INFANTRY'], false, 6, 1],
  ['Twisted Mirage', 'Warpmeld Pact', ['TZEENTCH', 'MUTANT', 'MONSTER'], false, 8, 1],
] as const) test(rule + ' uses the printed ' + minimum + ' inch distance for ' + keywords.at(-1), () => {
  const state = lethalFixture(detachment, [...keywords]);
  state.round = 2;
  state.phase = 1;
  const [source, enemy] = state.models!;
  source.position = null;
  enemy.position = { x: 30, y: 20 };
  state.scores![1]!.cp = cost;
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [0], deepStrike: deep ? [0] : [], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  state.flowOfMagic = { 1: { phase: movementPhaseKey(state), neutral: true, enemy: true } };
  const arrive = (x: number, start = state) => applyAction(start, [], 1,
    { type: 'arriveUnit', id: source.id, closeDeepStrike: rule, placements: [{ id: source.id, position: { x, y: 20 } }] }).state;
  assert.throws(() => arrive(30 - minimum - 0.75), new RegExp(String(minimum)));
  if (keywords.some(keyword => keyword === 'SCARAB OCCULT TERMINATORS')) {
    assert.throws(() => arrive(30 - minimum - 1.25, { ...state, flowOfMagic: undefined }), /Flow of Magic/);
  }
  const landed = arrive(30 - minimum - 1.25);
  assert.equal(landed.scores?.[1]?.cp, 0);
  assert.equal(landed.arrivals?.['1-0']?.deepStrike, rule !== 'Twisted Mirage');
  assert.equal(landed.arrivals?.['1-0']?.closeDeepStrike, rule);
});

test('Gift of Change creates a full GDC Chaos Spawn at the death site when the phase closes', () => {
  const state = lethalFixture('Warpmeld Pact', ['THOUSAND SONS', 'PSYKER', 'CHARACTER']);
  const original = state.models![0];
  const lost = applyAction(state, [], 1, { type: 'setWounds', id: original.id, wounds: 0 }).state;
  const paid = applyAction(lost, [], 1, { type: 'useBloodyVengeance', rule: 'Gift of Change', unit: original.id }).state;
  assert.equal(paid.models?.some(model => model.name === 'Chaos Spawn'), false);
  const ended = applyAction({ ...paid, pending: { type: 'transition', approvals: [1], reaction: null } }, [], 2, { type: 'approve' }).state;
  const spawn = ended.models?.find(model => model.name === 'Chaos Spawn');
  assert.deepEqual(spawn?.position, original.position);
  assert.equal(spawn?.wounds, 4);
  assert.equal(spawn && boardModelProfile(ended, spawn)?.weapons?.[0]?.attacks, 'D6+2');
  assert.equal(ended.scores?.[1]?.cp, 0);
});

for (const [rule, detachment, keywords] of [
  ['Unwavering Phalanx', 'Rubricae Phalanx', ['THOUSAND SONS', 'RUBRIC MARINES']],
  ['Warpflame Gargoyles', 'Warpforged Cabal', ['THOUSAND SONS', 'VEHICLE']],
] as const) test(rule + ' is available to a legal unit engaged by the finished enemy charge', async () => {
  const { thousandSonsChargeResponse } = await import('@techlab/protocol');
  const state = lethalFixture(detachment, [...keywords]);
  state.phase = 3;
  state.active = 2;
  const [source, charger] = state.models!;
  charger.position = { x: 25, y: 20 };
  state.charges = { '2-0': { phase: '1:2:3', dice: [6, 6], targets: ['1-0'], successful: true, moved: false } };
  const moved = applyAction(state, [], 2, { type: 'reformUnit', id: charger.id, moves: [{ id: charger.id, position: { x: 21.5, y: 20 } }] }).state;
  assert.equal(thousandSonsChargeResponse(moved, 1)?.rule, rule);
  const paid = withRecordedMatchRandom([6, 1, 1, 1, 1, 1, 1, 1], () => applyAction(moved, [], 1,
    { type: 'resolveThousandSonsChargeReaction', unit: '1-0' })).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  if (rule === 'Unwavering Phalanx') assert.equal(rosterStratagemActive({ ...paid, phase: 4 }, rule, source.id, true), true);
  else assert.equal(paid.models?.find(model => model.id === charger.id)?.wounds, charger.wounds - 1);
});

test('Shambling Wall destroys a Poxwalker without a save and stops when the support is gone', () => {
  const rule = 'Shambling Wall';
  const state = lethalFixture('Shamblerot Vectorium', ['DEATH GUARD', 'INFANTRY']);
  state.active = 2;
  const [defender, attacker] = state.models!;
  const poxwalker = { ...defender, id: '1-1-0-0', unit: 'Poxwalkers', name: 'Poxwalker', keywords: ['POXWALKERS'],
    maxWounds: 2, wounds: 2, position: { x: 20, y: 22 } };
  state.models!.push(poxwalker);
  state.armies![1]!.push({ name: 'Poxwalkers', models: [{ ...shooter, keywords: poxwalker.keywords, wounds: 2 }] });
  Object.assign(state.armies![2]![0].models[0].weapons![0], { attacks: 2, damage: 1, strength: 20, range: 24 });
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const activated = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0', '1-1'] }).state;
  const fired = withRecordedMatchRandom([6, 6, 6, 6, 5], () => applyAction(activated, [], 1, { type: 'approve' })).state;
  assert.equal(fired.models?.find(model => model.id === poxwalker.id)?.wounds, 0);
  assert.equal(fired.lastShot?.dicePools?.[0]?.saves.length, 1);
});

test('Mortal Thralls replaces wound rolls only while the eligible Damned support survives', () => {
  const rule = 'Mortal Thralls';
  const state = lethalFixture('Chaos Cult', ['HERETIC ASTARTES', 'INFANTRY']);
  state.active = 2;
  const [defender, attacker] = state.models!;
  const thrall = { ...defender, id: '1-1-0-0', unit: 'Thralls', name: 'Thrall', keywords: ['DAMNED'],
    maxWounds: 1, wounds: 1, position: { x: 20, y: 22 } };
  state.models!.push(thrall);
  state.armies![1]!.push({ name: thrall.unit, models: [{ ...shooter, keywords: thrall.keywords, wounds: 1 }] });
  Object.assign(state.armies![2]![0].models[0].weapons![0], { attacks: 3, damage: 1, strength: 20, range: 24 });
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const activated = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0', '1-1'] }).state;
  assert.equal(activated.scores?.[1]?.cp, 0);
  const fired = withRecordedMatchRandom([6, 6, 6, 6, 6, 1, 1], () => applyAction(activated, [], 1, { type: 'approve' })).state;
  assert.equal(fired.models?.find(model => model.id === thrall.id)?.wounds, 0);
  assert.deepEqual(fired.lastShot?.dicePools?.[0]?.resolvedWounds, [6, 6]);
});

for (const [rule, detachment, keywords] of [
  ['Brutal Attrition', 'Fellhammer Siege-host', ['HERETIC ASTARTES', 'INFANTRY']],
  ['Selfless Demise', 'Chaos Cult', ['DAMNED']],
  ['Grip of the Walking Pox', 'Shamblerot Vectorium', ['POXWALKERS']],
] as const) test(rule + ' retaliates only after eligible enemy melee attacks are resolved', () => {
  const state = lethalFixture(detachment, [...keywords]);
  state.phase = 4;
  state.active = 2;
  state.fightMovement = { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  state.fightActivation = { phase: '1:2:4', unit: '2-0' };
  const [defender, attacker] = state.models!;
  attacker.position = { x: 21, y: 20 };
  defender.wounds = 1;
  state.armies![2]![0].models[0].weapons![0].range = null;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  const pending = applyAction(state, [], 2, { type: 'proposeShot', mode: 'melee', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const paid = applyAction(pending, [], 1, use).state;
  const resolve = (save: number) => withRecordedMatchRandom([6, 6, save, 6], () => applyAction(paid, [], 1, { type: 'approve' }));
  const saved = resolve(6);
  assert.equal(saved.state.models?.[0].wounds, 1);
  assert.equal(saved.state.models?.[1].wounds, attacker.wounds - Number(rule === 'Brutal Attrition'));
  const slain = resolve(1);
  assert.equal(slain.state.models?.[0].wounds, 0);
  assert.equal(slain.state.models?.[1].wounds, attacker.wounds - 1);
});

test('Grip of the Walking Pox credits a retaliation kill to surviving Poxwalkers', () => {
  const rule = 'Grip of the Walking Pox';
  const state = lethalFixture('Shamblerot Vectorium', ['POXWALKERS'], 'Poxwalkers');
  state.phase = 4;
  state.active = 2;
  state.fightMovement = { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  state.fightActivation = { phase: '1:2:4', unit: '2-0' };
  const [defender, attacker] = state.models!;
  state.armies![1]![0].models[0].rules = ['Curse of the Walking Pox'];
  state.armies![1]![0].models[0].count = 2;
  state.models!.push({ ...defender, id: '1-0-0-1', position: { x: 20, y: 21 } });
  attacker.position = { x: 21, y: 20 };
  attacker.wounds = 1;
  attacker.keywords = ['INFANTRY'];
  defender.wounds = 1;
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].weapons![0].range = null;
  const pending = applyAction(state, [], 2, { type: 'proposeShot', mode: 'melee', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const paid = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const resolved = withRecordedMatchRandom([6, 6, 1, 6], () => applyAction(paid, [], 1, { type: 'approve' })).state;
  assert.equal(resolved.models?.find(model => model.id === attacker.id)?.wounds, 0);
  assert.deepEqual(resolved.reanimation?.queue[0]?.eligibleModels, [defender.id]);
});

test('Specimens For The Spider rerolls character wounds and tests one witness or every witness after killing the warlord', () => {
  const rule = 'Specimens For The Spider';
  for (const warlord of [false, true]) {
    const state = lethalFixture('Creations of Bile', ['HERETIC ASTARTES', 'INFANTRY']);
    state.phase = 4;
    state.scores![1]!.cp = 2;
    state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    const [source, target] = state.models!;
    const weapon = state.armies![1]![0].models[0].weapons![0];
    weapon.range = null;
    target.position = { x: 21, y: 20 };
    target.wounds = 1;
    target.keywords = warlord ? ['CHARACTER', 'WARLORD'] : ['CHARACTER'];
    for (const [index, y] of [[1, 23], [2, 24]]) {
      state.armies![2]!.push({ name: 'Witness', models: [{ ...enemy, leadership: 7, keywords: ['INFANTRY'] }] });
      state.models!.push({ ...target, id: '2-' + index + '-0-0', keywords: ['INFANTRY'], position: { x: 22, y } });
    }
    const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
    assert.equal(attackBoostRollEffects(paid, source, [target], weapon)?.wound, rule);
    assert.equal(attackBoostRollEffects(paid, source, [state.models![2]], weapon)?.wound, undefined);
    const pending = applyAction(paid, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: target.id, weapon: 0 }).state;
    const resolved = withRecordedMatchRandom([5, 1, 6, 1, ...(warlord ? [1, 1, 1, 1] : [])],
      () => applyAction(pending, [], 2, { type: 'approve' })).state;
    assert.equal(resolved.models?.[1].wounds, 0);
    if (warlord) assert.deepEqual(resolved.battleShockResults?.map(entry => entry.unit), ['2-1', '2-2']);
    else {
      assert.ok(resolved.spiderSpecimens);
      const picked = withRecordedMatchRandom([1, 1], () => applyAction(resolved, [], 1,
        { type: 'resolveSpiderSpecimens', target: '2-2' })).state;
      assert.deepEqual(picked.battleShockResults?.map(entry => entry.unit), ['2-2']);
    }
  }
});

for (const [rule, phase] of [['Chosen for Glory', 2], ['Crazed Focus', 2], ['Infernal Sacrifice', 4]] as const)
  test(rule + ' resolves a Desperate Pact before offering its conditional effects', () => {
    const state = lethalFixture('Chaos Cult', ['HERETIC ASTARTES', 'DAMNED']);
    const [source, target] = state.models!;
    source.wounds = source.maxWounds = 10;
    state.phase = phase;
    state.armies![1]![0].models[0].leadership = 7;
    const weapon = state.armies![1]![0].models[0].weapons![0];
    if (phase === 4) weapon.range = null;
    const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
    for (const passed of [false, true]) {
      const rolls = passed ? [4, 4] : [1, 1, 4];
      if (rule === 'Infernal Sacrifice') rolls.push(2);
      const paid = withRecordedMatchRandom(rolls, () => applyAction(state, [], 1, use)).state;
      assert.equal(paid.scores?.[1]?.cp, 0);
      assert.equal(paid.models?.[0].wounds, 10 - (passed ? 0 : 2) - Number(rule === 'Infernal Sacrifice'));
      const effects = attackBoostRollEffects(paid, source, [target], weapon);
      if (rule === 'Chosen for Glory') {
        assert.equal(effects?.hit, rule);
        assert.equal(effects?.wound, passed ? rule : undefined);
      } else {
        assert.equal(effects?.strengthBonus, passed ? 1 : undefined);
        if (rule === 'Crazed Focus') assert.equal(effects?.apBonus, true);
        else assert.equal(effects?.attackBonus, 1);
      }
    }
  });

test('Fleshy Curse checks the Shooting opening, visibility and range, then uses all three Psychic damage tiers', () => {
  const rule = 'Fleshy Curse';
  const state = lethalFixture('Cabal of Chaos', ['HERETIC ASTARTES', 'PSYKER']);
  const target = state.models![1];
  target.wounds = target.maxWounds = 9;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], enemyTarget: '2-0' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  state.phaseOpening = movementPhaseKey(state);
  const blocked = structuredClone(state);
  blocked.layout = { id: 'opaque', name: 'Opaque', objectives: [], terrain: [
    { name: 'Wall', category: 'dense', height: 6, platforms: [],
      polygon: [{ x: 24, y: 17 }, { x: 26, y: 17 }, { x: 26, y: 23 }, { x: 24, y: 23 }] },
  ] };
  assert.throws(() => applyAction(blocked, [], 1, use), new RegExp(rule));
  const far = structuredClone(state);
  far.models![1].position = { x: 40, y: 20 };
  assert.throws(() => applyAction(far, [], 1, use), new RegExp(rule));
  for (const [rolls, damage] of [[[1], 1], [[2, 4], 2], [[5, 4, 6], 5]] as const) {
    const used = withRecordedMatchRandom([...rolls], () => applyAction(state, [], 1, use));
    assert.equal(used.state.models?.[1].wounds, target.wounds - damage);
    assert.equal(used.state.scores?.[1]?.cp, 0);
    assert.match(used.label, /Fleshy Curse \(Psychic\)/);
  }
});

for (const [rule, detachment, keywords, distance] of [
  ['Horrific Incursion', 'Nightmare Hunt', ['HERETIC ASTARTES', 'INFANTRY'], 12],
  ['Warp-twisted Terrors', 'Murdertalon Raiders', ['HERETIC ASTARTES', 'WARP TALONS'], 9],
] as const) test(rule + ' requires its own movement trigger and forces Battle-shock at −1', () => {
  const state = lethalFixture(detachment, [...keywords]);
  state.phase = 1;
  const target = state.models![1];
  target.position = { x: 20 + distance, y: 20 };
  target.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].leadership = 7;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], enemyTarget: '2-0' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  if (rule === 'Horrific Incursion') state.arrivals = { '1-0': { method: 'reserve', round: 1, active: 1, phase: 1 } };
  else state.lastMovement = { phase: '1:1:1', units: ['1-0'] };
  for (const excluded of ['MONSTER', 'VEHICLE']) {
    target.keywords.push(excluded);
    assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    target.keywords.pop();
  }
  const paid = withRecordedMatchRandom([3, 4], () => applyAction(state, [], 1, use)).state;
  assert.equal(paid.models?.[1].battleShocked, true);
  assert.equal(paid.battleShockResults?.at(-1)?.penalty, 1);
  assert.equal(paid.scores?.[1]?.cp, 0);
});

for (const [rule, detachment] of [['Sadistic Display', 'Nightmare Hunt'], ['Bloody Example', 'Dread Talons']] as const)
  test(rule + ' uses its own Fight destruction trigger and only shocks eligible visible units in range', () => {
    const state = lethalFixture(detachment, ['HERETIC ASTARTES', 'INFANTRY']);
    state.phase = 4;
    const [source, casualty] = state.models!;
    casualty.position = null;
    casualty.wounds = 0;
    casualty.keywords = rule === 'Bloody Example' ? ['CHARACTER'] : ['INFANTRY'];
    const close = { ...casualty, id: '2-1-0-0', keywords: ['INFANTRY'], wounds: 1, position: { x: 25, y: 20 } };
    const heavy = { ...close, id: '2-2-0-0', keywords: ['VEHICLE'], position: { x: 25, y: 22 } };
    const far = { ...close, id: '2-3-0-0', position: { x: 38, y: 20 } };
    state.models!.push(close, heavy, far);
    state.armies![2]!.push(...[close, heavy, far].map(model => ({ name: model.unit,
      models: [{ ...enemy, keywords: model.keywords, leadership: 7 }] })));
    const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
    assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    state.manualStratagemCasualties = { phase: '1:1:4', models: [{ id: casualty.id,
      position: { x: 22, y: 20 }, destroyedByUnit: '1-1' }] };
    assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    state.manualStratagemCasualties.models[0].destroyedByUnit = '1-0';
    if (rule === 'Sadistic Display') {
      state.models!.push({ ...close, id: '2-0-0-1', position: { x: 21, y: 23 } });
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state.models!.pop();
    } else {
      casualty.keywords = [];
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      casualty.keywords = ['CHARACTER'];
    }
    const paid = withRecordedMatchRandom(rule === 'Sadistic Display' ? [2, 2] : [2, 2, 2, 2], () => applyAction(state, [], 1, use)).state;
    assert.equal(paid.scores?.[1]?.cp, 0);
    assert.equal(paid.models?.find(model => model.id === source.id)?.battleShocked ?? false, false);
    assert.deepEqual(paid.battleShockResults?.map(result => result.unit), rule === 'Sadistic Display' ? ['2-1'] : ['2-1', '2-2']);
  });

for (const source of ['Inspired Command', 'Snap To It'] as const) test(source + ' grants one extra order at the printed timing and without consuming the regular allowance', () => {
  const guard = ['ASTRA MILITARUM'];
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum',
    detachments: [guardOrderStratagems[source].detachment], roster: [
      { name: 'Officer', models: [{ ...shooter, keywords: [...guard, 'OFFICER'],
        officerOrders: { limit: 1, range: 6, targets: ['REGIMENT'] } }] },
      { name: 'Troops', models: [{ ...shooter, keywords: [...guard, 'REGIMENT'] }] },
    ] }).state;
  const phase = source === 'Snap To It' ? 1 : 0;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 2, round: 1, phase, phaseOpening: '1:2:' + phase,
    models: own.models!.map((model, index) => ({ ...model, position: { x: 20 + index * 4, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    guardOrderUses: { [own.models![0].id]: { round: 1, lastPhase: '1:1:0', count: 1 } } };
  const officer = state.models![0].id;
  const action = { type: 'issueGuardOrder', id: officer, target: '1-1', order: 'Take Aim!', source } as const;
  const wrongTime = source === 'Snap To It' ? { ...state, phaseOpening: undefined } : { ...state, active: 1 as const };
  assert.equal(guardOrderOptions(wrongTime, 1, officer, source), undefined);
  assert.throws(() => applyAction(state, [], 1, { ...action, target: '1-0' }));
  const issued = applyAction(state, [], 1, action);
  assert.match(issued.label, new RegExp(source));
  assert.equal(issued.state.scores?.[1]?.cp, 0);
  assert.deepEqual(issued.state.guardOrders?.['1-1'], ['Take Aim!']);
  assert.equal(issued.state.guardOrderUses?.[officer].count, 1);
  assert.equal(guardOrderOptions(issued.state, 1, officer, source), undefined);
});

test('Minefield responds to a completed enemy charge and rolls once per charging model', () => {
  const rule = 'Minefield';
  const state = lethalFixture('Siege Regiment', ['ASTRA MILITARUM', 'PLATOON']);
  state.phase = 3;
  state.active = 2;
  state.phaseOpening = '1:2:3';
  const [guard, charger] = state.models!;
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  const rolled = withRecordedMatchRandom([6, 6], () =>
    applyAction(paid, [], 2, { type: 'rollCharge', id: charger.id, targets: ['1-0'] })).state;
  assert.equal(rolled.chargeImpacts, undefined);
  const moved = applyAction(rolled, [], 2, { type: 'moveUnit', id: charger.id, position: { x: 21, y: 20 } }).state;
  assert.deepEqual(moved.chargeImpacts, [{ owner: 1, source: guard.id, rule, optional: false, targets: ['2-0'] }]);
  const outcome = withRecordedMatchRandom([5], () => applyAction(moved, [], 1, { type: 'resolveChargeImpact', target: '2-0',
    impact: { source: guard.id, rule } }));
  assert.equal(outcome.state.models![1].wounds, charger.wounds - 1);
  assert.equal(outcome.state.chargeImpacts, undefined);
  assert.match(outcome.label, /Minefield.*D6: 5/);
});

test('Ensnaring Trap charges a target within six inches and grants a charging Callidus +1 to wound for that turn', () => {
  const state = lethalFixture('Veiled Blade Elimination Force', ['AGENTS OF THE IMPERIUM', 'INFANTRY', 'CALLIDUS ASSASSIN']);
  state.active = 2;
  state.phase = 3;
  state.pending = { type: 'transition', approvals: [], reaction: 1 };
  const [source, target] = state.models!;
  target.position = { x: 25, y: 20 };
  const action = { type: 'rollCountercharge', mode: 'ensnaringTrap', id: source.id, targets: ['2-0'] } satisfies Parameters<typeof applyAction>[3];
  const rolled = withRecordedMatchRandom([5, 5], () => applyAction(state, [], 1, action));
  assert.match(rolled.label, /Ensnaring Trap/);
  assert.equal(rolled.state.scores?.[1]?.cp, 0);
  assert.equal(chargeLimit(rolled.state.charges!['1-0']), 10);
  const moved = applyAction(rolled.state, [], 1, { type: 'moveUnit', id: source.id, position: { x: 24, y: 20 } }).state;
  assert.equal(rosterStratagemActive(moved, 'Ensnaring Trap wound', source.id, true), true);
  assert.equal(rosterStratagemActive({ ...moved, active: 1 }, 'Ensnaring Trap wound', source.id, true), false);
  target.position = { x: 30, y: 20 };
  assert.throws(() => applyAction(state, [], 1, action), /Нет подходящих целей/);
});

for (const { keywords, penalty } of [
  { keywords: ['AGENTS OF THE IMPERIUM', 'GRENADES'], penalty: 1 },
  { keywords: ['VINDICARE ASSASSIN'], penalty: 2 },
]) test('Blind Grenades applies a ' + penalty + ' penalty before the declared enemy charge rolls', () => {
  const rule = 'Blind Grenades';
  const state = lethalFixture('Veiled Blade Elimination Force', keywords);
  state.active = 2;
  state.phase = 3;
  const [defender, attacker] = state.models!;
  attacker.position = { x: 25, y: 20 };
  const offered = applyAction(state, [], 2, { type: 'rollCharge', id: attacker.id, targets: ['1-0'] }).state;
  assert.equal(offered.charges?.['2-0'], undefined);
  assert.throws(() => applyAction(offered, [], 2, { type: 'declineChargeDeclarationStratagem' }), /стратагем/);
  const outcome = withRecordedMatchRandom([6, 6], () =>
    applyAction(offered, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }));
  assert.equal(outcome.state.charges?.['2-0']?.penalty, penalty);
  assert.equal(outcome.state.scores?.[1]?.cp, 0);
  assert.equal(outcome.state.pendingChargeDeclaration, undefined);
  assert.equal(outcome.state.models![0].id, defender.id);
});

test('Dread Crusaders resolves a penalized Battle-shock roll before the enemy charge roll', () => {
  const rule = 'Dread Crusaders';
  const state = lethalFixture('Vow-sworn Crusaders', ['ADEPTUS ASTARTES', 'INFANTRY']);
  state.active = 2;
  state.phase = 3;
  state.models![1].position = { x: 25, y: 20 };
  const offer = (state: Snapshot) => applyAction(state, [], 2, { type: 'rollCharge', id: state.models![1].id, targets: ['1-0'] }).state;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  const automatic = withRecordedMatchRandom([4, 3, 6, 6], () => applyAction(offer(state), [], 1, use)).state;
  assert.equal(automatic.battleShockResults?.at(-1)?.passed, false);
  assert.equal(automatic.models![1].battleShocked, true);
  assert.equal(automatic.pendingChargeDeclaration, undefined);
  assert.deepEqual(automatic.charges?.['2-0']?.dice, [6, 6]);
  const external = applyAction(offer({ ...state, externalForcedMorale: { 2: true } }), [], 1, use).state;
  assert.equal(external.scores?.[1]?.cp, 0);
  assert.equal(external.charges?.['2-0'], undefined);
  assert.equal(external.forcedMoraleWindow?.tests[0].penalty, 1);
  const choices = candidates({state: external, turnStart: state, actor: 2, layouts: []});
  const continued = withRecordedMatchRandom([4,4,6,6], () =>
    applyAction(external, [], 2, choices[0].action), true).state;
  assert.deepEqual(choices.map(c=>c.action.type), ['resolveForcedMorale']);
  assert.deepEqual(continued.charges?.['2-0']?.dice, [6,6]);
  assert.equal(continued.forcedMoraleWindow, undefined);
  assert.equal(continued.pendingChargeDeclaration, undefined);
  const resolved = withRecordedMatchRandom([6, 6], () => applyAction(external, [], 2, { type: 'resolveForcedMorale', dice: [4, 4] })).state;
  assert.equal(resolved.battleShockResults?.at(-1)?.passed, true);
  assert.equal(resolved.pendingChargeDeclaration, undefined);
  assert.deepEqual(resolved.charges?.['2-0']?.dice, [6, 6]);
});

for (const [rule, detachment, keywords] of [
  ['Photon Grenades', 'Kauyon', ['T’AU EMPIRE', 'GRENADES']],
  ['Grav-inhibitor Field', 'Retaliation Cadre', ['T’AU EMPIRE', 'BATTLESUIT']],
] as const) test(rule + ' resolves Battle-shock and its additional effect before the enemy charge roll', () => {
  const state = lethalFixture(detachment, [...keywords]);
  state.phase = 3;
  state.active = 2;
  state.models![1].position = { x: 25, y: 20 };
  state.externalForcedMorale = { 2: true };
  const offer = applyAction(state, [], 2, { type: 'rollCharge', id: state.models![1].id, targets: ['1-0'] }).state;
  const paid = applyAction(offer, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.forcedMoraleWindow?.rule, rule);
  const rolled = withRecordedMatchRandom([6, 6, 6], () => applyAction(paid, [], 2,
    { type: 'resolveForcedMorale', dice: [4, 4] })).state;
  assert.equal(rolled.battleShockResults?.at(-1)?.passed, true);
  assert.equal(rolled.pendingChargeDeclaration, undefined);
  if (rule === 'Photon Grenades') assert.equal(rolled.charges?.['2-0']?.penalty, 2);
  else assert.ok(rolled.floatingDeathDamage || rolled.models![1].wounds === state.models![1].wounds - 1);
});

test('Rites of Exorcism grants Devastating Wounds to Agents attacking the chosen Daemon only after a failed test', () => {
  const rule = 'Rites of Exorcism';
  const state = lethalFixture('Ordo Malleus, Daemon Hunters', ['AGENTS OF THE IMPERIUM', 'INQUISITOR']);
  const [inquisitor, daemon] = state.models!;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], enemyTarget: '2-0' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), /Rites of Exorcism/);
  daemon.keywords = ['DAEMON'];
  const passed = withRecordedMatchRandom([6, 6], () => applyAction(state, [], 1, use)).state;
  assert.equal(attackBoostWeaponGrant(passed, inquisitor, false, [daemon])?.devastatingWounds, undefined);
  const failed = withRecordedMatchRandom([1, 1], () => applyAction(state, [], 1, use)).state;
  assert.equal(failed.scores?.[1]?.cp, 0);
  assert.equal(attackBoostWeaponGrant(failed, inquisitor, false, [daemon])?.devastatingWounds, true);
  const anotherAgent = { ...inquisitor, id: '1-1-0-0', keywords: ['AGENTS OF THE IMPERIUM'] };
  assert.equal(attackBoostWeaponGrant(failed, anotherAgent, false, [daemon])?.devastatingWounds, true);
  assert.equal(attackBoostWeaponGrant(failed, { ...anotherAgent, keywords: ['ADEPTUS ASTARTES'] }, false, [daemon]), undefined);
  assert.equal(attackBoostWeaponGrant({ ...failed, phase: 3 }, inquisitor, false, [daemon])?.devastatingWounds, undefined);
});

test('Ordo Xenos Adaptive Tactics overrides an army choice only for the selected Deathwatch unit until next Command', () => {
  const rule = 'Adaptive Tactics';
  const state = lethalFixture('Ordo Xenos, Alien Hunters', ['DEATHWATCH']);
  state.phase = 0;
  state.combatDoctrines = { 1: { mode: 'assault', used: ['assault', 'tactical'], turn: 3 } };
  const source = state.models![0];
  const bystander = { ...source, id: '1-1-0-0' };
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'], doctrineMode: 'tactical' }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(missionTacticsActive(paid, source, 'tactical'), true);
  assert.equal(missionTacticsActive(paid, source, 'assault'), false);
  assert.equal(missionTacticsActive(paid, bystander, 'assault'), true);
  assert.equal(missionTacticsActive({ ...paid, active: 2 }, source, 'tactical'), true);
  assert.equal(missionTacticsActive({ ...paid, round: 2 }, source, 'tactical'), false);
  assert.equal(combatDoctrineActive(paid, source, 'tactical'), false);
});

test('Line of Fire bypasses melee targeting restrictions within twelve inches for non-Blast only', () => {
  const rule = 'Line of Fire';
  const state = lethalFixture('Ordo Hereticus, Purgation Force', ['ADEPTUS ARBITES']);
  const [attacker, target] = state.models!;
  target.keywords = ['INFANTRY'];
  state.models!.push({ ...attacker, id: '1-1-0-0', position: { x: 31, y: 20 } });
  assert.match(rangedEngagementIssue(state, attacker, false, false, [target], false)!, /связанной боем/);
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(rangedEngagementIssue(paid, attacker, false, false, [target], false), undefined);
  assert.match(rangedEngagementIssue(paid, attacker, false, false, [target], true)!, /связанной боем/);
  assert.match(rangedEngagementIssue(paid, { ...attacker, position: { x: 15, y: 20 } }, false, false, [target], false)!, /связанной боем/);
});

test('Orbital Oversight applies the shorter printed targeting range only to a Lone Operative unit', () => {
  const rule = 'Orbital Oversight';
  const state = lethalFixture('Veiled Blade Elimination Force', ['AGENTS OF THE IMPERIUM', 'INFANTRY']);
  state.active = 2;
  const [target, attacker] = state.models!;
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: target.id, weapon: 0 }).state;
  const paid = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.deepEqual(attackDefenceTargetRange(paid, [target]), { rule, range: 18 });
  paid.armies![1]![0].models[0].rules = ['Lone Operative'];
  assert.deepEqual(attackDefenceTargetRange(paid, [target]), { rule, range: 6 });
});

test('Callous Sacrifice opens shooting into the Platoon’s melee and queues one chosen friendly loss on a four', () => {
  const rule = 'Callous Sacrifice';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Siege Regiment'], roster: [
    { name: 'Firing squad', models: [shooter] },
    { name: 'Platoon', models: [{ ...shooter, keywords: ['ASTRA MILITARUM', 'PLATOON'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [{ ...enemy, keywords: ['INFANTRY'] }] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    models: ready.models!.map((model, index) => ({ ...model, position: { x: [30, 20, 21][index], y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [firing, platoon, target] = state.models!;
  const shoot = { type: 'proposeShot', attacker: firing.id, target: target.id, weapon: 0 } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, shoot), /связанной боем/);
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-1'] }).state;
  const pending = applyAction(paid, [], 1, shoot).state;
  const resolved = withRecordedMatchRandom([6, 6, 1, 4], () => applyAction(pending, [], 2, { type: 'approve' }));
  assert.equal(resolved.state.models![2].wounds, 7);
  assert.deepEqual(resolved.state.callousSacrificeLoss, { unit: '1-1', count: 1 });
  assert.equal(resolved.state.models![1].wounds, 2);
  assert.throws(() => applyAction(resolved.state, [], 1, { type: 'resolveCallousSacrificeLoss', id: firing.id }), /Callous Sacrifice/);
  const removed = applyAction(resolved.state, [], 1, { type: 'resolveCallousSacrificeLoss', id: platoon.id });
  assert.equal(removed.state.models![1].wounds, 0);
  assert.equal(removed.state.callousSacrificeLoss, undefined);
});

test('Sump-smog Screen changes attack skill, not armour, for its own unit and partially masked units', () => {
  const rule = 'Sump-smog Screen';
  const state = lethalFixture('Designation Force', ['ASTRA MILITARUM', 'INFANTRY', 'SMOKE']);
  state.active = 2;
  state.phaseOpening = '1:2:2';
  state.armies![2]![0].models[0].weapons![0].hit = 4;
  const [screen, attacker] = state.models!;
  screen.position = { x: 25, y: 20 };
  const protectedModel = { ...screen, id: '1-1-0-0', diameter: 50.8, width: 50.8, length: 50.8, position: { x: 20, y: 20 } };
  state.armies![1]!.push({ name: protectedModel.unit, models: [{ ...shooter, keywords: screen.keywords ?? [] }] });
  state.models!.push(protectedModel);
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(modelScreenCover(paid, attacker, screen), true);
  assert.equal(visibleToShooter(paid, attacker, protectedModel), true);
  assert.equal(modelScreenCover(paid, attacker, protectedModel), true);
  for (const victim of [screen, protectedModel]) {
    const pending = applyAction(paid, [], 2, { type: 'proposeShot', attacker: attacker.id, target: victim.id, weapon: 0 }).state;
    const result = withRecordedMatchRandom([5, 6, 6, 6, 6], () => applyAction(pending, [], 1, { type: 'approve' }));
    const pool = result.state.lastShot?.dicePools?.[0];
    assert.equal(pool?.hit.threshold, 5);
    assert.equal(pool?.saves[0]?.threshold, 5);
  }
  const differentAngle = { ...attacker, position: { x: 23, y: 28 } };
  assert.equal(modelScreenCover(paid, differentAngle, protectedModel), false);
  assert.equal(modelScreenCover({ ...paid, phase: 3 }, attacker, protectedModel), false);
});

test('Stalwart Protector can choose a vehicle that is not targeted and protects screened Infantry only', () => {
  const rule = 'Stalwart Protector';
  const state = lethalFixture('Combined Arms', ['ASTRA MILITARUM', 'VEHICLE']);
  state.armies![2]![0].models[0].weapons![0].hit = 4;
  state.active = 2;
  const [screen, attacker] = state.models!;
  screen.position = { x: 25, y: 20 };
  const keywords = ['ASTRA MILITARUM', 'INFANTRY'];
  state.armies![1]!.push({ name: 'Infantry', models: [{ ...shooter, keywords }] });
  const protectedModel = { ...screen, keywords, id: '1-1-0-0', diameter: 50.8, width: 50.8, length: 50.8,
    position: { x: 20, y: 20 } };
  state.models!.push(protectedModel);
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: protectedModel.id, weapon: 0 }).state;
  assert.deepEqual(rosterStratagemTargets(pending, 1, rule).map(option => option.unit), ['1-0']);
  const paid = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(modelScreenCover(paid, attacker, protectedModel), true);
  assert.equal(modelScreenCover(paid, attacker, { ...protectedModel, keywords: ['ASTRA MILITARUM', 'VEHICLE'] }), false);
  assert.equal(modelScreenCover(paid, attacker, screen), false);
  const resolved = withRecordedMatchRandom([6, 6, 4], () => applyAction(paid, [], 1, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.hit.threshold, 5);
  assert.equal(resolved.lastShot?.dicePools?.[0]?.saves[0]?.threshold, 5);
  assert.equal(resolved.lastShot?.dicePools?.[0]?.saves[0]?.saved, false);

  const mixed = structuredClone(paid);
  const exposed = { ...protectedModel, id: '1-1-0-1', position: { x: 20, y: 25 } };
  mixed.models!.push(exposed);
  const masked = mixed.models!.find(model => model.id === protectedModel.id)!;
  masked.wounds = 1;
  assert.equal(modelScreenCover(mixed, attacker, exposed), false);
  const allocated = withRecordedMatchRandom([6, 6, 4], () => applyAction(mixed, [], 1, { type: 'approve' })).state;
  const pool = allocated.lastShot?.dicePools?.[0];
  assert.equal(pool?.hit.threshold, 4); // No unit-wide penalty for uncertain allocations.
  assert.equal(pool?.saves[0]?.id, masked.id);
  assert.equal(pool?.saves[0]?.threshold, 5); // Never fall back to a 10e armour bonus.
});

test('On My Position hits every engaged enemy independently, then the friendly Regiment', () => {
  const rule = 'On My Position';
  const state = lethalFixture('Bridgehead Strike', ['ASTRA MILITARUM', 'REGIMENT']);
  state.phase = 3;
  state.active = 2;
  const [guard, enemy] = state.models!;
  guard.wounds = guard.maxWounds = 8;
  enemy.position = { x: 21, y: 20 };
  state.models!.push({ ...enemy, id: '2-1-0-0', position: { x: 19, y: 20 } });
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, action), /On My Position/);
  state.pending = { type: 'transition', approvals: [2], reaction: null };
  const result = withRecordedMatchRandom([1, 2, 4, 1, 3, 5], () => applyAction(state, [], 1, action));
  assert.deepEqual(result.state.models!.map(model => model.wounds), [2, 8, 4]);
  assert.equal(result.state.scores?.[1]?.cp, 0);
  assert.deepEqual(result.state.pending, { type: 'transition', approvals: [], reaction: null });
});

test('Reinforcements creates a full-strength Regiment in Strategic Reserves once per battle without its attached Character', () => {
  const rule = 'Reinforcements!';
  const infantry = { ...shooter, keywords: ['ASTRA MILITARUM', 'INFANTRY', 'REGIMENT'], count: 2 };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Combined Arms'], roster: [
    { name: 'Regiment', models: [infantry, { ...shooter, keywords: ['ASTRA MILITARUM', 'INFANTRY', 'CHARACTER'], sourceUnit: 'Leader' }] },
  ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 2, round: 2, phase: 2,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } },
    models: own.models!.map((model, index) => ({ ...model, wounds: index === 0 ? 0 : model.wounds,
      position: { x: 20 + index, y: 20 } })),
  };
  const action = { type: 'useDrawnToTheSlaughter', rule, unit: '1-0' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, action), /Reinforcements/);
  const bodyguardsDestroyed = applyAction(state, [], 1, { type: 'setWounds', id: state.models![1].id, wounds: 0 }).state;
  assert.throws(() => applyAction(bodyguardsDestroyed, [], 1, action), /Reinforcements/);
  const shocked = { ...bodyguardsDestroyed, models: bodyguardsDestroyed.models!.map((m, i) => i === 2 ? { ...m, battleShocked: true } : m) };
  const destroyedShocked = applyAction(shocked, [], 1, { type: 'setWounds', id: state.models![2].id, wounds: 0 }).state;
  assert.throws(() => applyAction(destroyedShocked, [], 1, action), /Reinforcements/);
  const destroyed = applyAction(bodyguardsDestroyed, [], 1, { type: 'setWounds', id: state.models![2].id, wounds: 0 }).state;
  const paid = applyAction(destroyed, [], 1, action).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.deepEqual(paid.setup?.formations?.[1]?.reserves, [1]);
  assert.deepEqual(paid.models!.filter(model => model.id.startsWith('1-1-')).map(model => [model.wounds, model.position]),
    [[2, null], [2, null]]);
  assert.equal(paid.models![2].wounds, 0);
  const later = { ...destroyed, detachmentStratagemUses: paid.detachmentStratagemUses };
  assert.throws(() => applyAction(later, [], 1, action), /Reinforcements/);
});

test('Inspirational Battle canticles clears one nearby friendly Battle-shock at Command opening', () => {
  const rule = 'Inspirational Battle canticles';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Chorus of Condemnation'],
    roster: ['Exorcist', 'Nearby', 'Distant'].map((name, index) => ({ name, models: [{
      ...shooter, name, keywords: index ? ['ADEPTA SORORITAS'] : ['ADEPTA SORORITAS', 'EXORCIST'],
    }] })) }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 2, round: 1, phase: 0, phaseOpening: '1:2:0',
    models: own.models!.map((model, index) => ({ ...model, battleShocked: index > 0, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], beneficiaries: ['1-1'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, { ...use, beneficiaries: ['1-2'] }), /Inspirational Battle canticles/);
  assert.throws(() => applyAction({ ...state, phaseOpening: undefined }, [], 1, use), /Inspirational Battle canticles/);
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.models![1].battleShocked, false);
  assert.equal(paid.models![2].battleShocked, true);
});

test('Order the Advance grants a free reroll only to selected Astra Militarum units in range at activation', () => {
  const rule = 'Order the Advance';
  const guard = ['ASTRA MILITARUM'];
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum', detachments: ['Armoured Infantry'],
    roster: [0, 1, 2].map(index => ({ name: 'Guard ' + index, models: [{
      ...shooter, keywords: index ? guard : [...guard, 'OFFICER'],
    }] })) }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 1, phaseOpening: '1:1:1',
    models: own.models!.map((model, index) => ({ ...model, position: { x: 20 + index * 5, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], beneficiaries: ['1-1'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, { ...use, beneficiaries: ['1-2'] }), /Order the Advance/);
  const paid = applyAction(state, [], 1, use).state;
  const beneficiary = paid.models![1];
  const rolled = withRecordedMatchRandom([1], () => applyAction(paid, [], 1, { type: 'rollAdvance', id: beneficiary.id })).state;
  assert.equal(rolled.leaderAdvanceWindow, '1-1');
  const rerolled = withRecordedMatchRandom([5], () => applyAction(rolled, [], 1, { type: 'rerollLeaderAdvance', id: beneficiary.id }));
  assert.equal(rerolled.state.advances?.['1-1'].roll, 5);
  assert.equal(rerolled.state.scores?.[1]?.cp, 0);
  assert.match(rerolled.label, /Order the Advance/);
  assert.throws(() => applyAction(rerolled.state, [], 1, { type: 'rerollLeaderAdvance', id: beneficiary.id }), /недоступен/);
});

test('Over the Top binds to the selected Officer and issues one movement order to multiple distant Infantry Regiments', () => {
  const rule = 'Over the Top';
  const guard = ['ASTRA MILITARUM'];
  const infantry = ['INFANTRY', 'REGIMENT'];
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum', detachments: ['Siege Regiment'], roster: [
    { name: 'Officer', models: [{ ...shooter, keywords: [...guard, 'INFANTRY', 'OFFICER'],
      officerOrders: { limit: 1, range: 6, targets: ['REGIMENT'] } }] },
    ...[infantry, infantry, ['REGIMENT']].map((keywords, index) => ({ name: 'Guard ' + index,
      models: [{ ...shooter, keywords: [...guard, ...keywords] }] })),
  ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0, phaseOpening: '1:1:0',
    models: own.models!.map((model, index) => ({ ...model, position: { x: 15 + index * 10, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } };
  const officer = state.models![0].id;
  assert.equal(guardOrderOptions(state, 1, officer), undefined);
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'], officer }).state;
  assert.deepEqual(guardOrderOptions(paid, 1, officer, rule)?.targets.map(target => target.id), ['1-1', '1-2']);
  const order = { type: 'issueGuardOrder', id: officer, target: '1-1', additionalTargets: ['1-2'],
    order: 'Move! Move! Move!', source: rule } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(paid, [], 1, { ...order, additionalTargets: ['1-3'] }));
  const issued = applyAction(paid, [], 1, order);
  assert.equal(issued.state.guardOrderUses?.[officer].count, 1);
  assert.deepEqual(issued.state.guardOrders, { '1-1': ['Move! Move! Move!'], '1-2': ['Move! Move! Move!'] });
  assert.equal(issued.state.scores?.[1]?.cp, 0);
});

for (const [starting, remaining] of [[3, 1], [3, 2], [1, 0], [3, 3]]) {
  test('Callous Sacrifice counts actual lost wounds in manual shooting (' + starting + ' → ' + remaining + ')', () => {
    const rule = 'Callous Sacrifice';
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Siege Regiment'], roster: [
      { name: 'Firing squad', models: [shooter] },
      { name: 'Platoon', models: [{ ...shooter, keywords: ['ASTRA MILITARUM', 'PLATOON'] }] },
    ] }).state;
    const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [{ ...enemy, keywords: ['INFANTRY'] }] }] }).state;
    const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
      models: ready.models!.map((m, i) => ({ ...m, ...(i === 2 ? { wounds: starting } : {}), position: { x: [30, 20, 21][i], y: 20 } })),
      scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
    const [firing, platoon, target] = state.models!;
    const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-1'] }).state;
    const pending = applyAction(paid, [], 1, { type: 'proposeManualShooting', attacker: firing.id,
      targets: [{ unit: '2-0', hit: true, weapons: [{ model: firing.id, index: 0 }] }],
      remaining: remaining < starting ? [{ id: target.id, wounds: remaining }] : [] }).state;
    const faces = remaining === 1 ? [3, 4] : remaining < starting ? [4] : [6, 6, 6];
    const result = withRecordedMatchRandom(faces, () => applyAction(pending, [], 2, { type: 'approve' }));
    assert.equal(result.state.models!.find(m => m.id === target.id)!.wounds, remaining);
    assert.equal(result.state.models!.find(m => m.id === platoon.id)!.wounds, platoon.wounds);
    if (remaining < starting) {
      assert.deepEqual(result.state.callousSacrificeLoss, { unit: '1-1', count: 1 });
      assert.ok(result.label.includes('D6: ' + faces.join(', ') + ' · снять моделей: 1'));
    } else {
      assert.equal(result.state.callousSacrificeLoss, undefined);
      assert.ok(!result.label.includes('Callous Sacrifice'));
    }
  });
}

test('Vox-relay lets an embarked officer order a distant non-Titanic Transport', () => {
  const rule = 'Vox-relay';
  const guard = ['ASTRA MILITARUM'];
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum', detachments: ['Mechanised Assault'], roster: [
    { name: 'Officer', models: [{ ...shooter, keywords: [...guard, 'INFANTRY', 'OFFICER'],
      officerOrders: { limit: 1, range: 6, targets: ['REGIMENT'] } }] },
    ...['Carrier', 'Distant transport', 'Titanic transport'].map((name, index) => ({ name, models: [{
      ...shooter, keywords: [...guard, 'TRANSPORT', ...(index === 2 ? ['TITANIC'] : [])],
    }] })),
  ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: own.models!.map((model, index) => ({ ...model, position: index ? { x: 12 + index * 10, y: 20 } : null })),
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [{ unit: 0, transport: own.models![1].id }] }, 2: { reserves: [], passengers: [] },
    } }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const officer = state.models![0];
  assert.equal(guardOrderOptions(state, 1, officer.id), undefined);
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.deepEqual(guardOrderOptions(paid, 1, officer.id)?.targets.map(target => target.id), ['1-1', '1-2']);
  const result = applyAction(paid, [], 1, { type: 'issueGuardOrder', id: officer.id, target: '1-2', order: 'Take Aim!' });
  assert.match(result.label, /Vox-relay/);
  assert.equal(result.state.scores?.[1]?.cp, 0);
  assert.equal(hasGuardOrder(result.state, result.state.models![2], 'Take Aim!'), true);
  assert.equal(guardOrderOptions(result.state, 1, officer.id), undefined);
});

test('Flexible Command expands only selected officers to both order categories in this Command phase', () => {
  const rule = 'Flexible Command';
  const guard = ['ASTRA MILITARUM'];
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum', detachments: ['Combined Arms'], roster: [
    ...Array.from({ length: 4 }, (_, index) => ({ name: 'Officer ' + index, models: [{
      ...shooter, keywords: [...guard, 'OFFICER'], officerOrders: { limit: 1, range: 6, targets: ['REGIMENT'] },
    }] })),
    { name: 'Tank', models: [{ ...shooter, keywords: [...guard, 'SQUADRON'] }] },
  ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0,
    models: own.models!.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })),
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } };
  const action = { type: 'useRosterStratagem', rule, units: ['1-0', '1-1', '1-2'] } satisfies Parameters<typeof applyAction>[3];
  assert.equal(guardOrderOptions(state, 1, state.models![0].id), undefined);
  assert.throws(() => applyAction(state, [], 1, { ...action, units: ['1-0', '1-4'] }), /Flexible Command/);
  const paid = applyAction(state, [], 1, action).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  for (const model of state.models!.slice(0, 3)) {
    assert.deepEqual(guardOrderOptions(paid, 1, model.id)?.targets.map(target => target.id), ['1-4']);
  }
  assert.equal(guardOrderOptions(paid, 1, state.models![3].id), undefined);
  assert.equal(guardOrderOptions({ ...paid, phase: 1 }, 1, state.models![0].id), undefined);
});

test('Coordinated Action shares orders in both directions and checks partner range, visibility and expiry', () => {
  const rule = 'Coordinated Action';
  const guard = ['ASTRA MILITARUM'];
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Astra Militarum', detachments: ['Combined Arms'], roster: [
    { name: 'Regiment', models: [{ ...shooter, keywords: [...guard, 'REGIMENT'] }] },
    { name: 'Squadron', models: [{ ...shooter, keywords: [...guard, 'SQUADRON'] }] },
  ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 2, round: 1, phase: 1, phaseOpening: '1:2:1',
    models: own.models!.map((model, index) => ({ ...model, position: { x: 20 + index * 4, y: 20 } })),
    guardOrders: { '1-0': ['Take Aim!'], '1-1': ['Take Cover!'] }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const action = { type: 'useRosterStratagem', rule, units: ['1-0', '1-1'] } satisfies Parameters<typeof applyAction>[3];
  const distant = structuredClone(state);
  distant.models![1].position = { x: 33, y: 20 };
  assert.throws(() => applyAction(distant, [], 1, action), /Coordinated Action/);
  const blocked: Snapshot = { ...state, layout: { id: 'dense', name: 'Dense', objectives: [], terrain: [{
    name: 'Wall', category: 'dense', height: 5, platforms: [],
    polygon: [{ x: 22, y: 16 }, { x: 23, y: 16 }, { x: 23, y: 24 }, { x: 22, y: 24 }],
  }] } };
  assert.throws(() => applyAction(blocked, [], 1, action), /Coordinated Action/);
  assert.throws(() => applyAction(state, [], 1, { ...action, units: ['1-0'] }), /Coordinated Action/);
  const paid = applyAction(state, [], 1, action).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(hasGuardOrder(paid, paid.models![0], 'Take Cover!'), true);
  assert.equal(hasGuardOrder(paid, paid.models![1], 'Take Aim!'), true);
  assert.equal(hasGuardOrder({ ...paid, phase: 2 }, paid.models![1], 'Take Aim!'), false);
});

test('Close-range Detection exposes only visible enemies within 6 inches of the selected observer unit', () => {
  const rule = 'Close-range Detection';
  const state = lethalFixture('Designation Force', ['ASTRA MILITARUM', 'INFANTRY']);
  const [, target] = state.models!;
  target.position = { x: 25, y: 20 };
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.equal(rosterStratagemTargets(state, 1, rule).length, 0);
  state.phaseOpening = '1:1:2';
  const paid = applyAction(state, [], 1, action).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(increasedDetectionRange(paid, 1, target), 3);
  const far = structuredClone(paid);
  far.models![1].position = { x: 34, y: 20 };
  assert.equal(increasedDetectionRange(far, 1, far.models![1]), 0);
  const blocked = { ...paid, layout: { id: 'dense', name: 'Dense', objectives: [], terrain: [{
    name: 'Wall', category: 'dense' as const, height: 5, platforms: [],
    polygon: [{ x: 22, y: 16 }, { x: 23, y: 16 }, { x: 23, y: 24 }, { x: 22, y: 24 }],
  }] } };
  assert.equal(increasedDetectionRange(blocked, 1, target), 0);
  assert.equal(increasedDetectionRange({ ...paid, phase: 3 }, 1, target), 0);
});

test('Close-range Detection recognizes the plural Scout Sentinels keyword, not other vehicles', () => {
  const rule = 'Close-range Detection';
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  for (const keyword of ['SCOUT SENTINEL', 'SCOUT SENTINELS', 'ARMOURED SENTINELS', 'CHIMERA']) {
    const state = lethalFixture('Designation Force', ['ASTRA MILITARUM', 'VEHICLE', keyword]);
    state.phaseOpening = '1:1:2';
    state.models![1].position = { x: 25, y: 20 };
    const expected = keyword.startsWith('SCOUT ');
    assert.equal(rosterStratagemTargets(state, 1, rule).length, expected ? 1 : 0, keyword);
    if (!expected) { assert.throws(() => applyAction(state, [], 1, action), /Close-range Detection/); continue; }
    const paid = applyAction(state, [], 1, action).state;
    assert.equal(paid.scores?.[1]?.cp, 0);
    assert.equal(increasedDetectionRange(paid, 1, state.models![1]), 3);
  }
});

test('Skyborne Surveillance extends detection only after a Ravenwing unit has shot', () => {
  const rule = 'Skyborne Surveillance';
  const state = lethalFixture('Darkflight Pursuit', ['RAVENWING', 'FLY']);
  const [source, target] = state.models!;
  target.position = { x: 25, y: 20 };
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  const paid = applyAction(shot, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(increasedDetectionRange(paid, 1, target), 3);
  assert.equal(increasedDetectionRange({ ...paid, phase: 3 }, 1, target), 0);
  const obscured: Snapshot = { ...paid, layout: { id: 'wall', name: 'Wall', objectives: [], terrain: [{
    name: 'Wall', category: 'dense', height: 5, platforms: [],
    polygon: [{ x: 22, y: 16 }, { x: 23, y: 16 }, { x: 23, y: 24 }, { x: 22, y: 24 }],
  }] } };
  assert.equal(increasedDetectionRange(obscured, 1, target), 0);
});

test('Purgation Push lets Gravis move to an objective after shooting and prohibits charge and embark', () => {
  const rule = 'Purgation Push';
  const state = lethalFixture('Gravis Linebreaker Force', ['GRAVIS']);
  const [source, target] = state.models!;
  state.layout = { id: 'objective', name: 'Objective', terrain: [], objectives: [{ name: 'Objective', marker: { x: 27, y: 20 } }] };
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), /Purgation Push/);
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  const paid = applyAction(shot, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.proximityMove?.options[0]?.limit, 5);
  assert.equal(paid.rosterStratagemEffects?.['Embark prohibited:1-0'], String(cpTurn(paid)));
  assert.throws(() => applyAction(paid, [], 1, { type: 'finishProximityMove', unit: '1-0',
    moves: [{ id: source.id, position: { x: 21, y: 20 } }] }), /Purgation Push/);
  const moved = applyAction(paid, [], 1, { type: 'finishProximityMove', unit: '1-0',
    moves: [{ id: source.id, position: { x: 25, y: 20 } }] }).state;
  assert.equal(moved.models![0].position?.x, 25);
  assert.match(declareChargeIssue({ ...moved, phase: 3 }, 1, [moved.models![0]]) ?? '', /Перемещение после стрельбы/);
});

test('Final Hour protects ranged attacks and grants Hazardous only to reusable ranged weapons through the battle round', () => {
  const rule = 'Final Hour';
  const state = lethalFixture('Hammer of the Emperor', ['ASTRA MILITARUM', 'SQUADRON']);
  state.phase = 0;
  const [model] = state.models!;
  model.maxWounds = 4;
  const weapon = shooter.weapons![0];
  state.armies![1]![0].models[0].weapons = [
    weapon, { ...weapon, name: 'Rocket', keywords: ['One Shot'] }, { ...weapon, name: 'Tracks', range: null },
  ];
  assert.deepEqual(rosterStratagemTargets(state, 1, rule), []);
  model.wounds = 1;
  assert.deepEqual(rosterStratagemTargets({ ...state, active: 2 }, 1, rule), []);
  model.keywords!.push('OFFICER');
  assert.deepEqual(rosterStratagemTargets(state, 1, rule), []);
  model.keywords!.pop();
  const active = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(active.scores?.[1]?.cp, 0);
  const opponentTurn = { ...active, active: 2 as const, phase: 2 };
  assert.deepEqual(boardModelProfile(opponentTurn, model)?.weapons?.map(profile => profile.keywords),
    [['Hazardous'], ['One Shot'], []]);
  assert.deepEqual(commandAttackPenaltyProtection(opponentTurn, model), { skill: true, hit: true, wound: false });
  assert.equal(commandAttackPenaltyProtection(opponentTurn, model, true), undefined);
  const nextRound = { ...opponentTurn, round: 2 };
  assert.equal(commandAttackPenaltyProtection(nextRound, model), undefined);
  assert.deepEqual(boardModelProfile(nextRound, model)?.weapons?.[0].keywords, []);
});

for (const [rule, card] of reactiveMovementStratagemEntries) test(rule + ' spends CP only when accepting an eligible move reaction', () => {
  const state = lethalFixture(card.detachment, [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? [])]);
  state.phase = 1;
  state.active = 2;
  const cost = card.cost ?? 1;
  state.scores![1]!.cp = cost;
  const [responder, mover] = state.models!;
  const move = { type: 'moveUnit' as const, id: mover.id, position: { x: 27, y: 20 } };
  const initialMove = applyAction(state, [], 2, { ...move, position: { x: 30, y: 21 } }).state;
  assert.equal(initialMove.proximityMove, undefined);
  const offered = card.afterReserve ? (() => {
    state.round = 2;
    state.setup = { sideWinner: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [0], passengers: [] },
    } };
    responder.position = { x: 16, y: 20 };
    mover.position = null;
    return applyAction(state, [], 2, { type: 'arriveUnit', id: mover.id,
      placements: [{ id: mover.id, position: { x: 5, y: 20 } }] }).state;
  })() : card.afterEngagedEnemyRetreat ? (() => {
    assert.equal(applyAction(state, [], 2, move).state.proximityMove, undefined);
    mover.position = { x: 21, y: 20 };
    if (rule === 'Blood-fuelled Cruelty') {
      state.rosterStratagemEffects = { 'Blood-fuelled Cruelty engagement:1-0:2-0': movementPhaseKey(state) };
    }
    const retreat = applyAction(state, [], 2, { type: 'declareFallBack', id: mover.id, mode: 'ordered' }).state;
    return applyAction(retreat, [], 2, { type: 'finishFallBack', unit: '2-0',
      moves: [{ id: mover.id, position: move.position }] }).state;
  })() : applyAction(state, [], 2, move).state;
  assert.equal(offered.proximityMove?.options[0]?.rule, rule);
  assert.equal(offered.scores?.[1]?.cp, cost);
  const frame = { state: offered, turnStart: state, layouts: [] };
  assert.deepEqual(candidates({ ...frame, actor: 2 }), []);
  const reaction = candidates({ ...frame, actor: 1 }).find(d => d.action.type === 'skipProximityMove');
  assert.ok(reaction);
  assert.equal(applyAction(offered, [], 1, reaction.action).state.proximityMove, undefined);
  const accept = { type: 'acceptProximityMove' as const, unit: '1-0', surgeTarget: card.surge ? '2-0' : undefined };
  assert.throws(() => applyAction(offered, [], 2, accept), /реакции/);
  const skipped = applyAction(offered, [], 1, { type: 'skipProximityMove', unit: '1-0' }).state;
  assert.equal(skipped.scores?.[1]?.cp, cost);
  const paid = withRecordedMatchRandom(rule === 'Blood-fuelled Cruelty' ? [4, 4] : [4], () => applyAction(offered, [], 1, accept)).state;
  const limit = rule === 'Blood-fuelled Cruelty' ? responder.movement : card.distance === 'D6' ? 4 : card.distance === 'D3+3' ? 5 : 6;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.proximityMove?.options[0]?.limit, limit);
  const startX = responder.position!.x;
  const destination = { x: rule === 'Predatory Pursuit' || rule === 'Blood-fuelled Cruelty' ? 23.98 :
    startX + limit * (card.surge || card.afterReserve ? 1 : -1), y: 20 };
  if (rule === 'Blood-fuelled Cruelty') assert.equal(paid.models?.[1].wounds, mover.wounds - 2);
  const finish = { type: 'finishProximityMove' as const, unit: '1-0',
    moves: [{ id: responder.id, position: destination }] };
  assert.throws(() => applyAction(paid, [], 1, { ...finish, moves: [{ id: responder.id, position: { x: startX - 1 - limit, y: 20 } }] }));
  const settled = applyAction(paid, [], 1, finish).state;
  assert.deepEqual(settled.models?.[0]?.position, destination);
  assert.equal(settled.proximityMove, undefined);
  if (card.fixedForKeywords || card.fixedWithTacticalDoctrine || card.fixedWithHaloOverride || card.fixedWhenLosingWager) {
    const improved = structuredClone(offered);
    if (card.fixedForKeywords) improved.models![0].keywords!.push(card.fixedForKeywords[0]);
    if (card.fixedWithTacticalDoctrine) improved.unitDoctrines = {
      '1-0': { turn: 3, modes: ['tactical'], additive: false },
    };
    if (card.fixedWithHaloOverride) improved.haloOverrides = {
      1: { turn: 2, mode: 'Muted Servomotors', targets: ['1-0'] },
    };
    if (card.fixedWhenLosingWager) improved.reaperWager = { 1: 'harlequins' };
    const fixed = applyAction(improved, [], 1, accept).state;
    assert.equal(fixed.proximityMove?.options[0]?.limit, 6);
    assert.equal(fixed.diceStats?.[1]?.d6?.count, undefined);
  }
  if (card.fixedNear) {
    const supported = structuredClone(offered);
    const support = { ...responder, id: '1-1-0-0', keywords: [card.fixedNear.keyword], position: { x: 20, y: 25 } };
    supported.models!.push(support);
    assert.equal(applyAction(supported, [], 1, accept).state.proximityMove?.options[0]?.limit, 6);
    support.position = { x: 20, y: 26.4 };
    assert.equal(withRecordedMatchRandom([4], () => applyAction(supported, [], 1, accept)).state.proximityMove?.options[0]?.limit, 4);
  }
  if (card.reserveWithDeepStrike) {
    const reserves = structuredClone(offered);
    reserves.setup = { sideWinner: 1, defender: 1, ready: [1, 2] };
    const reserve = { ...accept, reserve: true } as const;
    assert.throws(() => applyAction(reserves, [], 1, reserve), /Deep Strike/);
    reserves.armies![1]![0].models[0].rules = ['Deep Strike'];
    const withdrawn = applyAction(reserves, [], 1, reserve).state;
    assert.equal(withdrawn.proximityMove, undefined);
    assert.equal(withdrawn.models?.[0].position, null);
    assert.deepEqual(withdrawn.setup?.formations?.[1].reserves, [0]);
    assert.deepEqual(withdrawn.setup?.formations?.[1].deepStrike, [0]);
  }
});

test('Catalytic Stimulus uses actual wounds lost, costs 1 CP and rolls a Surge towards the closest enemy', () => {
  const state = lethalFixture('Court of the Phoenician', ['EMPEROR’S CHILDREN']);
  state.active = 2;
  const [defender, attacker] = state.models!;
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const approve = () => applyAction(pending, [], 1, { type: 'approve' }).state;
  assert.equal(withRecordedMatchRandom([6, 6, 6], approve).proximityMove, undefined);
  const offered = withRecordedMatchRandom([6, 6, 1], approve);
  assert.deepEqual(offered.proximityMove?.options[0]?.reactionRules, ['Catalytic Stimulus']);
  assert.equal(offered.models?.[0].wounds, 1);
  const accept = { type: 'acceptProximityMove' as const, unit: '1-0', reactionRule: 'Catalytic Stimulus', surgeTarget: '2-0' };
  assert.throws(() => applyAction(offered, [], 1, { ...accept, surgeTarget: '2-1' }), /цель Surge/);
  const paid = withRecordedMatchRandom([5], () => applyAction(offered, [], 1, accept)).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.proximityMove?.options[0]?.limit, 5);
  assert.equal(paid.proximityMove?.options[0]?.surgeTarget, '2-0');
});

test('Khaine’s Vengeance converts the declared Fall Back to Desperate Escape and applies the Battle-shock penalty', () => {
  const state = lethalFixture('Aspect Host', ['ASURYANI', 'ASPECT WARRIORS']);
  state.phase = 1;
  state.active = 2;
  const [source, target] = state.models!;
  target.position = { x: 21, y: 20 };
  const fallBack = { type: 'declareFallBack' as const, id: target.id, mode: 'ordered' as const };
  assert.equal(applyAction(state, [], 2, fallBack).state.fallBackInterruption, undefined);
  target.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  const offered = applyAction(state, [], 2, fallBack).state;
  const use = { type: 'resolveFallBackInterruption' as const, rule: 'Khaine’s Vengeance' as const, id: source.id };
  assert.equal(offered.fallBackInterruption?.options[0]?.rule, use.rule);
  const skipped = applyAction(offered, [], 1, { ...use, skip: true }).state;
  assert.equal(skipped.scores?.[1]?.cp, 1);
  assert.equal(skipped.fallBacks?.['2-0']?.mode, 'ordered');
  const forced = withRecordedMatchRandom([3], () => applyAction(offered, [], 1, use)).state;
  assert.equal(forced.scores?.[1]?.cp, 0);
  assert.equal(forced.fallBacks?.['2-0']?.mode, 'desperate');
  assert.equal(forced.models?.[1].wounds, target.wounds);
  target.battleShocked = true;
  const shocked = applyAction(state, [], 2, { ...fallBack, mode: 'desperate' }).state;
  const failed = withRecordedMatchRandom([3], () => applyAction(shocked, [], 1, use)).state;
  assert.equal(failed.models?.[1].wounds, target.wounds - 1);
});

for (const [rule, detachment, keyword] of [
  ['Mireslick', 'Tallyband Summoners', 'PLAGUE LEGIONS'],
  ['Soulrot Flux', 'Contagion Engines', 'CONTAGION ENGINE'],
] as const) test(rule + ' intercepts Fall Back before the retreat', () => {
  const state = lethalFixture(detachment, [keyword]);
  state.phase = 1;
  state.active = 2;
  const [source, target] = state.models!;
  target.position = { x: 21, y: 20 };
  target.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  const offered = applyAction(state, [], 2, { type: 'declareFallBack', id: target.id, mode: 'ordered' }).state;
  const use = { type: 'resolveFallBackInterruption', rule, id: source.id } as const;
  assert.equal(offered.fallBackInterruption?.options[0]?.rule, rule);
  const paid = withRecordedMatchRandom(rule === 'Mireslick' ? [1, 1] : [4, 3], () => applyAction(offered, [], 1, use));
  assert.equal(paid.state.scores?.[1]?.cp, 0);
  if (rule === 'Mireslick') {
    assert.equal(paid.state.stationaryDuringMovement?.['2-0'], cpTurn(paid.state));
    assert.ok(paid.label.includes('1+1'));
  } else {
    assert.equal(paid.state.models?.[1].wounds, target.wounds - 2);
    assert.equal(paid.state.fallBacks?.['2-0']?.mode, 'ordered');
  }
});

test('Inescapable Manifestations forces desperate escape with a Battle-shock penalty', () => {
  const rule = 'Inescapable Manifestations';
  const state = lethalFixture('Cavalcade of Chaos', ['LEGIONES DAEMONICA', 'MOUNTED']);
  state.phase = 1;
  state.active = 2;
  const [source, target] = state.models!;
  target.position = { x: 21, y: 20 };
  target.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  target.battleShocked = true;
  const offered = applyAction(state, [], 2, { type: 'declareFallBack', id: target.id, mode: 'desperate' }).state;
  assert.ok(offered.fallBackInterruption?.options.some(option => option.rule === rule));
  const paid = withRecordedMatchRandom([3], () => applyAction(offered, [], 1,
    { type: 'resolveFallBackInterruption', rule, id: source.id })).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.fallBacks?.['2-0']?.mode, 'desperate');
  assert.equal(paid.models?.find(model => model.id === target.id)?.wounds, target.wounds - 1);
});

test('Spiteful Demise uses the last destroyed model before its Deadly Demise roll', () => {
  const rule = 'Spiteful Demise';
  const state = lethalFixture('Shadow Legion', ['LEGIONES DAEMONICA', 'SLAANESH']);
  const [source, target] = state.models!;
  target.position = { x: 21, y: 20 };
  source.wounds = 0;
  source.position = null;
  state.deadlyDemise = [source.id];
  state.manualStratagemCasualties = { phase: movementPhaseKey(state), models: [{ id: source.id, position: { x: 20, y: 20 } }] };
  const result = withRecordedMatchRandom([4], () => applyAction(state, [], 1,
    { type: 'useBloodyVengeance', rule, unit: '1-0' }));
  assert.equal(result.state.scores?.[1]?.cp, 0);
  assert.equal(result.state.models?.[1].wounds, target.wounds - 3);
  assert.deepEqual(result.state.deadlyDemise, [source.id]);
  assert.match(result.label, /D6: 4\+2/);
});

test('Lords of Dread Spiteful Demise changes the actual Deadly Demise threshold to 4+', () => {
  const state = lethalFixture('Lords of Dread', ['CHAOS KNIGHTS', 'CHARACTER', 'VEHICLE']);
  const [knight, target] = state.models!;
  target.position = { x: 21, y: 20 };
  state.armies![1]![0].models[0].keywords!.push('DEADLY DEMISE 3');
  const lost = applyAction(state, [], 1, { type: 'setWounds', id: knight.id, wounds: 0 }).state;
  assert.deepEqual(lost.deadlyDemise, [knight.id]);
  const paid = applyAction(lost, [], 1, { type: 'useBloodyVengeance', rule: 'Spiteful Demise', unit: '1-0' }).state;
  const resolved = withRecordedMatchRandom([4], () => applyAction(paid, [], 1, { type: 'resolveDeadlyDemise', id: knight.id }));
  assert.match(resolved.label, /Spiteful Demise · 4\+/);
  assert.equal(resolved.state.scores?.[1]?.cp, 0);
  assert.doesNotMatch(resolved.label, /Unstable Payload/);
});

test('Profane Symbiosis empowers a fresh Knight in the closing window of an opponent phase', () => {
  const state = lethalFixture('Infernal Lance', ['CHAOS KNIGHTS', 'CHARACTER', 'VEHICLE']);
  state.active = 2;
  state.pending = { type: 'transition', approvals: [], reaction: null };
  const use = { type: 'useRosterStratagem', rule: 'Profane Symbiosis', units: ['1-0'] } as const;
  const result = withRecordedMatchRandom([6, 6], () => applyAction(state, [], 1, { ...use, units: [...use.units] }));
  assert.match(result.label, /Profane Symbiosis · Malefic Surge/);
  assert.equal(result.state.scores?.[1]?.cp, 0);
  assert.ok(result.state.maleficSurges?.['1-0']);
});

test('Coursing Thralls increases detection of the chosen visible enemy for the Shooting phase', () => {
  const state = lethalFixture('Iconoclast Fiefdom', ['DAMNED', 'INFANTRY']);
  const [source, target] = state.models!;
  state.phaseOpening = movementPhaseKey(state);
  const use = { type: 'useRosterStratagem', rule: 'Coursing Thralls', units: ['1-0'], enemyTarget: '2-0' } as const;
  const marked = applyAction(state, [], 1, { ...use, units: [...use.units] }).state;
  assert.equal(marked.scores?.[1]?.cp, 0);
  assert.equal(activePostShotEffects(marked, target.id).some(effect => effect.rule === use.rule), true);
  assert.equal(activePostShotEffects(marked, source.id).length, 0);
  assert.equal(activePostShotEffects({ ...marked, phase: 3 }, target.id).length, 0);
});

test('Leash of the Masters allows only the War Dog that finished shooting to start an action', () => {
  const rule = 'Leash of the Masters';
  const state = lethalFixture('Hunting Warpack', ['CHAOS KNIGHTS', 'WAR DOG']);
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, action));
  state.shootingCompletionStratagemWindow = { unit: '1-0', phase: movementPhaseKey(state) };
  const paid = applyAction(state, [], 1, action).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(unitActionPermissions(paid, '1-0').afterShooting, true);
  assert.equal(unitActionPermissions(paid, '2-0').afterShooting, false);
  assert.equal(unitActionPermissions({ ...paid, phase: 3 }, '1-0').afterShooting, false);
});

test('Avenge the Masters grants Damned Lethal Hits against the destroyed Knight’s killer', () => {
  const state = lethalFixture('Iconoclast Fiefdom', ['CHAOS KNIGHTS', 'VEHICLE']);
  const [casualty, enemy] = state.models!;
  state.armies![1]!.push({ name: 'Reprisal', models: [{ ...shooter, keywords: ['DAMNED'] }] });
  const reprisal = { ...casualty, id: '1-1-0-0', position: { x: 20, y: 24 }, keywords: ['DAMNED'] };
  state.models!.push(reprisal);
  const destroyed = applyAction(state, [], 1, { type: 'setWounds', id: casualty.id, wounds: 0 }).state;
  destroyed.manualStratagemCasualties!.models[0].destroyedByUnit = '2-0';
  const armed = applyAction(destroyed, [], 1, { type: 'useBloodyVengeance', rule: 'Avenge the Masters!', unit: '1-0' }).state;
  assert.equal(armed.scores?.[1]?.cp, 0);
  armed.round = 2;
  const shot = applyAction(armed, [], 1, { type: 'proposeShot', attacker: reprisal.id, target: enemy.id, weapon: 0 }).state;
  const report = withRecordedMatchRandom([6, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot;
  assert.equal(report?.automaticWounds, 1);
});

test('Vengeance of the Machine Cult grants Mechanicus Wound rerolls against the killer for the battle', () => {
  const rule = 'Vengeance of the Machine Cult';
  const state = lethalFixture('Questor Forgepact', ['IMPERIAL KNIGHTS', 'TITANIC']);
  const [knight, enemy] = state.models!;
  const ranger = { ...knight, id: '1-1-0-0', unit: 'Skitarii Rangers', position: { x: 20, y: 24 }, keywords: ['ADEPTUS MECHANICUS'] };
  state.armies![1]!.push({ name: ranger.unit, models: [{ ...shooter, keywords: ['ADEPTUS MECHANICUS'] }] });
  state.models!.push(ranger);
  const destroyed = applyAction(state, [], 1, { type: 'setWounds', id: knight.id, wounds: 0 }).state;
  const use = { type: 'useBloodyVengeance', rule, unit: '1-1', target: '2-0' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(destroyed, [], 1, use));
  destroyed.manualStratagemCasualties!.models[0].destroyedByUnit = '2-0';
  const armed = applyAction(destroyed, [], 1, use).state;
  assert.equal(armed.scores?.[1]?.cp, 0);
  armed.round = 3;
  const shot = applyAction(armed, [], 1, { type: 'proposeShot', attacker: ranger.id, target: enemy.id, weapon: 0 }).state;
  const reports = [71, 109, 713, 1211, 2217, 4782, 9171, 10293].map(seed =>
    withEvaluationSeed(seed, () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot);
  assert.ok(reports.some(report => report?.dicePools?.[0]?.woundRerolls.some(reroll => reroll.source === rule)));
});

test('Point-Blank Barrage permits Blast in the Knight’s own fight and causes mortal wounds on final hit rolls of one', () => {
  const rule = 'Point-Blank Barrage';
  const state = lethalFixture('Freeblade Company', ['IMPERIAL KNIGHTS', 'VEHICLE']);
  const [knight, enemy] = state.models!;
  enemy.position = { x: 21, y: 20 };
  state.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0], hit: 3, rulesText: '[Blast 1]', keywords: [] }];
  const shot = { type: 'proposeShot', attacker: knight.id, target: enemy.id, weapon: 0 } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, shot), /Blast/);
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const shared = structuredClone(paid);
  shared.models!.push({ ...knight, id: '1-1-0-0', position: { x: 23, y: 20 } });
  assert.throws(() => applyAction(shared, [], 1, shot), /Blast/);
  const pending = applyAction(paid, [], 1, shot).state;
  const result = [71, 109, 713, 1211, 2217, 4782, 9171, 10293].map(seed =>
    withEvaluationSeed(seed, () => applyAction(pending, [], 2, { type: 'approve' }))).find(result =>
    result.state.lastShot?.dicePools?.[0]?.resolvedHits.includes(1));
  assert.ok(result);
  assert.equal(result.state.lastShot?.dicePools?.[0]?.hit.threshold, 3);
  assert.match(result.label, /Point-Blank Barrage/);
  assert.ok(snapshot.safeParse(result.state).success);
  assert.ok((result.state.models?.find(model => model.id === knight.id)?.wounds ?? 0) < knight.wounds ||
    result.state.collateralDamageQueue?.some(entry => entry.rule === rule && entry.entries.some(target => target.target === '1-0')));
});

test('Pterrorshades spends CP after a failed enemy Battle-shock and heals the selected Knight', () => {
  const state = lethalFixture('Traitoris Lance', ['CHAOS KNIGHTS', 'VEHICLE']);
  state.phase = 0;
  state.active = 2;
  const [knight, enemy] = state.models!;
  knight.wounds = 1;
  enemy.wounds = 2;
  const use = { type: 'useBloodyVengeance', rule: 'Pterrorshades', unit: knight.id, target: '2-0' } as const;
  assert.throws(() => applyAction(state, [], 1, use));
  const failed = applyAction(state, [], 2, { type: 'rollBattleShock', id: enemy.id, dice: [1, 1] }).state;
  const resolved = withRecordedMatchRandom([4, 1, 1, 1, 1, 1], () => applyAction(failed, [], 1, use));
  assert.equal(resolved.state.scores?.[1]?.cp, 0);
  assert.equal(resolved.state.models?.[0].wounds, 2);
  assert.equal(resolved.state.models?.[1].wounds, 1);
  assert.throws(() => applyAction(resolved.state, [], 1, use));
});

test('Dark Sacrifice applies the same D3+3 to the Damned and the selected Knight', () => {
  const state = lethalFixture('Iconoclast Fiefdom', ['DAMNED'], 'Cultists');
  state.phase = 0;
  const [damned] = state.models!;
  damned.wounds = damned.maxWounds = 9;
  state.armies![1]!.push({ name: 'Knight', models: [{ ...shooter, wounds: 12, keywords: ['CHAOS KNIGHTS'] }] });
  const knight = { ...damned, id: '1-1-0-0', position: { x: 26, y: 20 }, maxWounds: 12, wounds: 1, keywords: ['CHAOS KNIGHTS'] };
  state.models!.push(knight);
  const use = { type: 'useBloodyVengeance', rule: 'Dark Sacrifice', unit: '1-0', target: knight.id } as const;
  const result = withRecordedMatchRandom([5], () => applyAction(state, [], 1, use));
  assert.equal(result.state.scores?.[1]?.cp, 0);
  assert.equal(result.state.models?.find(model => model.id === knight.id)?.wounds, 7);
  assert.equal(result.state.models?.find(model => model.id === damned.id)?.wounds, 3);
  assert.throws(() => applyAction({ ...state, phase: 1 }, [], 1, use));
});

test('A Long Leash extends a living Abhorrent’s aura to the selected War Dogs until its next Command', async () => {
  const { warDogAuraApplies } = await import('@techlab/protocol');
  const state = lethalFixture('Traitoris Lance', ['CHAOS KNIGHTS', 'ABHORRENT'], 'Knight Desecrator');
  state.phase = 0;
  state.armies![1]![0].models[0].rules = ['Taskmaster (Aura)'];
  const source = state.models![0];
  for (const index of [1, 2, 3]) {
    const keywords = ['CHAOS KNIGHTS', 'WAR DOG'];
    state.armies![1]!.push({ name: 'War Dog', models: [{ ...shooter, keywords }] });
    state.models!.push({ ...source, id: '1-' + index + '-0-0', position: { x: 40, y: 20 + 3 * index }, keywords });
  }
  const dogs = state.models!.filter(model => model.id.startsWith('1-') && model.id !== source.id);
  const use = { type: 'useRosterStratagem', rule: 'A Long Leash', units: ['1-0'], beneficiaries: ['1-1', '1-2'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, { ...use, beneficiaries: ['1-1', '1-2', '1-3'] }));
  const paid = applyAction(state, [], 1, use).state;
  assert.deepEqual(dogs.map(model => warDogAuraApplies(paid, model, 'Taskmaster')), [true, true, false]);
  assert.equal(warDogAuraApplies({ ...paid, active: 2 }, dogs[0], 'Taskmaster'), true);
  assert.equal(warDogAuraApplies({ ...paid, round: 2 }, dogs[0], 'Taskmaster'), false);
});

test('Unleash Balefire penalizes a hit target after it fails Battle-shock', () => {
  const rule = 'Unleash Balefire';
  const state = lethalFixture('Infernal Lance', ['CHAOS KNIGHTS', 'VEHICLE']);
  const [source, target] = state.models!;
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const shot = applyAction(paid, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const hit = withRecordedMatchRandom([6, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(hit.postShotChoice?.[0]?.rule, rule);
  const resolve = () => applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' }).state;
  const passed = withRecordedMatchRandom([6, 6], resolve);
  const failed = withRecordedMatchRandom([1, 1], resolve);
  assert.equal(passed.models?.[1].battleShocked, undefined);
  assert.equal(failed.models?.[1].battleShocked, true);
  assert.equal(movementCharacteristic({ ...failed, active: 2, phase: 1 }, target), target.movement - 2);
  assert.equal(movementCharacteristic({ ...passed, active: 2, phase: 1 }, target), target.movement);
  assert.equal(failed.scores?.[1]?.cp, 0);
});

test('Phase Melding is offered only against a retreating enemy in Distortion Fields', () => {
  const rule = 'Phase Melding';
  const state = lethalFixture('Pantheon of Woe', ['NECRONS']);
  state.phase = 1;
  state.active = 2;
  const [source, target] = state.models!;
  target.position = { x: 21, y: 20 };
  target.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  const declare = { type: 'declareFallBack', id: target.id, mode: 'ordered' } as const;
  assert.equal(applyAction(state, [], 2, declare).state.fallBackInterruption, undefined);
  state.armies![1]!.push({ name: 'Monster', models: [{ ...shooter, keywords: ['NECRONS', 'MONSTER'] }] });
  state.models!.push({ ...source, id: '1-1-0-0', keywords: ['NECRONS', 'MONSTER'], position: { x: 24, y: 20 } });
  const offered = applyAction(state, [], 2, declare).state;
  assert.ok(offered.fallBackInterruption?.options.some(option => option.rule === rule));
  const paid = withRecordedMatchRandom([2], () => applyAction(offered, [], 1,
    { type: 'resolveFallBackInterruption', rule, id: source.id })).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.fallBacks?.['2-0']?.forcedTest, true);
  assert.equal(paid.models?.find(model => model.id === target.id)?.wounds, target.wounds - 1);
});

test('Feeding Frenzy remains active for additional eligible units that Fall Back from its source', () => {
  const state = lethalFixture('Soulforged Warpack', ['HERETIC ASTARTES', 'DAEMON', 'VEHICLE']);
  state.phase = 1;
  state.active = 2;
  const [source, first] = state.models!;
  first.position = { x: 21, y: 20 };
  first.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  state.armies![2]!.push({ name: 'Second', models: [{ ...enemy, keywords: ['INFANTRY'] }] });
  const second = { ...first, id: '2-1-0-0', position: { x: 20, y: 21 } };
  state.models!.push(second);
  const fallBack = { type: 'declareFallBack' as const, id: first.id, mode: 'ordered' as const };
  const offered = applyAction(state, [], 2, fallBack).state;
  assert.equal(offered.fallBackInterruption?.options[0]?.rule, 'Feeding Frenzy');
  const use = { type: 'resolveFallBackInterruption' as const, rule: 'Feeding Frenzy' as const, id: source.id };
  const forced = withRecordedMatchRandom([3], () => applyAction(offered, [], 1, use)).state;
  assert.equal(forced.scores?.[1]?.cp, 0);
  assert.equal(forced.fallBacks?.['2-0']?.mode, 'desperate');
  const prepared = { ...forced, fallBacks: undefined };
  assert.equal(fallBackOptions(prepared, 2, second.id)?.ordered, false);
  assert.ok(fallBackOptions(prepared, 2, second.id)?.rules.includes('Feeding Frenzy'));
  assert.equal(fallBackOptions({ ...prepared, round: 2 }, 2, second.id)?.ordered, true);
});

test('Hidden Amongst The Dead grants temporary Deep Strike to unattached Poxwalkers in Strategic Reserves', () => {
  const state = lethalFixture('Shamblerot Vectorium', ['DEATH GUARD', 'POXWALKERS'], 'Poxwalkers');
  state.phase = 1;
  state.round = 2;
  const model = state.models![0];
  model.position = null;
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  const use = { type: 'useHiddenAmongstTheDead' as const, id: model.id };
  assert.throws(() => applyAction({ ...state, round: 1 }, [], 1, use), /Hidden Amongst The Dead/);
  const attached = structuredClone(state);
  attached.armies![1]![0].models.push({ ...shooter, sourceUnit: 'Leader' });
  attached.models!.push({ ...attached.models![0], id: '1-0-1-0' });
  assert.throws(() => applyAction(attached, [], 1, use), /Hidden Amongst The Dead/);
  const granted = applyAction(state, [], 1, use).state;
  assert.equal(granted.scores?.[1]?.cp, 0);
  assert.ok(boardModelProfile(granted, model)?.rules?.includes('Deep Strike'));
  assert.ok(!boardModelProfile({ ...granted, phase: 2 }, model)?.rules?.includes('Deep Strike'));
  const arrive = { type: 'arriveUnit' as const, id: model.id, closeDeepStrike: 'Standard Deep Strike' as const,
    placements: [{ id: model.id, position: { x: 47, y: 21 } }] };
  assert.throws(() => applyAction(state, [], 1, arrive), /Deep Strike/);
  assert.equal(applyAction(granted, [], 1, arrive).state.arrivals?.['1-0']?.deepStrike, true);
});

for (const card of [
  { rule: 'We Are Vengeance', detachment: 'Darkflight Pursuit', keywords: ['RAVENWING', 'FLY'] },
  { rule: 'Battle Instincts', detachment: 'Saga of the Great Wolf', keywords: ['ADEPTUS ASTARTES', 'MOUNTED'] },
  { rule: 'Reactive Reposition', detachment: 'Starshatter Arsenal', keywords: ['NECRONS'], d6: true },
  { rule: 'Enfolding Nightmare', detachment: 'Covenite Coterie', keywords: ['HAEMONCULUS COVENS'], surge: true },
  { rule: 'Goaded to Fury', detachment: 'Brazen Engines', keywords: ['WORLD EATERS', 'DAEMON', 'VEHICLE'], surge: true },
  { rule: 'Stirred to Action', detachment: 'Abhuman Auxiliaries', keywords: ['ASTRA MILITARUM', 'BULLGRYN SQUAD'], surge: true },
  { rule: 'Devout Fanaticism', detachment: 'Penitent Host', keywords: ['ADEPTA SORORITAS', 'PENITENT'], surge: true },
  { rule: 'Vengeful Surge', detachment: 'Slaanesh’s Chosen', keywords: ['EMPEROR’S CHILDREN', 'CHARACTER'], surge: true },
  { rule: 'Momentum Feedback', detachment: 'Luminen Auto-Choir', keywords: ['ELECTRO-PRIESTS'], surge: true },
  { rule: 'Insanity’s Ire', detachment: 'Annihilation Legion', keywords: ['DESTROYER CULT'], surge: true },
  { rule: 'Rage-fuelled Response', detachment: 'Wrath of the Doomed', keywords: ['DEATH COMPANY'], surge: true },
  { rule: 'Impetuosity', detachment: 'Saga of the Beastslayer', keywords: ['WULFEN'], surge: true },
]) test(card.rule + ' reacts to the targeting unit even when its shots miss', () => {
  const state = lethalFixture(card.detachment, card.keywords);
  state.active = 2;
  state.armies![2]![0].models[0].weapons = [{
    name: 'Rifle', range: 30, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [],
  }];
  const [defender, attacker] = state.models!;
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const offered = withEvaluationSeed(1972, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.deepEqual(offered.proximityMove?.options[0]?.reactionRules, [card.rule]);
  assert.equal(offered.models![0].wounds, defender.wounds, JSON.stringify(offered.lastShot));
  const accept = { type: 'acceptProximityMove' as const, unit: '1-0', reactionRule: card.rule,
    surgeTarget: card.surge ? '2-0' : undefined };
  const paid = withRecordedMatchRandom([4], () => applyAction(offered, [], 1, accept)).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.proximityMove?.options[0]?.limit, card.surge || card.d6 ? 4 : 5);
  assert.equal(paid.proximityMove?.options[0]?.surge, card.surge);
  if (card.rule === 'Vengeful Surge') {
    const reroll = { type: 'rerollBloodSurge' as const, unit: '1-0' };
    const next = withRecordedMatchRandom([6], () => applyAction(paid, [], 1, reroll)).state;
    assert.equal(next.proximityMove?.options[0]?.limit, 6);
    assert.throws(() => applyAction(next, [], 1, reroll), /Surge/);
    assert.throws(() => applyAction({ ...paid, favouredChampions: { 1: { unit: '1-0', claimedTurn: 3 } } }, [], 1, reroll), /Surge/);
  }
});

test('Evasive Repositioning requires damage, offers the Entrenched distance, and prohibits Embark', () => {
  const rule = 'Evasive Repositioning';
  const state = lethalFixture('Ceramite Sentinels', ['ADEPTUS ASTARTES', 'INFANTRY']);
  state.active = 2;
  const [defender, attacker] = state.models!;
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const approve = () => applyAction(pending, [], 1, { type: 'approve' }).state;
  assert.equal(withRecordedMatchRandom(Array(8).fill(1), approve, true).proximityMove, undefined);
  const offered = withRecordedMatchRandom([6, 6, 1], approve);
  assert.equal(offered.proximityMove?.options[0]?.rule, rule);
  const action = { type: 'acceptProximityMove' as const, unit: '1-0', reactionRule: rule };
  const chooseEntrenched = { ...action, mode: 'entrenched' as const };
  assert.throws(() => applyAction(offered, [], 1, chooseEntrenched));
  const area = [{ x: 18, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 22 }, { x: 18, y: 22 }];
  offered.layout = { id: 'entrenched', name: 'Entrenched', terrain: [], terrainAreas: [area], objectives: [] };
  const normal = withRecordedMatchRandom([2], () => applyAction(offered, [], 1, action), true).state;
  const enhanced = withRecordedMatchRandom([2], () => applyAction(offered, [], 1, chooseEntrenched), true).state;
  assert.equal(normal.proximityMove?.options[0]?.limit, 2);
  assert.equal(enhanced.proximityMove?.options[0]?.limit, 4);
  assert.equal(enhanced.proximityMove?.options[0]?.surge, undefined);
  assert.equal(enhanced.rosterStratagemEffects?.['Embark prohibited:1-0'], String(cpTurn(offered)));
  assert.equal(enhanced.scores?.[1]?.cp, 0);
});

test('Goaded Beast offers a paid D6 Surge after a War Dog loses a wound', () => {
  const rule = 'Goaded Beast';
  const state = lethalFixture('Helhunt Lance', ['CHAOS KNIGHTS', 'WAR DOG']);
  state.active = 2;
  state.armies![2]![0].models[0].weapons = [{ name: 'Rifle', range: 30, attacks: 1, hit: 3, strength: 5, ap: 0, damage: 1, count: 1, keywords: [] }];
  const [defender, attacker] = state.models!;
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const resolve = (seed: number) => withEvaluationSeed(seed, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const missed = resolve(1972);
  assert.equal(missed.proximityMove, undefined, JSON.stringify({ report: missed.lastShot, wounds: missed.models?.[0].wounds }));
  const offered = [71, 109, 713, 1211, 2217, 4782, 9171, 10293].map(resolve).find(result => result.proximityMove);
  assert.ok(offered);
  assert.equal(offered.models![0].wounds, defender.wounds - 1);
  assert.deepEqual(offered.proximityMove?.options[0]?.reactionRules, [rule]);
  const paid = withRecordedMatchRandom([4], () => applyAction(offered, [], 1,
    { type: 'acceptProximityMove', unit: '1-0', reactionRule: rule, surgeTarget: '2-0' }), true).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.proximityMove?.options[0]?.limit, 4);
  assert.equal(paid.proximityMove?.options[0]?.surge, true);
});

test('Selfless Bodyguard redirects a Precision wound to a bodyguard on 2+ before saves', () => {
  const rule = 'Selfless Bodyguard';
  const state = lethalFixture('Imperialis Fleet', ['AGENTS OF THE IMPERIUM']);
  state.active = 2;
  const [guard, attacker] = state.models!;
  guard.position = { x: 20, y: 22 };
  const leader = { ...guard, id: '1-0-1-0', keywords: ['AGENTS OF THE IMPERIUM', 'CHARACTER'], position: { x: 20, y: 20 } };
  state.armies![1]![0].models.push({ ...shooter, sourceUnit: 'Leader', keywords: leader.keywords, save: 3 });
  state.models!.push(leader);
  state.armies![2]![0].models[0].weapons![0].keywords = ['PRECISION'];
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: leader.id, precisionTarget: leader.id, weapon: 0 }).state;
  const paid = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const resolve = (die: number) => withRecordedMatchRandom([6, 6, 1, die], () => applyAction(paid, [], 1, { type: 'approve' })).state;
  assert.equal(resolve(2).lastShot?.dicePools?.[0]?.saves[0]?.id, guard.id);
  assert.equal(resolve(1).lastShot?.dicePools?.[0]?.saves[0]?.id, leader.id);
});

test('Displacer Field gives a four-plus invulnerable and a paid-once six-inch Fly move even if the attack misses', () => {
  const rule = 'Displacer Field';
  const state = lethalFixture('Imperialis Fleet', ['AGENTS OF THE IMPERIUM', 'CHARACTER']);
  state.active = 2;
  const [defender, attacker] = state.models!;
  state.layout = { id: 'displacer', name: 'wall', objectives: [], terrain: [{ name: 'Wall', category: 'dense', height: 4, platforms: [],
    polygon: [{ x: 19, y: 22 }, { x: 23, y: 22 }, { x: 23, y: 23 }, { x: 19, y: 23 }] }] };
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const paid = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  const miss = withRecordedMatchRandom([1], () => applyAction(paid, [], 1, { type: 'approve' })).state;
  assert.deepEqual(miss.proximityMove?.options[0]?.reactionRules, [rule]);
  const moving = withRecordedMatchRandom([], () =>
    applyAction(miss, [], 1, { type: 'acceptProximityMove', unit: '1-0', reactionRule: rule })).state;
  assert.equal(moving.proximityMove?.options[0]?.limit, 6);
  const moved = applyAction(moving, [], 1, { type: 'finishProximityMove', unit: '1-0',
    moves: [{ id: defender.id, position: { x: 20, y: 25 } }] }).state;
  assert.deepEqual(moved.models?.[0].position, { x: 20, y: 25 });
  assert.equal(moved.scores?.[1]?.cp, 0);
});

test('Reavers’ Reaction requires a hit, excludes Monsters and Vehicles, and rolls a D6 Normal move', () => {
  const rule = 'Reavers’ Reaction';
  for (const excluded of [undefined, 'MONSTER', 'VEHICLE']) {
    const state = lethalFixture('Renegade Warband', ['HERETIC ASTARTES', ...(excluded ? [excluded] : ['INFANTRY'])]);
    state.active = 2;
    const [defender, attacker] = state.models!;
    const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
    const approve = (rolls: number[]) => withRecordedMatchRandom(rolls, () => applyAction(pending, [], 1, { type: 'approve' })).state;
    assert.equal(approve([1]).proximityMove, undefined);
    const hit = approve([6, 1]);
    if (excluded) {
      assert.equal(hit.proximityMove, undefined);
      continue;
    }
    const paid = withRecordedMatchRandom([5], () => applyAction(hit, [], 1,
      { type: 'acceptProximityMove', unit: '1-0', reactionRule: rule })).state;
    assert.equal(paid.proximityMove?.options[0].limit, 5);
    assert.equal(paid.proximityMove?.options[0].surge, undefined);
    assert.equal(paid.scores?.[1]?.cp, 0);
  }
});

test('To the Favoured the Spoils offers a D6 Surge only after losing wounds', () => {
  const rule = 'To the Favoured the Spoils';
  const state = lethalFixture('Huron’s Marauders', ['HERETIC ASTARTES', 'INFANTRY']);
  state.active = 2;
  const [defender, attacker] = state.models!;
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const approve = (rolls: number[]) => withRecordedMatchRandom(rolls, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.equal(approve([6, 1]).proximityMove, undefined);
  const wounded = approve([6, 6, 1]);
  const paid = withRecordedMatchRandom([5], () => applyAction(wounded, [], 1,
    { type: 'acceptProximityMove', unit: '1-0', reactionRule: rule, surgeTarget: '2-0' })).state;
  assert.equal(paid.proximityMove?.options[0]?.limit, 5);
  assert.equal(paid.proximityMove?.options[0]?.surge, true);
  assert.equal(paid.scores?.[1]?.cp, 0);
});

test('Unrelenting Advance triggers on a hit without damage and grants a fixed six-inch Normal move', () => {
  const rule = 'Unrelenting Advance';
  const state = lethalFixture('Goretrack Onslaught', ['WORLD EATERS', 'VEHICLE']);
  state.active = 2;
  const [defender, attacker] = state.models!;
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const approve = (rolls: number[]) => withRecordedMatchRandom(rolls, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.equal(approve([1]).proximityMove, undefined);
  const hit = approve([6, 1]);
  assert.equal(hit.models![0].wounds, defender.wounds);
  assert.deepEqual(hit.proximityMove?.options[0].reactionRules, [rule]);
  const paid = withRecordedMatchRandom([], () => applyAction(hit, [], 1,
    { type: 'acceptProximityMove', unit: '1-0', reactionRule: rule })).state;
  assert.equal(paid.proximityMove?.options[0].limit, 6);
  assert.equal(paid.proximityMove?.options[0].surge, undefined);
  assert.equal(paid.scores?.[1]?.cp, 0);
});

test('Berzerker’s Wrath replaces a valid Blood Surge roll with eight inches', () => {
  const rule = 'Berzerker’s Wrath';
  const state = lethalFixture('Berzerker Warband', ['WORLD EATERS', 'KHORNE BERZERKERS']);
  state.active = 2;
  const [defender, attacker] = state.models!;
  state.armies![1]![0].models[0].rules = ['Blood Surge'];
  defender.wounds = 1;
  state.models!.push({ ...defender, id: '1-0-0-1', wounds: 2, position: { x: 21.2, y: 20 } });
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const approve = (rolls: number[]) => withRecordedMatchRandom(rolls, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.equal(approve([6, 1]).proximityMove, undefined);
  const offer = approve([6, 6, 1]);
  assert.ok(offer.proximityMove?.options[0].reactionRules?.includes('Blood Surge'));
  assert.ok(offer.proximityMove?.options[0].reactionRules?.includes(rule));
  const paid = withRecordedMatchRandom([], () => applyAction(offer, [], 1,
    { type: 'acceptProximityMove', unit: '1-0', reactionRule: rule, surgeTarget: '2-0' })).state;
  assert.equal(paid.proximityMove?.options[0].limit, 8);
  assert.equal(paid.proximityMove?.options[0].surge, true);
  assert.equal(paid.scores?.[1]?.cp, 0);
});

test('Infernal Vigour heals Psykers or Daemons by D3+1 and excludes Khorne', () => {
  const rule = 'Infernal Vigour';
  for (const keyword of ['PSYKER', 'DAEMON']) {
    const state = lethalFixture('Cabal of Chaos', ['HERETIC ASTARTES']);
    const model = state.models![0];
    model.maxWounds = 6;
    model.wounds = 1;
    state.phase = 0;
    const action = { type: 'useCommandHealingStratagem', rule, id: model.id } as const;
    assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
    model.keywords!.push(keyword);
    const healed = withRecordedMatchRandom([4], () => applyAction(state, [], 1, action)).state;
    assert.equal(healed.models?.[0].wounds, 4);
    assert.equal(healed.scores?.[1]?.cp, 0);
    model.keywords!.push('KHORNE');
    assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
  }
});

for (const rule of ['Armoured Aegis', 'Biomechanoid Regeneration'] as const) {
  test(rule + ' restores only the chosen eligible model during own Command', () => {
    const card = commandHealingStratagems[rule];
    const state = lethalFixture(card.detachment, card.keywords);
    const model = state.models![0];
    model.maxWounds = 5;
    model.wounds = 1;
    const action = { type: 'useCommandHealingStratagem' as const, rule, id: model.id };
    assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
    state.phase = 0;
    assert.throws(() => applyAction({ ...state, active: 2 }, [], 1, action), new RegExp(rule));
    const healed = withRecordedMatchRandom([4], () => applyAction(state, [], 1, action)).state;
    assert.equal(healed.models?.[0].wounds, card.healing === 'D3' ? 3 : 4);
    assert.equal(healed.scores?.[1]?.cp, 0);
    assert.throws(() => applyAction(healed, [], 1, action), new RegExp(rule));
    if ('fixedFor' in card) {
      model.keywords!.push('VEHICLE');
      const profile = boardModelProfile(state, model);
      assert.ok(profile?.keywords.includes('DAEMON'));
      assert.ok(profile?.keywords.includes(card.fixedFor));
      assert.equal(profile?.invulnerable, 5);
      assert.equal(applyAction(state, [], 1, action).state.models?.[0].wounds, 4);
      model.keywords!.push(card.excluded);
      assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
    }
  });
}

for (const rule of objectiveStratagemNames.filter(rule => !objectiveStratagemCard(rule).visibleMarker)) test(rule + ' secures only a controlled nearby objective at its printed timing', () => {
  const card = objectiveStratagemCard(rule);
  const state = lethalFixture(card.detachment, [...card.keywordGroups[0]]);
  const [source, target] = state.models!;
  state.phase = card.phase ?? 0;
  if (card.opening) state.phaseOpening = movementPhaseKey(state);
  if (card.closing) state.pending = { type: 'transition', approvals: [], reaction: null };
  if (card.order) state.guardOrders = { '1-0': [card.order] };
  if (rule === 'Corrupting Taint') {
    assert.deepEqual(objectiveStratagemTargets(state, 1, rule), []);
    state.rosterStratagemEffects = { 'Corrupting Taint window:1-0': movementPhaseKey(state) };
  }
  state.layout = { id: 'markers', name: 'Markers', terrain: [], objectives: [
    { name: 'Friendly marker', marker: source.position! }, { name: 'Enemy marker', marker: target.position! },
  ] };
  if (rule === 'No Retreat!') state.previousPhaseObjectiveOwners = [1, 2];
  if (rule === 'Warding Hex') {
    const zone = (left: number, right: number) => [{ x: left, y: 0 }, { x: right, y: 0 }, { x: right, y: 44 }, { x: left, y: 44 }];
    state.setup = { sideWinner: 1, defender: 1, ready: [1, 2] };
    state.layout.zones = { defender: zone(0, 24), attacker: zone(36, 60) };
  }
  if (card.destroyed) {
    state.phase = 2;
    state.active = 2;
    state.previousPhaseObjectiveOwners = [1, 2];
    if (card.priorUnitControl) {
      const opened = applyAction({ ...state, phase: 1, pending: { type: 'transition', approvals: [2], reaction: null } },
        [], 1, { type: 'approve' }).state;
      assert.deepEqual(opened.previousPhaseObjectiveUnits, [['1-0'], ['2-0']]);
      Object.assign(state, opened);
    }
    const kill = () => applyAction(state, [], 1, { type: 'setWounds', id: source.id, wounds: 0 }).state;
    const after = kill();
    assert.equal(objectiveStratagemTargets(state, 1, rule).length, 0);
    assert.deepEqual(objectiveStratagemTargets(snapshot.parse(after), 1, rule).map(entry => entry.objective), [0]);
    const wrongOwner = structuredClone(after);
    wrongOwner.previousPhaseObjectiveOwners = [2, 2];
    wrongOwner.manualStratagemCasualties!.models[0].controlledMarkers = [2, 2];
    assert.equal(objectiveStratagemTargets(wrongOwner, 1, rule).length, 0);
    if (card.priorUnitControl) {
      const wrongUnit = { ...after, previousPhaseObjectiveUnits: [['1-1'], ['2-0']] };
      assert.equal(objectiveStratagemTargets(wrongUnit, 1, rule).length, 0);
    }
    if (card.noEnemyInRange) {
      const contested = structuredClone(after);
      contested.models![1].position = source.position;
      assert.equal(objectiveStratagemTargets(contested, 1, rule).length, 0);
      contested.models![1].keywords = ['AIRCRAFT'];
      assert.equal(objectiveStratagemTargets(contested, 1, rule).length, 1);
    }
    const declined = applyAction(after, [], 1, { type: 'declineOpeningObjectiveStratagem', rule }).state;
    assert.equal(objectiveStratagemTargets(declined, 1, rule).length, 0);
    const result = applyAction(after, [], 1, { type: 'useObjectiveStratagem', rule, unit: '1-0', objective: 0 });
    assert.equal(result.state.objectiveState?.[0]?.secured, 1);
    assert.equal(result.state.scores?.[1]?.cp, 0);
    assert.match(result.label, new RegExp(rule));
    return;
  }
  if (card.embarked) {
    const keywords = [...card.embarked.keywords];
    state.armies![1]!.push({ name: 'Passenger unit', models: [{ ...shooter, keywords }] });
    state.models!.push({ ...source, id: '1-1-0-0', keywords, position: null });
    state.setup = { sideWinner: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [{ unit: 1, transport: source.id }] },
      2: { reserves: [], passengers: [] },
    } };
    const shocked = structuredClone(state);
    shocked.models!.at(-1)!.battleShocked = true;
    assert.equal(objectiveStratagemTargets(shocked, 1, rule).length, card.embarked.requireUnshaken ? 0 : 1);
    const empty = structuredClone(state);
    empty.setup!.formations![1]!.passengers = [];
    assert.equal(objectiveStratagemTargets(empty, 1, rule).length, 0);
  }
  const action = { type: 'useObjectiveStratagem' as const, rule, unit: '1-0', objective: 0 };
  assert.equal(objectiveStratagemTargets({ ...state, active: 2, phaseOpening: '1:2:' + card.phase }, 1, rule).length,
    card.anyTurn ? 1 : 0);
  if (card.opening) assert.equal(objectiveStratagemTargets({ ...state, pending: null, phaseOpening: undefined }, 1, rule).length, 0);
  if (card.closing) {
    assert.equal(objectiveStratagemTargets({ ...state, pending: null }, 1, rule).length, card.opening ? 1 : 0);
    assert.throws(() => applyAction(state, [], 2, { type: 'approve' }), new RegExp(rule));
  }
  assert.throws(() => applyAction(state, [], 1, { ...action, objective: 1 }), new RegExp(rule));
  const secured = applyAction(state, [], 1, action);
  assert.equal(secured.state.objectiveState?.[0]?.secured, card.snare ? undefined : 1);
  assert.equal(secured.state.objectiveState?.[1]?.secured, undefined);
  assert.equal(secured.state.scores?.[1]?.cp, 0);
  assert.match(secured.label, new RegExp(rule));
  assert.equal(snapshot.parse(secured.state).objectiveState?.[0]?.secured, card.snare ? undefined : 1);
  if (card.snare) {
    assert.equal(snapshot.parse(secured.state).objectiveState?.[0]?.snaredBy, 1);
    const adversary = structuredClone(secured.state);
    adversary.pending = null;
    adversary.phase = 1;
    adversary.active = 2;
    adversary.objectiveState![0].controller = 2;
    adversary.models![0].position = { x: 20, y: 29 };
    const moves = (fixture: Snapshot, position: { x: number; y: number }, dice: number[]) =>
      withRecordedMatchRandom(dice, () => applyAction(fixture, [], 2, { type: 'moveUnit', id: target.id, position }));
    const outside = moves(adversary, { x: 25, y: 20 }, []);
    assert.equal(outside.state.objectiveState?.[0]?.snaredBy, 1);
    assert.doesNotMatch(outside.label, /Mortis Snares/);
    const miss = moves(adversary, { x: 24, y: 20 }, [1]);
    assert.equal(miss.state.objectiveState?.[0]?.snaredBy, undefined);
    assert.equal(miss.state.models![1].wounds, 8);
    const triggered = moves(adversary, { x: 24, y: 20 }, [2, 5]);
    assert.match(triggered.label, /Mortis Snares.*D6: 2/);
    assert.equal(triggered.state.models![1].wounds, 3);
    assert.equal(triggered.state.objectiveState?.[0]?.snaredBy, undefined);
  }
  if (card.minimumControl) {
    const contested = structuredClone(secured.state);
    contested.models![0].position = { x: 23, y: 30 };
    contested.models![1].position = { ...source.position! };
    contested.models![1].oc = 5;
    assert.deepEqual(objectiveControlForState(contested)[0].oc, { 1: 5, 2: 5 });
    const settle = (fixture: Snapshot) => applyAction({ ...fixture, pending: { type: 'transition', approvals: [1], reaction: null } },
      [], 2, { type: 'approve' }).state;
    const stillHeld = settle(contested);
    assert.equal(stillHeld.objectiveState?.[0]?.secured, 1);
    assert.equal(stillHeld.objectiveState?.[0]?.securedControl, 5);
    contested.models![1].oc = 6;
    const lost = settle(contested);
    assert.equal(lost.objectiveState?.[0]?.secured, undefined);
    assert.equal(lost.objectiveState?.[0]?.securedControl, undefined);
    assert.equal(lost.objectiveState?.[0]?.controller, 2);
  }
  if (card.markerEffect) {
    assert.equal(secured.state.objectiveState?.[0]?.securedEffect, card.markerEffect);
    const near = { x: 24, y: 20 }, distant = { x: 32, y: 20 };
    if (card.markerEffect === 'warded') {
      const daemon = { ...target, keywords: ['DAEMON'] };
      assert.match(reservePlacementDenial(secured.state, daemon, near, 0)!, /Ritual of Warding/);
      assert.equal(reservePlacementDenial(secured.state, daemon, distant, 0), undefined);
      assert.equal(reservePlacementDenial(secured.state, target, near, 0), undefined);
    } else if (card.markerEffect === 'corrupted') {
      const daemonic = structuredClone(secured.state);
      daemonic.armies![1]![0].models[0].rules = ['The Shadow of Chaos'];
      assert.equal(shadowBattleShock(daemonic, [{ ...source, position: near }]).manifestation, true);
      assert.equal(shadowBattleShock(daemonic, [{ ...source, position: distant }]).manifestation, false);
    }
    const contested = structuredClone(secured.state);
    contested.models![0].position = distant;
    contested.models![1].position = source.position;
    const nextPhase = (fixture: Snapshot, phase: number) => applyAction({ ...fixture, phase, phaseOpening: undefined,
      pending: { type: 'transition', approvals: [1], reaction: null } }, [], 2, { type: 'approve' }).state;
    assert.equal(nextPhase(contested, 1).objectiveState?.[0]?.securedEffect, card.markerEffect === 'mutated' ? undefined : card.markerEffect);
    assert.equal(nextPhase(contested, 4).objectiveState?.[0]?.securedEffect, undefined);
  }
});

for (const rule of ['Raider’s Spoils', 'Territorial Obsession', "Lion's Will", 'Unyielding Might', 'For the Emperor!', 'Dominance Protocols'] as const)
test(rule + ' contributes its Objective Control bonus over the printed duration', () => {
  const card = attackBoostStratagems[rule];
  for (const vehicle of card.objectiveControlBonus?.vehicle ? [false, true] : [false]) {
    const state = lethalFixture(card.detachment, [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? []), ...(vehicle ? ['VEHICLE'] : [])]);
    const [source, enemy] = state.models!;
    state.phase = 0;
    state.layout = { id: 'marker', name: 'Marker', terrain: [], objectives: [{ name: 'Centre', marker: source.position! }] };
    const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
    if (card.objectiveControlBonus?.requiresObjective) {
      assert.throws(() => applyAction({ ...state, layout: undefined }, [], 1, use), new RegExp(rule));
      assert.equal(applyAction({ ...state, active: 2 }, [], 1, use).state.scores?.[1]?.cp, 0);
    }
    if (rule === 'Dominance Protocols') {
      const opposed = applyAction({ ...state, active: 2 }, [], 1, use).state;
      assert.equal(objectiveControlForState(opposed)[0].oc[1], 2);
    }
    if (rule === 'Raider’s Spoils') {
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      enemy.position = { x: 22, y: 20 };
    }
    const used = applyAction(state, [], 1, use).state;
    const score = (snapshot: Snapshot) => objectiveControlForState(snapshot)[0].oc[1];
    const bonus = score(state) + (vehicle ? 3 : 1);
    assert.equal(score(used), bonus);
    assert.equal(score({ ...used, active: 2, phase: 0 }), rule === 'Territorial Obsession' ? bonus : score(state));
    assert.equal(score({ ...used, round: 2, phase: 0 }), score(state));
    const shocked = structuredClone(used);
    shocked.models![0].battleShocked = true;
    assert.equal(score(shocked), 0);
  }
});

for (const rule of ['Inevitable Annihilation', 'Bearers of His Light', 'Spoor of the Unholy', 'Molecular Targeting'] as const) {
  for (const cryptek of rule === 'Molecular Targeting' ? [false, true] : [false]) {
    test(rule + (cryptek ? ' with Cryptek' : '') + ' ignores only its permitted attack penalties', () => {
      const card = attackBoostStratagems[rule];
      const state = lethalFixture(card.detachment, [...card.keywords, ...(cryptek ? ['Cryptek'] : [])]);
      const [source, target] = state.models!;
      const melee = rule === 'Bearers of His Light';
      state.armies![2]![0].models[0].toughness = 4;
      if (melee) {
        state.phase = 4;
        target.position = { x: 21, y: 20 };
        state.armies![1]![0].models[0].weapons![0].range = null;
        state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
      } else if (card.onShootingSelection) {
        Object.assign(state, applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state);
      }
      const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
      const used = applyAction(state, [], 1, use).state;
      assert.equal(used.scores?.[1]?.cp, 0);
      const current = '1:1:' + state.phase;
      used.rosterDetachments = { ...used.rosterDetachments, 2: ['Seer Council'] };
      Object.assign(used.rosterStratagemEffects!, { 'Attack defence:2-0': 'Forewarned', 'Forewarned:2-0': current });
      if (!melee) used.armies![2]![0].models[0].rules = ['Stealth'];
      const shot = applyAction(used, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id,
        mode: melee ? 'melee' : undefined, weapon: 0,
        weaponModes: cryptek ? [{ source: source.id, mode: 'assault' }] : undefined }).state;
      const report = withRecordedMatchRandom([6, 6, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot;
      assert.equal(report?.dicePools?.[0].hit.threshold, 3);
      assert.equal(report?.dicePools?.[0].wound.threshold, melee || cryptek ? 4 : 5);
    });
  }
}

for (const rule of attackBoostStratagemNames) {
  const base = attackBoostStratagems[rule];
  if (rule === 'Chosen for Glory' || rule === 'Fanatical Hail' || base.pairKeywords || base.partner || base.afterTargetsSelected || base.expires) continue;
  const variants = [base, ...(base.variants ?? []).map(variant => ({ ...base, ...variant }))];
  for (const config of variants.filter(variant => variant.reroll && !variant.upgradeRerollFrom)) test(
    rule + ' (' + config.detachment + ') records its reroll source and checks targets', () => {
    let state = lethalFixture(config.detachment, [...config.keywords, ...(config.anyKeyword?.slice(0, 1) ?? []), ...(config.keywordGroups?.[0] ?? [])]);
    state.scores![1]!.cp = config.cost;
    const [source, target] = state.models!;
    const melee = !config.phases.includes(2);
    if (rule === 'Ranger Tactics' || rule === 'Exposed Flaws') {
      state.votannAssailed = { '1:2-0': { owner: 1, turn: state.round * 2, assailed: true, pinned: false } };
    }
    if (rule === 'Sanctified Kill Zone') state.greyKnightEnhancements = {
      [source.id + ':Paragon of Sanctity']: { target: '1-0', phase: movementPhaseKey(state), round: state.round },
    };
    if (config.psychicOnly) state.armies![1]![0].models[0].weapons![0].keywords = ['Psychic'];
    if (melee) {
      state.phase = 4;
      state.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0], range: null }];
      target.position = { x: 21, y: 20 };
      state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    }
    const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'], enemyTarget: config.chooseEnemy ? '2-0' : undefined };
    if (rule === 'Steadfast Superiority') {
      assert.equal(rosterStratagemTargets(state, 1, rule).length, 0);
      state.layout = { id: 'line', name: 'Defensive line', terrain: [], objectives: [
        { name: 'West', marker: { x: 16, y: 20 } }, { name: 'East', marker: { x: 26, y: 20 } },
      ] };
      state.knightFoundations = { 1: [0, 1] };
    }
    if (config.wasFightTarget) {
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state.targetedInFightPhase = { '1-0': '1:1:4' };
    }
    if (config.targetEnemyDeployment) {
      state.setup = { sideWinner: 2, defender: 2, ready: [1, 2] };
      state.layout = { id: 'zones', name: 'Zones', objectives: [], terrain: [], zones: {
        attacker: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 44 }, { x: 0, y: 44 }],
        defender: [{ x: 25, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 44 }, { x: 25, y: 44 }],
      } };
    }
    if (config.targetAfflicted) {
      state.armyFactions = { 1: 'Death Guard' };
      state.setup = { sideWinner: 2, ready: [1, 2], formations: {
        1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague' }, 2: { reserves: [], passengers: [] },
      } };
      state.postShotEffects = { '2-0': [{ owner: 1, rule: 'Infused with the Blessings of Nurgle' }] };
    }
    if (config.targetState) target.wounds = 3;
    if (config.woundRerollCondition === 'source-below-half') {
      source.maxWounds = 4;
      source.wounds = 1;
    }
    if (config.attached) {
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state.armies![1]![0].models.push({ ...shooter, sourceUnit: 'Leader' });
      state.models!.push({ ...source, id: '1-0-1-0', name: 'Leader', position: { x: 20, y: 22 } });
    }
    if (config.disembarked) {
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state.arrivals = { '1-0': { round: 1, active: 1, phase: 1, method: 'transport', transport: '1-1-0-0' } };
    }
    if (config.reserveArrival) {
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state.arrivals = { '1-0': { round: 1, active: 1, phase: 1, method: 'reserve', deepStrike: false } };
    }
    if (config.targetKeywords) target.keywords = [config.targetKeywords[0]];
    if (config.targetExcludedKeywords) {
      target.keywords = ['INFANTRY'];
      state.armies![2]![0].models[0].keywords = ['INFANTRY'];
    }
    if (config.targetEngagedWith) state.models!.push({ ...source, id: '1-2-0-0', keywords: [config.targetEngagedWith], position: { x: 21, y: 22 } });
    if (config.targetObjective) state.layout = { id: 'goal', name: 'Goal', terrain: [],
      objectives: [{ name: 'Objective', marker: target.position! }] };
    if (config.rerollWhenTargetShocked) target.battleShocked = true;
    if (config.onShootingSelection) state = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
    if (!melee) assert.throws(() => applyAction({ ...state, active: 2 }, [], 1, use), new RegExp(rule));
    if (!melee && !config.onShootingSelection) {
      assert.throws(() => applyAction({ ...state, shootingSelection: { unit: '1-0', phase: '1:1:2' } }, [], 1, use), new RegExp(rule));
    }
    const ready = applyAction(state, [], 1, use);
    assert.equal(ready.state.scores?.[1]?.cp, 0);
    assert.match(ready.label, new RegExp(rule));
    const simulate = (snapshot: Snapshot, die: number, shotTarget = target.id) => {
      const pending = applyAction(snapshot, [], 1, { type: 'proposeShot', mode: melee ? 'melee' : undefined,
        attacker: source.id, target: shotTarget, weapon: 0 }).state;
      const approve = () => applyAction(pending, [], 2, { type: 'approve' });
      // Hyperferocity opens its own roll recorder even when the purchase spent the last CP.
      // This evaluation seed produces Hit 5, Wound 1 and the mandatory reroll 1 in that recorder.
      return (rule === 'Hyperferocity' ? withEvaluationSeed(1122, approve) :
        withRecordedMatchRandom([die, 4 * Number(die === 1) + 1, 1, 6, 6], approve)).state.lastShot;
    };
    if (config.reroll?.includes('wound')) assert.deepEqual(simulate(ready.state, 5)?.woundRerolls, [{ index: 0, value: 1, source: rule }]);
    if (config.reroll?.includes('hit')) assert.deepEqual(simulate(ready.state, 1)?.hitRerolls, [{ index: 0, value: 5, source: rule }]);
    const effects = (snapshot: Snapshot) => attackBoostRollEffects(snapshot, snapshot.models![0], [snapshot.models![1]],
      snapshot.armies![1]![0].models[0].weapons![0]);
    if (config.targetEnemyDeployment) {
      const outside = structuredClone(ready.state);
      outside.models![1].position = { x: 21, y: 20 };
      assert.equal(effects(outside)?.hit, undefined);
    }
    if (config.targetAfflicted) assert.equal(effects({ ...ready.state, postShotEffects: undefined })?.hit, undefined);
    if (config.woundRerollHalfRange) {
      const distant = structuredClone(ready.state);
      distant.models![1].position = { x: 40, y: 20 };
      assert.equal(effects(distant)?.hitOnes, rule);
      assert.equal(effects(distant)?.woundOnes, undefined);
    }
    if (config.targetExcludedKeywords) {
      const excluded = structuredClone(ready.state);
      excluded.models![1].keywords = [config.targetExcludedKeywords[0]];
      assert.equal(effects(excluded)?.hit, undefined);
    }
    if (config.targetEngagedWith) {
      const unengaged = structuredClone(ready.state);
      unengaged.models!.at(-1)!.position = { x: 30, y: 30 };
      assert.equal(effects(unengaged)?.hit, undefined);
    }
    if (config.isolatedSource) {
      const nearby = structuredClone(ready.state);
      nearby.models!.push({ ...source, id: '1-2-0-0', position: { x: 25, y: 20 } });
      assert.equal(effects(nearby)?.hitOnes, undefined);
      assert.equal(effects(nearby)?.woundOnes, undefined);
    }
    if (config.upgradeRerollNearTarget) {
      const upgraded = structuredClone(ready.state);
      upgraded.models!.push({ ...source, id: '1-2-0-0', keywords: ['TYRANIDS'], position: { x: 22, y: 24 } });
      assert.equal(effects(upgraded)?.wound, rule);
      assert.equal(effects(ready.state)?.woundOnes, rule);
    }
    if (config.upgradeRerollWhenRiledUp) {
      assert.equal(effects({ ...ready.state, riledUp: ['1-0'] })?.hit, rule);
      assert.equal(effects(ready.state)?.hitOnes, rule);
    }
    if (config.upgradeRerollAgainst) {
      assert.throws(() => applyAction({ ...state, armies: { ...state.armies, 2: [{ name: 'Infantry', models: [shooter] }] },
        models: [source, { ...target, keywords: ['INFANTRY'] }] }, [], 1, use), new RegExp(rule));
      const upgraded = structuredClone(ready.state);
      upgraded.models![1].keywords = ['VEHICLE', config.upgradeRerollAgainst];
      assert.equal(effects(upgraded)?.hit, rule);
      assert.equal(effects(upgraded)?.wound, rule);
      assert.equal(effects(ready.state)?.woundOnes, rule);
    }
    if (config.upgradeRerollIfLedBy) {
      const upgraded = structuredClone(ready.state);
      upgraded.armies![1]![0].models.push({ ...shooter, sourceUnit: 'Leader', keywords: [config.upgradeRerollIfLedBy, 'CHARACTER'] });
      upgraded.models!.push({ ...source, id: '1-0-1-0' });
      assert.equal(effects(upgraded)?.hit, rule);
      upgraded.models![1].position = { x: 40, y: 20 };
      assert.equal(effects(upgraded)?.hit, undefined);
      assert.equal(effects(ready.state)?.hitOnes, rule);
    }
    if (config.upgradeRerollNear) {
      const upgraded = structuredClone(ready.state);
      upgraded.models!.push({ ...source, id: '1-2-0-0', keywords: ['WORLD EATERS', 'MONSTER'], position: { x: 26, y: 20 } });
      assert.equal(effects(upgraded)?.hit, rule);
      upgraded.models!.at(-1)!.position = { x: 30, y: 20 };
      assert.equal(effects(upgraded)?.hitOnes, rule);
    }
    if (config.chooseEnemy) {
      assert.throws(() => applyAction(state, [], 1, { ...use, enemyTarget: '1-0' }), new RegExp(rule));
      const other = structuredClone(ready.state);
      other.armies![2]!.push({ name: 'Second target', models: [structuredClone(enemy)] });
      other.models!.push({ ...target, id: '2-1-0-0', unit: 'Second target', position: { x: 27, y: 24 } });
      assert.equal(simulate(other, 1, '2-1-0-0')?.hitRerolls?.length ?? 0, 0);
    }
    if (config.rerollWhenTargetShocked) {
      const unshocked = structuredClone(ready.state);
      unshocked.models![1].battleShocked = false;
      const result = simulate(unshocked, 5);
      assert.equal(result?.woundRerolls?.length ?? 0, 0);
      assert.equal(simulate(ready.state, 5)?.dicePools?.[0]?.wound.threshold, 5);
    }
    if (config.reroll === 'hit-and-wound') {
      assert.deepEqual(simulate(ready.state, 1)?.hitRerolls, [{ index: 0, value: 5, source: rule }]);
      if (config.targetObjective) assert.equal(simulate({ ...ready.state, layout: undefined }, 1)?.hitRerolls?.length ?? 0, 0);
    }
    if (config.closestTarget) {
      assert.equal(effects(ready.state)?.wound, rule);
      const nearer = structuredClone(ready.state);
      nearer.models!.push({ ...target, id: '2-1-0-0', position: { x: 23, y: 20 } });
      assert.equal(effects(nearer)?.wound, undefined);
      nearer.models!.at(-1)!.wounds = 0;
      assert.equal(effects(nearer)?.wound, rule);
    }
    if (config.woundRerollCondition) {
      const healed = structuredClone(ready.state);
      const model = healed.models![config.woundRerollCondition === 'source-below-half' ? 0 : 1];
      model.wounds = Math.floor(model.maxWounds / 2);
      assert.equal(simulate(healed, 5)?.woundRerolls?.length ?? 0, 0);
      assert.equal(simulate(healed, 1)?.hitRerolls?.[0]?.source, rule);
    }
    if (config.targetState) {
      const healed = structuredClone(ready.state);
      healed.models![1].wounds = healed.models![1].maxWounds;
      assert.equal(simulate(healed, 1)?.hitRerolls?.length ?? 0, 0);
    }
  });
}

for (const rule of attackBoostStratagemNames) {
  const config = attackBoostStratagems[rule];
  if (!config.modes || rule === 'Hardened Killers') continue;
  for (const { mode, keyword, entrenched, targetKeywords, excludedTargets } of config.modes) test(rule + ' checks and applies ' + mode, () => {
    let state = rule === 'Anathema Blademastery' ? lethalFixture(config.detachment, ['Anathema Psykana', 'Infantry'], 'Vigilator Squad') :
      lethalFixture(config.detachment, [...config.keywords, ...(config.anyKeyword?.slice(0, 1) ?? [])]);
    const melee = !config.phases.includes(2);
    if (melee) {
      state.phase = 4;
      state.models![1].position = { x: 21, y: 20 };
      state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
      state.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0], range: null }];
    }
    const [source, target] = state.models!;
    if (targetKeywords || excludedTargets) {
      target.keywords = targetKeywords ? [targetKeywords[0]] : ['INFANTRY'];
      state.armies![2]![0].models[0].keywords = target.keywords;
    }
    const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'], enemyTarget: config.chooseEnemy ? '2-0' : undefined };
    if (config.righteous) state.righteousPurpose = { 1: { turn: 2, units: ['1-0'] } };
    if (config.onShootingSelection) {
      assert.throws(() => applyAction(state, [], 1, { ...use, weaponMode: mode }), new RegExp(rule));
      state = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
    }
    assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    if (keyword) {
      assert.throws(() => applyAction(state, [], 1, { ...use, weaponMode: mode }), new RegExp(rule));
      source.keywords!.push(keyword);
    }
    if (entrenched) {
      assert.throws(() => applyAction(state, [], 1, { ...use, weaponMode: mode }), new RegExp(rule));
      const area = [{ x: 18, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 22 }, { x: 18, y: 22 }];
      state.layout = { id: 'entrenched', name: 'Entrenched', terrain: [], terrainAreas: [area], objectives: [] };
    }
    if (rule === 'Preternatural Precision' && ['coverLethal', 'coverSustained', 'lethalSustained'].includes(mode)) {
      assert.throws(() => applyAction(state, [], 1, { ...use, weaponMode: mode }), /Aspect Shrine Token/);
      Object.assign(state.armies![1]![0], { name: 'Dire Avengers', shrineTokens: 1 });
      state.armies![1]![0].models[0].count = 5;
    }
    const ready = applyAction(state, [], 1, { ...use, weaponMode: mode }).state;
    if (config.strengthBonus) ready.armies![2]![0].models[0].toughness = 4 + config.strengthBonus;
    assert.equal(ready.scores?.[1]?.cp, 0);
    if (melee && config.onFightSelection) assert.equal(ready.fightActivation?.unit, '1-0');
    assert.equal(attackBoostWeaponGrant(ready, source, melee, [target])?.lance, mode === 'lance' || mode === 'lethalLance');
    if (rule === 'Preternatural Precision' && ['coverLethal', 'coverSustained', 'lethalSustained'].includes(mode)) {
      assert.equal(ready.shrineTokensUsed?.['1-0'], 1);
      const grant = attackBoostWeaponGrant(ready, source, false, [target]);
      assert.equal(!!grant?.ignoresCover, mode !== 'lethalSustained');
      assert.equal(grant?.lethalHits, mode !== 'coverSustained');
      assert.equal(grant?.sustainedHits, mode === 'coverLethal' ? undefined : 1);
      return;
    }
    if (targetKeywords || excludedTargets) {
      const wrong = structuredClone(ready);
      const opponent = wrong.models![1];
      opponent.keywords = excludedTargets ? [excludedTargets[0]] : ['INFANTRY'];
      wrong.armies![2]![0].models[0].keywords = opponent.keywords;
      assert.equal(attackBoostWeaponGrant(wrong, source, melee, [opponent]), undefined);
    }
    const pending = applyAction(ready, [], 1, { type: 'proposeShot', mode: melee ? 'melee' : undefined,
      attacker: source.id, target: target.id, weapon: 0 }).state;
    const result = withRecordedMatchRandom([6, 6, 6, 1, 1, 6, 6],
      () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot;
    assert.equal(result?.automaticWounds ?? 0, Number(['lethal', 'lethalLance', 'lethalSustained', 'hazardousCombined', 'coverLethal'].includes(mode)));
    assert.equal(result?.extraHits ?? 0, Number(['sustained', 'lethalSustained', 'hazardousCombined', 'coverSustained'].includes(mode)));
    assert.equal(result?.hazardRolls?.length ?? 0, Number(mode === 'hazardousCombined' || mode === 'hazardousAp'));
    if (mode === 'strengthOnly' || mode === 'hazardousAp') {
      assert.equal(result?.dicePools?.[0]?.wound.threshold, 4);
      assert.equal(result?.dicePools?.[0]?.saves[0]?.ap, mode === 'hazardousAp' ? -1 : 0);
    }
  });
}

test('Stand to the End penalizes stronger attacks, or all attacks while Entrenched', () => {
  const rule = 'Stand to the End';
  const state = lethalFixture('Ceramite Sentinels', ['ADEPTUS ASTARTES', 'INFANTRY']);
  state.active = 2;
  const [defender, enemy] = state.models!;
  const area = [{ x: 18, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 22 }, { x: 18, y: 22 }];
  const attack = (toughness: number, entrenched: boolean, keywords = defender.keywords) => {
    const staged = structuredClone(state);
    staged.armies![1]![0].models[0].toughness = toughness;
    staged.models![0].keywords = keywords;
    if (entrenched) staged.layout = { id: 'entrenched', name: 'Entrenched', terrain: [], terrainAreas: [area], objectives: [] };
    return applyAction(staged, [], 2, { type: 'proposeShot', attacker: enemy.id, target: defender.id, weapon: 0 }).state;
  };
  const protect = (pending: Snapshot) => applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const woundThreshold = (pending: Snapshot) => withRecordedMatchRandom([6, 6, 1], () =>
    applyAction(protect(pending), [], 1, { type: 'approve' })).state.lastShot?.dicePools?.[0]?.wound.threshold;
  assert.equal(woundThreshold(attack(3, false)), 4);
  assert.equal(woundThreshold(attack(4, false)), 4);
  assert.equal(woundThreshold(attack(4, true)), 5);
  for (const type of ['VEHICLE', 'MONSTER']) assert.throws(() => protect(attack(3, false, ['ADEPTUS ASTARTES', type])), new RegExp(rule));
});

test('Veiled Blade Prime Target only upgrades the wound reroll for an Assassin targeting an enemy Warlord', () => {
  const rule = 'Prime Target';
  const state = lethalFixture('Veiled Blade Elimination Force', ['AGENTS OF THE IMPERIUM', 'OFFICIO ASSASSINORUM']);
  const [source, target] = state.models!;
  const weapon = shooter.weapons![0];
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(attackBoostRollEffects(paid, source, [target], weapon), undefined);
  target.keywords = ['CHARACTER'];
  assert.equal(attackBoostRollEffects(paid, source, [target], weapon)?.woundOnes, rule);
  target.keywords.push('WARLORD');
  assert.equal(attackBoostRollEffects(paid, source, [target], weapon)?.wound, rule);
  const other = { ...source, keywords: ['AGENTS OF THE IMPERIUM'] };
  paid.armies![1]![0].models[0].keywords = other.keywords;
  assert.equal(attackBoostRollEffects(paid, other, [target], weapon)?.woundOnes, rule);
  assert.equal(attackBoostRollEffects(paid, other, [target], weapon)?.wound, undefined);
});

for (const rule of attackBoostStratagemNames) {
  const config = attackBoostStratagems[rule];
  if (['Devastating Reprise', 'Ruination’s Bounty', 'Crazed Focus', 'Infernal Sacrifice', 'Hungry for Combat', 'Exemplar’s Wisdom'].includes(rule) ||
      config.pairKeywords || config.modes || config.expires ||
      !config.criticalHit && !config.successfulCriticalHit && !config.grants && !config.woundBonus && !config.apBonus && !config.strengthBonus && !config.attackBonus &&
      !config.torrentAttackMode && !config.hitBonus && !config.damageBonus) continue;
  test(rule + ' grants the GDC attack effects and checks the attack target', () => {
    let state = rule === 'Purgation Sweep' ? lethalFixture(config.detachment, ['Anathema Psykana', 'Infantry'], 'Witchseeker Squad') :
      lethalFixture(config.detachment, [...config.keywords, ...(config.anyKeyword?.slice(0, 1) ?? []), ...(config.keywordGroups?.[0] ?? [])]);
    state.scores![1]!.cp = config.cost;
    const melee = !config.phases.includes(2);
    state.phase = melee ? 4 : 2;
    if (rule === 'Scouring Warpflame') state.flowOfMagic = { 1: { phase: movementPhaseKey(state), neutral: true, enemy: false } };
    if (rule === 'Vengeful Destruction') state.chaosMarkedTargets = { 1: { unit: '2-0', expires: 4 } };
    if (rule === 'Drive Them Out!' || rule === 'Titanic Bombardment') {
      const x = rule === 'Titanic Bombardment' ? 20 : 30;
      state.layout = { id: 'line', name: 'Defensive line', terrain: [], objectives: [
        { name: 'West', marker: { x: x - 5, y: 20 } }, { name: 'East', marker: { x: x + 5, y: 20 } },
      ] };
      state.knightFoundations = { 1: [0, 1] };
      if (rule === 'Titanic Bombardment') {
        const moved = structuredClone(state);
        moved.models![0].movedOnTurn = cpTurn(moved);
        assert.equal(rosterStratagemTargets(moved, 1, rule).length, 0);
      }
    }
    if (rule === 'Desperate Pledge') state.darkPacts = { '1-0': { phase: '1:1:2', mode: 'lethal', both: false, unholy: false, contract: true } };
    if (config.openingPhase) state.phaseOpening = movementPhaseKey(state);
    if (config.whollyInPowerMatrix) {
      const zone = (left: number, right: number) => [{ x: left, y: 1 }, { x: right, y: 1 }, { x: right, y: 39 }, { x: left, y: 39 }];
      state.setup = { defender: 1, sideWinner: 1, ready: [] };
      state.layout = { id: 'matrix', name: 'Matrix', terrain: [], objectives: [],
        zones: { defender: zone(1, 22), attacker: zone(36, 59) } };
    }
    if (melee) {
      state.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0], range: null }];
      state.models![1].position = { x: 21, y: 20 };
      state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    }
    const [source, target] = state.models!;
    if (config.hiddenSource) {
      const area = [{ x: 19, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 22 }, { x: 19, y: 22 }];
      const wall = [{ x: 19, y: 21 }, { x: 22, y: 21 }, { x: 22, y: 22 }, { x: 19, y: 22 }];
      source.keywords!.push('INFANTRY');
      state.layout = { id: 'hidden', name: 'Hidden', objectives: [], terrainAreas: [area],
        terrain: [{ name: 'Wall', category: 'dense', height: 4, polygon: wall, platforms: [] }] };
    }
    if (config.torrentAttackMode || config.grantsOnlyToTorrent || config.apTorrentOnly) {
      state.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0], hit: null, keywords: ['Torrent'] }];
    }
    if (config.targetAcquisitionObjective) {
      state.layout = { id: 'goal', name: 'Goal', terrain: [], objectives: [
        { name: 'Acquisition', marker: target.position! }, { name: 'Other marker', marker: { x: 15, y: 17 } },
      ] };
      state.acquisitionObjectives = { 1: { index: 0, turn: 2 } };
    }
    if (config.targetState) target.wounds = 3;
    if (config.weapons) state.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0], range: melee ? null : 30,
      name: config.weapons[0].replace('-', '‑') }];
    const support = config.chooseEnemy && config.chooseEnemy !== true ? config.chooseEnemy : config.targetNearSupport ?? config.sourceNearSupport;
    if (support) {
      const keywords = [...(support.keywords ?? []), ...(support.modelKeywords ?? []), ...(support.anyKeyword?.slice(0, 1) ?? [])];
      state.armies![1]!.push({ name: 'Support', models: [{ ...shooter, keywords }] });
      state.models!.push({ ...source, id: '1-1-0-0', unit: 'Support', keywords,
        position: { x: 20 + Math.min(7, support.distance - 2), y: 24 } });
    }
    if (config.targetKeywords) target.keywords = [...(target.keywords ?? []), config.targetKeywords[0]];
    if (config.grantsWhenTargetShocked) target.battleShocked = true;
    if (config.strengthBonus) state.armies![2]![0].models[0].toughness = 4 + config.strengthBonus;
    if (config.criticalHit || config.successfulCriticalHit) {
      state.armies![1]![0].models[0].weapons![0].keywords = ['LETHAL HITS'];
    }
    if (config.grants?.ignoresCover) state.armies![2]![0].models[0].rules = ['Stealth'];
    const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'], enemyTarget: config.chooseEnemy ? '2-0' : undefined };
    if (config.order) {
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state.guardOrders = { '1-0': [config.order] };
    }
    if (config.attached) {
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state.armies![1]![0].models.push({ ...shooter, sourceUnit: 'Leader', keywords: [...config.keywords, 'CHARACTER'] });
      state.models!.push({ ...source, id: '1-0-1-0', position: { x: 19, y: 20 } });
    }
    if (config.charged) assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    if (config.onFightSelection && state.phase === 4) {
      const alreadyFought: Snapshot = { ...state, fighting: { phase: movementPhaseKey(state), eligible: ['1-0', '2-0'], used: ['1-0'] } };
      assert.throws(() => applyAction(alreadyFought, [], 1, use), new RegExp(rule));
    }
    if (config.belowStartingStrength) {
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      source.wounds = 1;
    }
    if (config.charged || config.grants?.lance) {
      state.charges = { '1-0': { phase: '1:1:3', target: '2-0', successful: true, moved: true, dice: [3, 3] } };
    }
    if (config.deepStrikeArrival) {
      state.arrivals = { '1-0': { round: 1, active: 1, phase: 1, method: 'reserve', deepStrike: false } };
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state.arrivals['1-0'].deepStrike = true;
    }
    if (config.reserveArrival) {
      const selected = { ...state, shootingSelection: { unit: '1-0', phase: '1:1:2' } };
      assert.throws(() => applyAction(selected, [], 1, use), new RegExp(rule));
      state.arrivals = { '1-0': { round: 1, active: 1, phase: 1, method: 'reserve' } };
    }
    if (config.disembarked) {
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state.arrivals = { '1-0': { round: 1, active: 1, phase: 1, method: 'transport', transport: '1-1-0-0' } };
    }
    if (rule === 'Rites of Fire') target.position = { x: 25, y: 20 };
    if (rule === 'Kustom Dakka') target.keywords = state.armies![2]![0].models[0].keywords = ['INFANTRY'];
    if (config.targetObjective) state.layout = { id: 'goal', name: 'Goal', terrain: [],
      objectives: [{ name: 'Objective', marker: target.position! }] };
    if (config.onShootingSelection) {
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
    }
    if (config.keywordGroups?.[0].length === 2) {
      const incomplete = lethalFixture(config.detachment, [config.keywordGroups[0][0]]);
      const alternate = lethalFixture(config.detachment, [...config.keywordGroups[1]]);
      assert.throws(() => applyAction(incomplete, [], 1, use), new RegExp(rule));
      assert.equal(applyAction(alternate, [], 1, use).state.scores?.[1]?.cp, 0);
    }
    if (rule === 'Tailored Toxins') {
      assert.throws(() => applyAction(state, [], 1, use), /Tailored Toxins/);
      state.murderousAgenda = { 1: { mode: 'Trophy Hunters', target: '2-0' } };
    }
    const prepared = applyAction(state, [], 1, use).state;
    assert.equal(prepared.scores?.[1]?.cp, 0);
    if (config.targetAcquisitionObjective) {
      assert.equal(attackBoostRollEffects(prepared, source, [target], shooter.weapons![0])?.woundBonus, true);
      assert.equal(attackBoostRollEffects({ ...prepared, acquisitionObjectives: { 1: { index: 1, turn: 2 } } },
        source, [target], shooter.weapons![0])?.woundBonus, undefined);
    }
    if (config.onFightSelection && melee) assert.equal(prepared.fightActivation?.unit, '1-0');
    if (config.apTorrentOnly) {
      assert.ok(!attackBoostRollEffects(prepared, source, [target], shooter.weapons![0])?.apBonus);
      assert.equal(attackBoostRollEffects(prepared, source, [target], prepared.armies![1]![0].models[0].weapons![0])?.apBonus, true);
    }
    if (config.apDoctrine) {
      const weapon = prepared.armies![1]![0].models[0].weapons![0];
      assert.ok(!attackBoostRollEffects(prepared, source, [target], weapon)?.apBonus);
      const withDoctrine = structuredClone(prepared);
      withDoctrine.armies![1]![0].models[0].rules = ['Combat Doctrines'];
      withDoctrine.combatDoctrines = { 1: { mode: config.apDoctrine, turn: cpTurn(state), used: [config.apDoctrine] } };
      assert.equal(attackBoostRollEffects(withDoctrine, source, [target], weapon)?.apBonus, true);
    }
    if (config.grants?.psychic) assert.equal(attackBoostWeaponGrant(prepared, source, melee)?.psychic, true);
    if (config.grants?.assault) {
      assert.equal(attackBoostWeaponGrant(prepared, source, melee)?.assault, true);
      const advanced: Snapshot = { ...prepared, advances: { '1-0': { turn: cpTurn(prepared), roll: 4 } } };
      const shot = { type: 'proposeShot' as const, attacker: source.id, target: target.id, weapon: 0 };
      assert.equal(applyAction(advanced, [], 1, shot).state.pending?.type, 'shot');
      assert.throws(() => applyAction({ ...state, advances: advanced.advances }, [], 1, shot), /Advance/);
    }
    if (config.excludedKeywords) {
      const excluded = structuredClone(state);
      excluded.models![0].keywords!.push(config.excludedKeywords[0]);
      assert.throws(() => applyAction(excluded, [], 1, use), new RegExp(rule));
    }
    const attack = (ready: Snapshot, shotTarget = target.id) => {
      const attackState = config.whollyInPowerMatrix ? { ...ready, layout: undefined } : ready;
      const pending = applyAction(attackState, [], 1, { type: 'proposeShot', mode: melee ? 'melee' : undefined,
        attacker: source.id, target: shotTarget, weapon: 0 }).state;
      if (rule === 'Methodical Brutality' || rule === 'Ensorcelled Infusion') return withEvaluationSeed(1542, () => {
        let played = applyAction(pending, [], 2, { type: 'approve' }).state;
        for (let count = 0; count < 3 && ['Armoured Wrath', 'Warpfire Infusion'].includes(played.attackRollWindow?.rule ?? ''); count++) {
          played = applyAction(played, [], 1, { type: 'resolveAttackRoll', choice: 'keep' }).state;
        }
        return played.lastShot;
      });
      const fixed = config.fixedWeaponAttacks?.[ready.armies![1]![0].models[0].weapons![0].name] ?? Math.max(3, (config.attackBonus ?? 0) + 1);
      if (config.criticalWoundAp) return withEvaluationSeed(config.grants?.ignoresCover ? 690 : 260,
        () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot;
      if (config.criticalHit || config.successfulCriticalHit) return withRecordedMatchRandom([5, 1, 1],
        () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot;
      if (config.damageBonus) return withRecordedMatchRandom([6, 6, 1],
        () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot;
      return withRecordedMatchRandom([...Array<number>(2 * fixed).fill(6), ...Array<number>(12).fill(1)],
        () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot;
    };
    const result = attack(prepared);
    if (config.grants?.heavy) {
      assert.equal(result?.dicePools?.[0]?.hit.threshold, 2);
      const moved = structuredClone(prepared);
      moved.models![0].movementUsed = { phase: '1:1:1', distance: 4 };
      assert.equal(attack(moved)?.dicePools?.[0]?.hit.threshold, 3);
    }
    if (config.damageBonus) {
      assert.equal(result?.dicePools?.[0]?.damage[0]?.lost, 2);
      if (config.targetKeywords) {
        const infantry = structuredClone(prepared);
        infantry.models![1].keywords = ['INFANTRY'];
        infantry.armies![2]![0].models[0].keywords = ['INFANTRY'];
        assert.equal(attack(infantry)?.dicePools?.[0]?.damage[0]?.lost, 1);
      }
    }
    if (config.criticalHit || config.successfulCriticalHit) {
      assert.equal(result?.automaticWounds, 1);
      const poorSkill = structuredClone(prepared);
      poorSkill.armies![1]![0].models[0].weapons![0].hit = 6;
      assert.equal(attack(poorSkill)?.automaticWounds ?? 0, config.successfulCriticalHit ? 0 : 1);
      if (config.targetState === 'below-half') {
        const healed = structuredClone(prepared);
        healed.models![1].wounds = healed.models![1].maxWounds / 2;
        assert.equal(attack(healed)?.automaticWounds ?? 0, 0);
      }
    }
    if (config.grants?.lethalHits) assert.equal(result?.automaticWounds, 1);
    if (config.grants?.precision) {
      const testTarget = structuredClone(prepared);
      const leader = { ...target, id: '2-0-1-0', name: 'Leader', keywords: ['CHARACTER'] };
      testTarget.models!.push(leader);
      testTarget.armies![2]![0].models.push({ ...enemy, sourceUnit: 'Leader', keywords: ['CHARACTER'] });
      const pending = applyAction(testTarget, [], 1, { type: 'proposeShot', mode: melee ? 'melee' : undefined,
        attacker: source.id, target: target.id, weapon: 0, precisionTarget: leader.id }).state;
      const targeted = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
      assert.equal(targeted.lastShot?.dicePools?.[0]?.damage[0]?.id, leader.id);
      if (config.targetObjective) assert.equal(attackBoostWeaponGrant({ ...testTarget, layout: undefined }, source, melee, [target]), undefined);
    }
    if (config.grants?.devastatingWounds) assert.equal(result?.mortalWounds, 1 + (config.grants.sustainedHits ?? 0));
    if (config.grants?.lethalHits && config.targetKeywords) {
      const ineligible = structuredClone(prepared);
      ineligible.models![1].keywords = ['INFANTRY'];
      ineligible.armies![2]![0].models[0].keywords = ['INFANTRY'];
      assert.equal(attack(ineligible)?.automaticWounds ?? 0, 0);
    }
    if (config.grantsWhenTargetShocked) {
      const unshocked = structuredClone(prepared);
      unshocked.models![1].battleShocked = false;
      assert.equal(attack(unshocked)?.mortalWounds ?? 0, 0);
    }
    if (config.grants?.sustainedHits) assert.equal(result?.extraHits, rule === 'Titanic Bombardment' ? 2 : 1);
    if (config.chooseEnemy) {
      assert.throws(() => applyAction(state, [], 1, { ...use, enemyTarget: undefined }), new RegExp(rule));
      const other = structuredClone(prepared);
      other.armies![2]!.push({ name: 'Second target', models: [structuredClone(enemy)] });
      other.models!.push({ ...target, id: '2-1-0-0', unit: 'Second target', position: melee ? { x: 20, y: 21 } : { x: 27, y: 24 } });
      if (config.onlyMarkedEnemy) assert.throws(() => attack(other, '2-1-0-0'), new RegExp(rule));
      else assert.equal(attack(other, '2-1-0-0')?.extraHits ?? 0, 0);
    }
    if (support) {
      const distant = structuredClone(state);
      distant.models!.find(model => model.id === '1-1-0-0')!.position = { x: 3, y: 40 };
      if (config.chooseEnemy || config.sourceNearSupport) assert.throws(() => applyAction(distant, [], 1, use), new RegExp(rule));
      else {
        const withoutSupport = applyAction(distant, [], 1, use).state;
        assert.equal(attack(withoutSupport)?.automaticWounds ?? 0, 0);
      }
    }
    if (config.woundBonus) assert.equal(result?.dicePools?.[0]?.wound.threshold, 4);
    if (config.isolatedTarget) {
      const reinforced = structuredClone(prepared);
      reinforced.models!.push({ ...target, id: '2-1-0-0', position: { x: 31, y: 21 } });
      assert.equal(attack(reinforced)?.dicePools?.[0]?.wound.threshold, 5);
    }
    if (config.woundBonusCondition === 'tougher-than-source') {
      const even = structuredClone(prepared);
      even.armies![1]![0].models[0].toughness = even.armies![2]![0].models[0].toughness;
      assert.equal(attack(even)?.dicePools?.[0]?.wound.threshold, 5);
    }
    if (config.apBonus) assert.equal(result?.dicePools?.[0]?.saves?.[0]?.ap, -Number(config.apBonus));
    if (config.criticalWoundAp) {
      assert.equal(result?.dicePools?.[0]?.saves?.[0]?.ap, -1);
      const pending = applyAction(prepared, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
      const ordinary = withEvaluationSeed(config.grants?.ignoresCover ? 688 : 258,
        () => applyAction(pending, [], 2, { type: 'approve' })).state;
      assert.equal(ordinary.lastShot?.dicePools?.[0]?.saves[0]?.ap, 0);
    }
    if (config.apUnitKeyword) {
      const improved = structuredClone(prepared);
      improved.models![0].keywords!.push(config.apUnitKeyword);
      assert.equal(result?.dicePools?.[0]?.saves?.[0]?.ap, 0);
      assert.equal(attack(improved)?.dicePools?.[0]?.saves?.[0]?.ap, -1);
    }
    if (config.grants?.lance) {
      assert.equal(result?.dicePools?.[0]?.wound.threshold, 4);
      assert.equal(attack({ ...prepared, charges: undefined })?.dicePools?.[0]?.wound.threshold, 5);
    }
    if (config.ballisticBonus || config.weaponSkillBonus || config.hitBonus) assert.equal(result?.dicePools?.[0]?.hit.threshold, 2);
    if (config.grants?.hazardous) {
      assert.equal(result?.hazardRolls?.length, 1);
      if (config.excludedModelKeyword) {
        const excluded = structuredClone(prepared);
        excluded.models![0].keywords!.push(config.excludedModelKeyword);
        assert.equal(attack(excluded)?.hazardRolls?.length ?? 0, 0);
        assert.equal(attack(excluded)?.dicePools?.[0]?.hit.threshold, 3);
      }
    }
    if (config.grants?.ignoresCover && !config.torrentAttackMode) assert.equal(result?.dicePools?.[0]?.hit.threshold, 4);
    if (config.strengthBonus) assert.equal(result?.dicePools?.[0]?.wound.threshold, 4);
    if (config.weapons) {
      const unlisted = structuredClone(prepared);
      unlisted.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0], range: melee ? null : 30 }];
      assert.equal(attack(unlisted)?.dicePools?.[0]?.saves?.[0]?.ap, 0);
    }
    if (config.fixedWeaponAttacks) {
      assert.deepEqual(result?.dicePools?.[0]?.attackCounts, [8]);
      const alternate = structuredClone(prepared);
      alternate.armies![1]![0].models[0].weapons![0].name = 'titanic feet';
      assert.deepEqual(attack(alternate)?.dicePools?.[0]?.attackCounts, [12]);
    }
    if (config.miracleOnKill) {
      const victims = structuredClone(prepared);
      victims.models![1].wounds = 1;
      victims.models!.push({ ...victims.models![1], id: '2-0-0-1' });
      victims.armies![2]![0].models[0].count = 2;
      victims.armies![1]![0].models[0].weapons![0].attacks = 2;
      const pending = applyAction(victims, [], 1, { type: 'proposeShot', mode: melee ? 'melee' : undefined,
        attacker: source.id, target: target.id, weapon: 0 }).state;
      const resolved = withRecordedMatchRandom([6, 6, 6, 6, 1, 1, 5], () => applyAction(pending, [], 2, { type: 'approve' }));
      assert.equal(resolved.state.lastShot?.destroyed?.length, 2);
      assert.deepEqual(resolved.state.miracleDice?.[1]?.map(die => die.value), [5]);
      assert.match(resolved.label, new RegExp(rule + '.*Miracle Die: 5'));
    }
    if (config.grants?.rapidFire) assert.equal(result?.hitRolls.length, 2);
    if (config.targetState) {
      const healed = structuredClone(prepared);
      healed.models![1].wounds = healed.models![1].maxWounds;
      const unmodified = attack(healed);
      if (config.apBonus) assert.equal(unmodified?.dicePools?.[0]?.saves?.[0]?.ap, 0);
      if (config.hitBonus) assert.equal(unmodified?.dicePools?.[0]?.hit.threshold, 3);
      if (config.targetState === 'shocked-or-below-half' && config.apBonus) {
        healed.models![1].battleShocked = true;
        assert.equal(attack(healed)?.dicePools?.[0]?.saves?.[0]?.ap, -1);
      }
      if (config.woundBonusCondition === 'target-below-half') {
        healed.models![1].wounds--;
        const lightDamage = attack(healed);
        assert.equal(lightDamage?.dicePools?.[0]?.hit.threshold, 2);
        assert.equal(lightDamage?.dicePools?.[0]?.wound.threshold, 5);
      }
    }
    if (config.woundBonusCondition === 'stronger-target') {
      const weaker = structuredClone(prepared);
      weaker.armies![2]![0].models[0].toughness = 3;
      assert.equal(attack(weaker)?.dicePools?.[0]?.wound.threshold, 3);
    }
    if (config.targetWithin) {
      const distant = structuredClone(prepared);
      distant.models![1].position = { x: 40, y: 20 };
      const result = attack(distant);
      assert.equal(result?.dicePools?.[0]?.saves?.[0]?.ap, 0);
      if (config.strengthBonus) assert.equal(result?.dicePools?.[0]?.wound.threshold, 5);
    }
    if (config.targetWithinOfUnit) {
      const distant = structuredClone(prepared);
      distant.models![1].position = { x: 40, y: 20 };
      assert.equal(attack(distant)?.dicePools?.[0]?.wound.threshold, 5);
      distant.models!.push({ ...distant.models![0], id: '1-0-0-1', position: { x: 32, y: 20 } });
      assert.equal(attack(distant)?.dicePools?.[0]?.wound.threshold, 4);
    }
    if (config.attackBonus) assert.deepEqual(result?.dicePools?.[0]?.attackCounts, [1 + config.attackBonus]);
    if (config.assaultHalfRange) {
      const distant = structuredClone(prepared);
      distant.models![1].position = { x: 40, y: 20 };
      assert.deepEqual(attack(distant)?.dicePools?.[0]?.attackCounts, [1]);
    }
    if (config.excludedModelKeyword) {
      const excluded = structuredClone(prepared);
      excluded.models![0].keywords!.push(config.excludedModelKeyword);
      assert.deepEqual(attack(excluded)?.dicePools?.[0]?.attackCounts, [1]);
    }
    if (config.torrentAttackMode) {
      assert.deepEqual(result?.dicePools?.[0]?.attackCounts, [config.torrentAttackMode === 'fixed-six' ? 6 : 2]);
      const conventional = structuredClone(prepared);
      conventional.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0] }];
      assert.deepEqual(attack(conventional)?.dicePools?.[0]?.attackCounts, [1]);
      if (config.grants?.ignoresCover) assert.equal(attack(conventional)?.dicePools?.[0]?.hit.threshold, 4);
      if (config.torrentAttackMode === 'purgation') {
        const shocked = structuredClone(prepared);
        shocked.models![1].battleShocked = true;
        assert.deepEqual(attack(shocked)?.dicePools?.[0]?.attackCounts, [3]);
      }
    }
    if (config.targetObjective && config.woundBonus) assert.equal(attack({ ...prepared, layout: undefined })?.dicePools?.[0]?.wound.threshold, 5);
    if (config.woundBonus && (config.modelKeyword || config.targetKeywords)) {
      const ineligible = structuredClone(prepared);
      const seat = config.modelKeyword ? 1 : 2;
      ineligible.models![seat - 1].keywords = ['INFANTRY'];
      ineligible.armies![seat]![0].models[0].keywords = ['INFANTRY'];
      assert.equal(attack(ineligible)?.dicePools?.[0]?.wound.threshold, 5);
    }
    if (config.improvedSustainedKeywords) {
      const improved = structuredClone(prepared);
      improved.models![0].keywords!.push(config.improvedSustainedKeywords[0]);
      assert.equal(attack(improved)?.extraHits, 2);
    }
  });
}

for (const rule of rangedLethalStratagemNames) {
  test(rule + ' checks timing, eligibility and CP before granting Lethal Hits', () => {
    const config = rangedLethalStratagems[rule];
    const state = lethalFixture(config.detachment, [...config.keywords, ...(config.anyKeyword?.slice(0, 1) ?? [])]);
    state.guardOrders = { '1-0': ['Take Aim!'] };
    const selected: Snapshot = { ...state, shootingSelection: { unit: '1-0', phase: '1:1:2' } };
    const before = config.timing === 'before-selection';
    const legal = before ? state : selected;
    assert.equal(rangedLethalStratagemTargets(before ? selected : state, 1, rule).length, 0);
    assert.equal(rangedLethalStratagemTargets(legal, 2, rule).length, 0);
    assert.equal(rangedLethalStratagemTargets({ ...legal, phase: 3 }, 1, rule).length, 0);
    assert.equal(rangedLethalStratagemTargets({ ...legal, rosterDetachments: {} }, 1, rule).length, 0);
    assert.equal(rangedLethalStratagemTargets({ ...legal, scores: {} }, 1, rule).length, 0);
    if (config.order) assert.equal(rangedLethalStratagemTargets({ ...legal, guardOrders: {} }, 1, rule).length, 0);
    assert.equal(rangedLethalStratagemTargets(legal, 1, rule).length, 1);
    if (config.excludedKeywords) {
      const excluded = { ...legal, models: legal.models!.map((model, index) => index === 0
        ? { ...model, keywords: [...(model.keywords ?? []), ...config.excludedKeywords!] } : model) };
      assert.equal(rangedLethalStratagemTargets(excluded, 1, rule).length, 0);
    }
    const action = { type: 'useRangedLethalStratagem' as const, rule, unit: '1-0' };
    const powered = applyAction(legal, [], 1, action);
    assert.equal(powered.state.scores?.[1]?.cp, 0);
    assert.match(powered.label, new RegExp(rule));
    const [source, target] = powered.state.models!;
    assert.equal(rangedLethalStratagemApplies(powered.state, source, [target]), !config.objective);
    if (config.targetWithin) {
      assert.equal(rangedLethalStratagemApplies(powered.state, source, [{ ...target, position: { x: 40, y: 20 } }]), false);
    }
    if (config.targetKeywords) {
      assert.equal(rangedLethalStratagemApplies(powered.state, source, [{ ...target, id: '2-9-0-0', keywords: ['Infantry'] }]), false);
    }
    if (config.objective) {
      const near: Snapshot = { ...legal, layout: { id: 'goal', name: 'Goal', terrain: [],
        objectives: [{ name: 'Objective', marker: { x: 20, y: 20 } }] } };
      const poweredNear = applyAction(near, [], 1, action).state;
      assert.equal(rangedLethalStratagemApplies(poweredNear, source, [target]), true);
    }
  });
}

test('Lethal Dosage feeds the normal attack resolver and records the automatic wound', () => {
  const state = lethalFixture('Rad-Zone Corps', ['Adeptus Mechanicus']);
  const powered = applyAction(state, [], 1, { type: 'useRangedLethalStratagem', rule: 'Lethal Dosage', unit: '1-0' }).state;
  const [source, target] = powered.models!;
  const pending = applyAction(powered, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([6, 1, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.automaticWounds, 1);
});

test('Close-range Shoot-out grants two independent critical-hit effects only after selecting the unit', () => {
  const state = lethalFixture('Outlander Claw', ['GENESTEALER CULTS', 'MOUNTED']);
  const [source, target] = state.models!;
  const rule = 'Close-range Shoot-out' as const;
  const pay = { type: 'useRangedLethalStratagem' as const, rule, unit: '1-0' };
  assert.throws(() => applyAction(state, [], 1, pay));
  const selected = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  const powered = applyAction(selected, [], 1, pay).state;
  const pending = applyAction(powered, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([6, 1, 1, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.automaticWounds, 1);
  assert.equal(result.lastShot?.extraHits, 1);
  assert.equal(result.lastShot?.dicePools?.[0]?.wound.rolls.length, 1);
});

test('Blitzing Firepower upgrades innate Sustained Hits 1 at 12 inches', () => {
  const rule = 'Blitzing Firepower';
  const card = attackBoostStratagems[rule];
  const state = lethalFixture(card.detachment, [...card.keywords]);
  const [source, target] = state.models!;
  const ready = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const fire = (x: number, innate: boolean, hit = 5) => {
    const fixture = structuredClone(ready);
    fixture.models![1].position = { x, y: 20 };
    fixture.armies![1]![0].models[0].weapons![0].keywords = innate ? ['Sustained Hits 1'] : [];
    const shot = applyAction(fixture, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    return withRecordedMatchRandom([hit, 1, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot?.extraHits ?? 0;
  };
  assert.equal(fire(33, true), 1);
  assert.equal(fire(30, false), 0);
  assert.equal(fire(34, true), 0);
  assert.equal(fire(33, false, 6), 1);
  assert.equal(fire(34, false, 6), 0);
});

test('Cleansing Flames leaves non-Torrent weapons unchanged', () => {
  const rule = 'Cleansing Flames';
  const card = attackBoostStratagems[rule];
  const state = lethalFixture(card.detachment, [...card.keywords]);
  state.scores![1]!.cp = card.cost;
  const used = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const [source, target] = used.models!;
  const shot = applyAction(used, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const report = withRecordedMatchRandom([6, 6, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot;
  assert.equal(report?.mortalWounds ?? 0, 0);
  assert.deepEqual(report?.saveRolls, [6]);
});

test('Will-sapping Salvo changes Damage only on the Culexus Assassin', () => {
  const rule = 'Will-sapping Salvo';
  const card = attackBoostStratagems[rule];
  for (const culexus of [false, true]) {
    const state = lethalFixture(card.detachment, [...card.keywords, ...(culexus ? ['CULEXUS ASSASSIN'] : [])]);
    const used = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
    const [source, target] = used.models!;
    const shot = applyAction(used, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    const report = withRecordedMatchRandom([5, 6, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot;
    assert.equal(report?.losses.find(loss => loss.id === target.id)?.wounds, culexus ? 3 : 1);
  }
});

test('Champions of Faith stratagems use the current Righteous Purpose selection', () => {
  const state = lethalFixture('Champions of Faith', ['ADEPTA SORORITAS']);
  const [source] = state.models!;
  const rule = 'Suffer Not The Unfaithful' as const;
  const use = { type: 'useRosterStratagem' as const, rule: 'Suffer Not The Unfaithful' as const, units: ['1-0'], weaponMode: 'lethal' as const };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  state.righteousPurpose = { 1: { turn: 2, units: ['1-0'] } };
  for (const mode of ['lethal', 'sustained'] as const) {
    const used = applyAction(state, [], 1, { ...use, weaponMode: mode }).state;
    const grant = attackBoostWeaponGrant(used, source, false);
    if (mode === 'lethal') assert.equal(grant?.lethalHits, true);
    else assert.equal(grant?.sustainedHits, 1);
    assert.equal(used.scores?.[1]?.cp, 0);
  }
  const incoming = { ...state, active: 2 as const, floatingDeathDamage: { target: '1-0', wounds: 1 } };
  const shield = applyAction(incoming, [], 1, { type: 'useRosterStratagem', rule: 'Shield of Denial', units: ['1-0'] }).state;
  assert.equal(feelNoPainThreshold(shield, source, true), 5);
  assert.equal(feelNoPainThreshold(shield, source, false), undefined);
});

test('Pious Enmity always rerolls ones to Hit and only rerolls Wound against a Monster or Vehicle', () => {
  const card = attackBoostStratagems['Pious Enmity'];
  const state = lethalFixture(card.detachment, ['JUDICIAR']);
  state.phase = 4;
  const [source, target] = state.models!;
  target.position = { x: 21, y: 20 };
  state.armies![1]![0].models[0].weapons![0].range = null;
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const used = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Pious Enmity', units: ['1-0'] }).state;
  const weapon = used.armies![1]![0].models[0].weapons![0];
  const effects = attackBoostRollEffects(used, source, [target], weapon);
  assert.equal(effects?.hitOnes, 'Pious Enmity');
  assert.equal(effects?.woundOnes, 'Pious Enmity');
  const infantry = { ...target, keywords: ['INFANTRY'] };
  used.armies![2]![0].models[0].keywords = ['INFANTRY'];
  assert.equal(attackBoostRollEffects(used, source, [infantry], weapon)?.hitOnes, 'Pious Enmity');
  assert.equal(attackBoostRollEffects(used, source, [infantry], weapon)?.woundOnes, undefined);
});

test('Coordinated Crossfire can name a single Sagitaur or a pair and only improves attacks against the chosen enemy', () => {
  const rule = 'Coordinated Crossfire';
  const card = attackBoostStratagems[rule];
  const state = lethalFixture(card.detachment, ['SAGITAUR']);
  const [source, target] = state.models!;
  state.phaseOpening = '1:1:2';
  const ally = { ...source, id: '1-1-0-0', position: { x: 20, y: 22 } };
  state.models!.push(ally, { ...target, id: '2-1-0-0', position: { x: 30, y: 22 } });
  state.armies![1]!.push({ name: 'Other Sagitaur', models: [{ ...shooter, keywords: ['SAGITAUR'] }] });
  state.armies![2]!.push({ name: 'Second enemy', models: [enemy] });
  const action = { type: 'useRosterStratagem' as const, rule: 'Coordinated Crossfire' as const, enemyTarget: '2-0' };
  const paid = applyAction(state, [], 1, { ...action, units: ['1-0', '1-1'] }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(applyAction(state, [], 1, { ...action, units: ['1-0'] }).state.scores?.[1]?.cp, 0);
  assert.throws(() => applyAction({ ...state, phaseOpening: undefined }, [], 1, { ...action, units: ['1-0'] }), new RegExp(rule));
  for (const member of [source, ally]) {
    const bonuses = attackBoostRollEffects(paid, member, [target], shooter.weapons![0]);
    assert.equal(bonuses?.hitOnes, rule);
    assert.equal(bonuses?.woundOnes, rule);
    assert.equal(attackBoostRollEffects(paid, member, [paid.models!.at(-1)!], shooter.weapons![0]), undefined);
  }
});

test('Eye of the Pack rerolls a Wound roll of 2 and reports the source', () => {
  const state = lethalFixture('Saga of the Great Wolf', ['ADEPTUS ASTARTES', 'INFANTRY']);
  const [attacker, target] = state.models!;
  const selected = applyAction(state, [], 1, { type: 'selectShootingUnit', id: attacker.id }).state;
  const active = applyAction(selected, [], 1, { type: 'useRosterStratagem', rule: 'Eye of the Pack', units: ['1-0'] }).state;
  const pending = applyAction(active, [], 1, { type: 'proposeShot', attacker: attacker.id, target: target.id, weapon: 0 }).state;
  const two = withRecordedMatchRandom([6, 2, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.deepEqual(two.lastShot?.woundRerolls, [{ index: 0, value: 6, source: 'Eye of the Pack' }]);
  const three = withRecordedMatchRandom([6, 3], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.deepEqual(three.lastShot?.woundRerolls ?? [], []);
});

test('To The Heart Of Heresy improves Strength and grants extra AP only while Righteous', () => {
  const state = lethalFixture('Champions of Faith', ['ADEPTA SORORITAS']);
  const [source, target] = state.models!;
  state.phase = 4;
  state.armies![1]![0].models[0].weapons![0].range = null;
  for (const righteous of [false, true]) {
    if (righteous) state.righteousPurpose = { 1: { turn: 2, units: ['1-0'] } };
    const used = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'To The Heart Of Heresy', units: ['1-0'] }).state;
    const weapon = used.armies![1]![0].models[0].weapons![0];
    const change = attackBoostRollEffects(used, source, [target], weapon);
    assert.equal(change?.strengthBonus, 1);
    assert.equal(!!change?.apBonus, righteous);
  }
});

test('Bastion of Faith extends to nearby Sacresants only if the attacked unit is Righteous', () => {
  const state = lethalFixture('Champions of Faith', ['CELESTIAN SACRESANTS']);
  state.phase = 4;
  state.active = 2;
  const [defender, attacker] = state.models!;
  attacker.position = { x: 21, y: 20 };
  state.armies![2]![0].models[0].weapons![0].range = null;
  state.fightMovement = { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  state.models!.push({ ...defender, id: '1-1-0-0', position: { x: 20, y: 25 } });
  state.armies![1]!.push({ name: 'Other Sacresants', models: [{ ...shooter, keywords: ['CELESTIAN SACRESANTS'] }] });
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, mode: 'melee', weapon: 0 }).state;
  const rule = 'Bastion of Faith' as const;
  const pair = { type: 'useRosterStratagem' as const, rule: 'Bastion of Faith' as const, units: ['1-0', '1-1'] };
  assert.throws(() => applyAction(pending, [], 1, pair), new RegExp(rule));
  pending.righteousPurpose = { 1: { turn: 2, units: ['1-0'] } };
  const farAway = structuredClone(pending);
  farAway.models!.at(-1)!.position = { x: 20, y: 30 };
  assert.throws(() => applyAction(farAway, [], 1, pair), new RegExp(rule));
  const used = applyAction(pending, [], 1, pair).state;
  assert.equal(used.scores?.[1]?.cp, 0);
  for (const unit of pair.units) assert.equal(rosterStratagemActive(used, rule, unit), true);
  const final = withRecordedMatchRandom([3], () => applyAction(used, [], 1, { type: 'approve' })).state;
  assert.equal(final.lastShot?.dicePools?.[0]?.hit.threshold, 4);
});

test('Microscarab Swarm checks the living bodyguard keywords and grants the same save to the Cryptek', () => {
  const rule = 'Microscarab Swarm';
  for (const [keyword, save] of [['NECRON WARRIORS', 5], ['IMMORTALS', 4], ['OTHER', undefined]] as const) {
    const state = lethalFixture('Cryptek Conclave', ['CRYPTEK', 'INFANTRY']);
    state.active = 2;
    const [defender, attacker] = state.models!;
    state.armies![1]![0].models[0].save = 6;
    state.armies![1]![0].models.push({ ...shooter, save: 6, keywords: [keyword] });
    const bodyguard = { ...defender, id: '1-0-1-0', keywords: [keyword], position: { x: 20, y: 22 } };
    state.models!.push(bodyguard);
    const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
    const option = rosterStratagemTargets(pending, 1, rule)[0];
    assert.equal(option.invulnerable, save);
    assert.equal(option.noEffect, save === undefined);
    const used = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
    assert.equal(phaseDefenceSave(used, defender.id), save);
    assert.equal(phaseDefenceSave(used, bodyguard.id), save);
    assert.equal(phaseDefenceSave({ ...used, phase: 3 }, defender.id), undefined);
    const afterCasualty = structuredClone(used);
    afterCasualty.models!.find(model => model.id === bodyguard.id)!.wounds = 0;
    assert.equal(phaseDefenceSave(afterCasualty, defender.id), save);
    const report = withRecordedMatchRandom([6, 6, 6], () => applyAction(used, [], 1, { type: 'approve' })).state.lastShot;
    assert.equal(report?.dicePools?.[0]?.saves[0].threshold, save ?? 6);
  }
});

test('Blinding Radiance can buy a live aura from a nearby Jump Pack unit', () => {
  const state = lethalFixture('Army of Faith', ['ADEPTA SORORITAS', 'INFANTRY']);
  state.active = 2;
  const [defender, attacker] = state.models!;
  const escort = { ...defender, id: '1-1-0-0', keywords: ['ADEPTA SORORITAS', 'JUMP PACK'], position: { x: 23.5, y: 20 } };
  state.armies![1]!.push({ name: 'Jump Pack escort', models: [{ ...shooter, keywords: escort.keywords }] });
  state.models!.push(escort);
  const rule = 'Blinding Radiance';
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const use = { type: 'useRosterStratagem' as const, rule: 'Blinding Radiance' as const, units: ['1-1'] };
  const far = structuredClone(pending);
  far.models!.at(-1)!.position = { x: 25, y: 20 };
  assert.throws(() => applyAction(far, [], 1, use), new RegExp(rule));
  const bought = applyAction(pending, [], 1, use).state;
  assert.equal(bought.scores?.[1]?.cp, 0);
  const moved = structuredClone(bought);
  moved.models!.at(-1)!.position = { x: 25, y: 20 };
  const shoot = (shot: Snapshot) => withRecordedMatchRandom([3, 6, 6], () => applyAction(shot, [], 1, { type: 'approve' }))
    .state.lastShot?.dicePools?.[0]?.hit.threshold;
  assert.equal(shoot(bought), 4);
  assert.equal(shoot(moved), 3);
});

test('Stun Grenades requires a visible target in range and applies the penalty even on a passed test', () => {
  const rule = 'Stun Grenades';
  const state = lethalFixture('Ordo Hereticus, Purgation Force', ['ADEPTUS ARBITES']);
  state.active = 2;
  state.phaseOpening = '1:2:2';
  const [source, target] = state.models!;
  const action = { type: 'useRosterStratagem' as const, rule: 'Stun Grenades' as const, units: ['1-0'], enemyTarget: '2-0' };
  assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  target.keywords = ['INFANTRY'];
  assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
  target.position = { x: 21, y: 20 };
  assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
  target.position = { x: 29, y: 20 };
  const used = withRecordedMatchRandom([6, 6], () => applyAction(state, [], 1, action));
  assert.equal(used.state.scores?.[1]?.cp, 0);
  assert.equal(used.state.models!.find(model => model.id === target.id)?.battleShocked ?? false, false);
  assert.equal(activePostShotEffects(used.state, target.id)[0]?.rule, rule);
  assert.equal(activePostShotEffects({ ...used.state, phase: 3 }, target.id).length, 0);
  const pending = applyAction(used.state, [], 2, { type: 'proposeShot', attacker: target.id, target: source.id, weapon: 0 }).state;
  const report = withRecordedMatchRandom([3], () => applyAction(pending, [], 1, { type: 'approve' })).state.lastShot;
  assert.equal(report?.dicePools?.[0]?.hit.threshold, 4);
});

test('Tribute of Emphatic Veneration applies only after the forced Battle-shock fails', () => {
  const rule = 'Tribute of Emphatic Veneration';
  const state = lethalFixture('Data-psalm Conclave', ['CULT MECHANICUS']);
  state.phase = 1;
  state.phaseOpening = '1:1:1';
  const target = state.models![1];
  const action = { type: 'useRosterStratagem' as const, rule: 'Tribute of Emphatic Veneration' as const, units: ['1-0'], enemyTarget: '2-0' };
  const passed = withRecordedMatchRandom([6, 6], () => applyAction(state, [], 1, action)).state;
  assert.equal(activePostShotEffects(passed, target.id).length, 0);
  const pending = applyAction({ ...state, externalForcedMorale: { 2: true } }, [], 1, action).state;
  assert.equal(pending.forcedMoraleWindow?.tests[0].tributeOwner, 1);
  assert.equal(activePostShotEffects(pending, target.id).length, 0);
  const failed = applyAction(pending, [], 2, { type: 'resolveForcedMorale', dice: [1, 1] }).state;
  assert.equal(activePostShotEffects({ ...failed, active: 2, phase: 2 }, target.id)[0]?.rule, rule);
  assert.equal(activePostShotEffects({ ...failed, active: 1, round: 2, phase: 0 }, target.id).length, 0);
});

test('Unbowed Conviction works only below Starting Strength and lasts to the player’s next Command phase', () => {
  const state = lethalFixture("Medusa's Wrath", ['ADEPTUS ASTARTES']);
  state.phase = 0;
  const [source] = state.models!;
  const action = { type: 'useRosterStratagem' as const, rule: 'Unbowed Conviction' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, action), /Unbowed Conviction/);
  source.wounds = 1;
  const activated = applyAction(state, [], 1, action).state;
  assert.equal(activated.scores?.[1]?.cp, 0);
  const shoot = { ...activated, phase: 2, active: 2 as const };
  assert.deepEqual(commandAttackPenaltyProtection(shoot, source), { skill: true, hit: true, wound: true });
  assert.equal(commandAttackPenaltyProtection({ ...shoot, active: 1, round: 2 }, source), undefined);
});

test('Ancient Fury modifies all five Dreadnought characteristics until its next Command phase', () => {
  const state = lethalFixture("Medusa's Wrath", ['ADEPTUS ASTARTES', 'DREADNOUGHT']);
  state.armies![1]![0].models[0].toughness = 4;
  const [source, enemy] = state.models!;
  state.phase = 0;
  const used = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Ancient Fury', units: ['1-0'] }).state;
  assert.equal(used.scores?.[1]?.cp, 0);
  assert.equal(movementCharacteristic(used, source), movementCharacteristic(state, source) + 1);
  assert.equal(unitLeadershipCharacteristic(used, [source]), unitLeadershipCharacteristic(state, [source])! + 1);
  assert.equal(used.rosterStratagemEffects?.['OC bonus:1-0'], '1');
  const shoot = (active: 1 | 2, attacker: string, target: string) => {
    const pending = applyAction({ ...used, phase: 2, active }, [], active, { type: 'proposeShot', attacker, target, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 6, 6], () => {
      let resolved = applyAction(pending, [], active === 1 ? 2 : 1, { type: 'approve' }).state;
      for (let count = 0; count < 3 && resolved.attackRollWindow?.rule === 'Armoured Wrath'; count++) {
        resolved = applyAction(resolved, [], active, { type: 'resolveAttackRoll', choice: 'keep' }).state;
      }
      return resolved.lastShot?.dicePools?.[0];
    });
  };
  assert.equal(shoot(1, source.id, enemy.id)?.hit.threshold, 2);
  assert.equal(shoot(2, enemy.id, source.id)?.wound?.threshold, 5);
  assert.equal(movementCharacteristic({ ...used, active: 1, round: 2 }, source), movementCharacteristic(state, source));
});

test('Might of the machine Spirit protects Move and Ballistic Skill without protecting Weapon Skill', () => {
  const rule = 'Might of the machine Spirit';
  const state = lethalFixture('Ironstorm Spearhead', ['ADEPTUS ASTARTES', 'VEHICLE']);
  state.phase = 0;
  const [source] = state.models!;
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  for (const keyword of ['DEDICATED TRANSPORT', 'FLY', 'WALKER']) {
    const excluded = structuredClone(state);
    excluded.models![0].keywords!.push(keyword);
    assert.throws(() => applyAction(excluded, [], 1, action), new RegExp(rule));
  }
  const used = applyAction(state, [], 1, action).state;
  assert.equal(used.scores?.[1]?.cp, 0);
  const moving = { ...used, phase: 1, postShotEffects: { '1-0': [
    { rule: 'Stasis Bomb' as const, owner: 2 as const, movePenalty: 2 as const, turn: cpTurn(used) },
  ] } };
  assert.equal(movementCharacteristic(moving, source), source.movement);
  assert.equal(movementCharacteristic({ ...moving, rosterStratagemEffects: undefined }, source), source.movement - 2);
  const fight = { ...used, phase: 4, active: 2 as const };
  assert.deepEqual(commandAttackPenaltyProtection(fight, source), { skill: true, hit: true, wound: true, movement: true });
  assert.deepEqual(commandAttackPenaltyProtection(fight, source, true), { skill: undefined, hit: true, wound: true, movement: true });
  assert.equal(commandAttackPenaltyProtection({ ...fight, phase: 0, active: 1, round: 2 }, source), undefined);
});

for (const step of ['pileIn', 'consolidate'] as const) test('Path of the Righteous extends ' + step + ' and permits the nearest unit alternative', () => {
  const state = lethalFixture('Champions of Faith', ['ADEPTA SORORITAS']);
  state.phase = 4;
  const phase = '1:1:4';
  const [source, target] = state.models!;
  source.position = { x: 20, y: 25 };
  target.position = { x: 22.5, y: 25 };
  const secondModel = { ...target, id: '2-0-0-1', position: { x: 20, y: 29.5 } };
  state.models!.push(secondModel);
  state.armies![2]![0].models[0].count = 2;
  const use = { type: 'useRosterStratagem' as const, rule: 'Path of the Righteous' as const, units: ['1-0'] };
  const moved = (righteous: boolean) => {
    const fixture = { ...state, righteousPurpose: righteous ? { 1: { turn: 2, units: ['1-0'] } } : undefined };
    const paid = applyAction(fixture, [], 1, use).state;
    assert.equal(fightMoveDistance(paid, source), 6);
    assert.equal(paid.scores?.[1]?.cp, 0);
    paid.fighting = { phase, eligible: ['1-0', '2-0'], used: step === 'consolidate' ? ['1-0', '2-0'] : [] };
    paid.fightMovement = { phase, pileIn: { passes: step === 'consolidate' ? [1, 2] : [], moved: [] },
      consolidate: { passes: [], moved: [] } };
    return applyAction(paid, [], 1, { type: 'reformUnit', id: source.id, fightMove: step, pileInTargets: ['2-0'],
      moves: [{ id: source.id, position: { x: 20, y: 28.5 } }] });
  };
  assert.throws(() => moved(false));
  assert.match(moved(true).label, /Path of the Righteous/);
});

for (const rule of fallBackStratagemNames) for (const card of [attackBoostStratagems[rule].fallBack!,
  ...(attackBoostStratagems[rule].variants ?? []).flatMap(variant => variant.fallBack ? [variant.fallBack] : [])])
  test(rule + ' opens at its Fall Back timing and grants only its printed options (' + card.detachment + ')', () => {
  const cost = card.cost ?? 1;
  for (const upgraded of card.chargeWith || card.bothWith ? [false, true] : [false]) {
    const bonusKeyword = card.chargeWith ?? card.bothWith;
    const state = lethalFixture(card.detachment, [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? []), ...(card.keywordGroups?.[0] ?? []),
      ...(upgraded && bonusKeyword !== 'Righteous' ? [bonusKeyword!] : [])]);
    state.phase = 1;
    state.scores![1]!.cp = cost;
    if (upgraded && bonusKeyword === 'Righteous') state.righteousPurpose = { 1: { turn: 2, units: ['1-0'] } };
    const [source, target] = state.models!;
    target.position = { x: 22.5, y: 20 };
    if (card.partner) {
      const keywords = [...card.partner.keywords];
      state.armies![1]!.push({ name: 'Psyker', models: [{ ...shooter, keywords }] });
      state.models!.push({ ...source, id: '1-1-0-0', keywords, position: { x: 16, y: 24 } });
    }
    const action = { type: 'useRosterStratagem' as const, rule, units: card.partner ? ['1-0', '1-1'] : ['1-0'] };
    assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
    const declared = applyAction(state, [], 1, { type: 'declareFallBack', id: source.id, mode: 'ordered' }).state;
    const finish = { type: 'finishFallBack' as const, unit: '1-0', moves: [{ id: source.id, position: { x: 16, y: 20 } }] };
    assert.equal(recentFallBackStratagemOptions(declared, 1).filter(option => option.rule === rule).length, card.onDeclaration ? 1 : 0);
    if (card.grant === 'action') assert.equal(recentAdvanceStratagemOptions(declared, 1).length, 0);
    const fallback = card.onDeclaration ? declared : applyAction(declared, [], 1, finish).state;
    const options = recentFallBackStratagemOptions(fallback, 1).filter(option => option.rule === rule);
    assert.equal(options.length, card.grant === 'choose' && !upgraded ? 2 : 1);
    assert.ok(options.every(option => option.rule === rule));
    const declined = applyAction(fallback, [], 1, { type: 'declineFallBackStratagem' }).state;
    const skipped = card.onDeclaration ? applyAction(declined, [], 1, finish).state : declined;
    assert.equal(recentFallBackStratagemOptions(skipped, 1).length, 0);
    assert.throws(() => applyAction(skipped, [], 1, action), new RegExp(rule));
    if (card.partner) {
      const distant = structuredClone(fallback);
      distant.models!.at(-1)!.position = { x: 16, y: 29 };
      assert.throws(() => applyAction(distant, [], 1, action), new RegExp(rule));
    }
    for (const { mode, units } of options) {
      const activated = applyAction(fallback, [], 1, { ...action, units, weaponMode: mode }).state;
      const paid = card.onDeclaration ? applyAction(activated, [], 1, finish).state : activated;
      assert.equal(paid.scores?.[1]?.cp, 0);
      assert.equal(recentFallBackStratagemOptions(paid, 1).length, 0);
      assert.equal(canShootAfterRetreat({ ...paid, phase: 2 }, source), mode !== 'fallBackCharge' && card.grant !== 'charge' && card.grant !== 'action');
      const chargeIssue = declareChargeIssue({ ...paid, phase: 3 }, 1, [paid.models![0]]);
      assert.equal(chargeIssue === undefined, card.grant === 'both' || card.grant === 'charge' || upgraded ||
        mode === 'fallBackCharge' || rule === 'At Spear’s Length');
      if (card.partner) assert.equal(paid.fallBacks?.['1-1'], undefined);
      assert.equal(canShootAfterRetreat({ ...paid, phase: 2, round: 2 }, source), false);
      if (card.grant === 'action') assert.equal(unitActionPermissions({ ...paid, phase: 2 }, source.id).retreated, true);
    }
  }
});

for (const rule of mobilityStratagemNames) test(rule + ' grants only the eligible actions after Advance or Fall Back', () => {
  const card = attackBoostStratagems[rule].mobility!;
  const keyword = card.enhancedKeyword ?? (typeof card.fixedAdvance === 'string' ? card.fixedAdvance : undefined);
  for (const upgraded of keyword ? [false, true] : [false]) {
    for (const phase of card.phases) {
      const state = lethalFixture(card.detachment,
        [...card.keywords, ...(card.keywordGroups?.[0] ?? []), ...(upgraded && keyword ? [keyword] : []),
          ...(card.detachment === 'Final Day' ? ['Vanguard Invader'] : [])]);
      const [source] = state.models!;
      state.phase = phase;
      if (card.openingPhase) state.phaseOpening = '1:1:' + phase;
      const action = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
      assert.throws(() => applyAction({ ...state, active: 2 }, [], 1, action), new RegExp(rule));
      if (card.requiresShadowOfChaos) {
        state.setup = { sideWinner: 1, defender: 1, ready: [1, 2] };
        state.layout = { id: 'zones', name: 'Zones', objectives: [], terrain: [], zones: {
          defender: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 44 }, { x: 0, y: 44 }],
          attacker: [{ x: 30, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 44 }, { x: 30, y: 44 }],
        } };
        assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
        source.position = { x: 5, y: 20 };
      }
      if (card.beforeMoving) {
        const moved = structuredClone(state);
        moved.models![0].movedOnTurn = cpTurn(state);
        assert.throws(() => applyAction(moved, [], 1, action), new RegExp(rule));
      }
      if (card.openingPhase) assert.throws(() => applyAction({ ...state, phaseOpening: undefined }, [], 1, action), new RegExp(rule));
      if (card.movementWindow) {
        assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
        const rolled = withRecordedMatchRandom([4], () => applyAction(state, [], 1, { type: 'rollAdvance', id: source.id })).state;
        if (card.movementWindow === 'selected-advance') {
          state.advanceStratagemWindow = rolled.advanceStratagemWindow;
          state.pendingAdvanceRoll = rolled.pendingAdvanceRoll;
          assert.equal(rolled.advances?.['1-0'], undefined);
          assert.throws(() => applyAction(rolled, [], 1, { type: 'moveUnit', id: source.id, position: { x: 23, y: 20 } }),
            /перед броском Advance/);
        } else {
          assert.equal(recentAdvanceStratagemOptions(rolled, 1).some(option => option.rule === rule), false);
          const advanced = rolled.pendingAdvanceRoll ? withRecordedMatchRandom([4], () =>
            applyAction(rolled, [], 1, { type: 'declineAdvanceStratagem' })).state : rolled;
          const advance = advanced.scintillatingTempoWindow
            ? applyAction(advanced, [], 1, { type: 'declineScintillatingTempo' }).state
            : advanced;
          const moved = applyAction(advance, [], 1, { type: 'moveUnit', id: source.id, position: { x: 23, y: 20 } }).state;
          state.lastMovement = moved.lastMovement;
          state.advances = moved.advances;
        }
        assert.equal(recentAdvanceStratagemOptions(state, 1)[0]?.rule, rule);
        const skipped = withRecordedMatchRandom([4], () => applyAction(state, [], 1, { type: 'declineAdvanceStratagem' })).state;
        assert.equal(recentAdvanceStratagemOptions(skipped, 1).length, 0);
        if (card.movementWindow === 'selected-advance') {
          assert.equal(skipped.advances?.['1-0']?.roll, 4);
          assert.equal(skipped.pendingAdvanceRoll, undefined);
        }
      }
      const chosen = withRecordedMatchRandom([5], () => applyAction(state, [], 1, action)).state;
      assert.equal(chosen.scores?.[1]?.cp, 0);
      const fixed = card.fixedAdvance === true || !!card.fixedAdvance && upgraded;
      if (card.movementWindow === 'selected-advance') {
        assert.equal(chosen.advances?.['1-0']?.roll, fixed ? 6 : 5);
        assert.equal(chosen.advances?.['1-0']?.fixed, fixed ? true : undefined);
        assert.equal(chosen.pendingAdvanceRoll, undefined);
      }
      if (fixed) {
        assert.deepEqual(fixedAdvance(chosen, source.id), { name: rule, distance: 6 });
        const advanced = card.movementWindow === 'selected-advance' ? chosen :
          applyAction(chosen, [], 1, { type: 'rollAdvance', id: source.id }).state;
        assert.equal(advanced.advances?.['1-0']?.roll, 6);
        assert.equal(advanced.advanceRerollWindow, undefined);
      }
      if (rule === 'Reaver’s Haste') {
        const target = state.models![1];
        assert.equal(attackBoostChargeBonus(chosen, source, ['2-0']), 0);
        const objective: Snapshot = { ...chosen, layout: { id: 'goal', name: 'Objective', terrain: [],
          objectives: [{ name: 'Objective', marker: target.position! }] } };
        assert.equal(attackBoostChargeBonus(objective, source, ['2-0']), 1);
        assert.equal(attackBoostChargeBonus(objective, source, []), 0);
      }
      const afterAdvance = { ...chosen, advances: { '1-0': { turn: cpTurn(state), roll: 4 } } };
      if (card.rangedAssault) {
        assert.equal(unitRangedAssault({ ...afterAdvance, phase: 2 }, source), true);
        assert.equal(unitRangedAssault({ ...afterAdvance, phase: 2, round: 2 }, source), false);
      }
      const afterRetreat: Snapshot = { ...chosen, advances: undefined,
        fallBacks: { '1-0': { turn: cpTurn(state), moved: true, mode: 'ordered' } } };
      const appliesIn = (candidate: number) => candidate === phase || card.ends === 'turn' && candidate > phase;
      const enhanced = upgraded && !!card.enhancedKeyword;
      if (phase <= 2) {
        assert.equal(canShootAfterRetreat({ ...afterAdvance, phase: 2 }, source), appliesIn(2) && (enhanced || card.advance === 'both' || card.advance === 'shoot'));
        assert.equal(canShootAfterRetreat({ ...afterRetreat, phase: 2 }, source), appliesIn(2) && (enhanced && !!card.enhancedRetreat || card.retreat === 'both' || card.retreat === 'shoot'));
      }
      assert.equal(canChargeAfterAdvance({ ...afterAdvance, phase: 3 }, 1, [source]), appliesIn(3) && (enhanced || card.advance === 'both' || card.advance === 'charge'));
      assert.equal(declareChargeIssue({ ...afterRetreat, phase: 3 }, 1, [source]) === undefined,
        appliesIn(3) && (enhanced && !!card.enhancedRetreat || card.retreat === 'both' || card.retreat === 'charge'));
      assert.equal(canChargeAfterAdvance({ ...afterAdvance, phase: 3, round: 2 }, 1, [source]), false);
    }
  }
});

test('Euphoric Inspiration gives the nearby Emperor’s Children unit a free Charge re-roll', () => {
  const rule = 'Euphoric Inspiration';
  const keywords = ['EMPEROR’S CHILDREN'];
  const state = lethalFixture('Court of the Phoenician', [...keywords, 'DAEMON']);
  state.phase = 3;
  const [daemon] = state.models!;
  const rider = { ...daemon, id: '1-1-0-0', keywords, position: { x: 20, y: 24 } };
  state.armies![1]!.push({ name: 'Rider', models: [{ ...shooter, keywords }] });
  state.models!.push(rider);
  const activated = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(activated.scores?.[1]?.cp, 0);
  assert.equal(freeChargeRerollRule(activated, 1, rider.id), rule);
  assert.equal(freeChargeRerollRule(activated, 1, daemon.id), rule);
  const distant = structuredClone(activated);
  distant.models!.find(model => model.id === daemon.id)!.position = { x: 8, y: 20 };
  assert.equal(freeChargeRerollRule(distant, 1, rider.id), undefined);
  const attempted = withRecordedMatchRandom([1, 1], () => applyAction(activated, [], 1, {
    type: 'rollCharge', id: rider.id, targets: ['2-0'],
  })).state;
  const rerolled = withRecordedMatchRandom([6, 6], () => applyAction(attempted, [], 1, { type: 'rerollCharge', id: rider.id }));
  assert.equal(rerolled.state.scores?.[1]?.cp, 0);
  assert.equal(rerolled.state.charges?.['1-1']?.rerolled, true);
  assert.equal(rerolled.state.charges?.['1-1']?.failed, undefined);
  assert.match(rerolled.label, /Euphoric Inspiration/);
});

test('Sycophantic Surge requires at least one target engaged with friendly Emperor’s Children after Advance or Fall Back', () => {
  const rule = 'Sycophantic Surge';
  const state = lethalFixture('Carnival of Excess', ['LEGIONS OF EXCESS']);
  const [source, target] = state.models!;
  state.phase = 3;
  const alliedKeywords = ['EMPEROR’S CHILDREN'];
  state.armies![1]!.push({ name: 'Support', models: [{ ...shooter, keywords: alliedKeywords }] });
  const support = { ...source, id: '1-1-0-0', keywords: alliedKeywords, position: { x: 29, y: 20 } };
  state.models!.push(support);
  state.models!.push({ ...target, id: '2-1-0-0', position: { x: 22, y: 28 } });
  const activated = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const advance = { ...activated, advances: { '1-0': { turn: cpTurn(state), roll: 4 } } };
  const retreat: Snapshot = { ...activated, fallBacks: { '1-0': { turn: cpTurn(state), moved: true, mode: 'ordered' } } };
  const roll = (snapshot: Snapshot, targets: string[]) => withRecordedMatchRandom([6, 6], () =>
    applyAction(snapshot, [], 1, { type: 'rollCharge', id: source.id, targets })).state;
  for (const moved of [advance, retreat]) {
    assert.throws(() => roll(moved, ['2-1']), new RegExp(rule));
    assert.deepEqual(roll(moved, ['2-0', '2-1']).charges?.['1-0']?.targets, ['2-0', '2-1']);
  }
  assert.deepEqual(roll(activated, ['2-1']).charges?.['1-0']?.targets, ['2-1']);
});

test('From All Sides counts only other same-phase completed Heretic Astartes charges, capped at three', () => {
  const rule = 'From All Sides';
  const state = lethalFixture('Deceptors', ['HERETIC ASTARTES']);
  state.phase = 3;
  const [source] = state.models!;
  const action = { type: 'useRosterStratagem' as const, rule: 'From All Sides' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
  const activated = applyAction({ ...state, phaseOpening: '1:1:3' }, [], 1, action).state;
  assert.equal(attackBoostChargeBonus(activated, source), 0);
  const charge = { phase: '1:1:3', target: '2-0', dice: [3, 3] as [number, number], successful: true as const, moved: true };
  const charges = activated.charges = { '1-0': charge } as NonNullable<Snapshot['charges']>;
  for (const [index, keyword] of ['HERETIC ASTARTES', 'DAEMON', 'HERETIC ASTARTES', 'HERETIC ASTARTES', 'HERETIC ASTARTES'].entries()) {
    const unit = '1-' + (index + 1);
    activated.models!.push({ ...source, id: unit + '-0-0', keywords: [keyword] });
    charges[unit] = charge;
    assert.equal(attackBoostChargeBonus(activated, source), [1, 1, 2, 3, 3][index]);
  }
  charges['1-1'] = { ...charge, moved: false };
  charges['1-3'] = { ...charge, phase: '1:2:3' };
  assert.equal(attackBoostChargeBonus(activated, source), 2);
});

for (const rule of ['Gravimetric Grenade', 'Tanglefoot Grenades', 'Impeding Fire', 'Siegecraft', 'Chronosorcerous Bleed', 'Blazing Earth', 'Stinking Mire'] as const) {
  test(rule + ' offers a charge penalty only in the opponent’s opening window', () => {
    const card = attackBoostStratagems[rule] as NonNullable<ReturnType<typeof attackBoostProfile>>;
    const modifier = card.chargePenalty!;
    const state = lethalFixture(card.detachment, [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? []), ...(card.keywordGroups?.[0] ?? [])]);
    state.phase = 3;
    state.active = 2;
    const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'], enemyTarget: card.chooseEnemy ? '2-0' : undefined };
    assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    state.phaseOpening = '1:2:3';
    if (card.requiresWeaponKeywords) {
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state.armies![1]![0].models[0].weapons![0].keywords = ['Melta 2'];
    }
    assert.throws(() => applyAction({ ...state, active: 1, phaseOpening: '1:1:3' }, [], 1, use), new RegExp(rule));
    if (rule === 'Impeding Fire') {
      const titanic = structuredClone(state);
      titanic.models![1].keywords = ['TITANIC'];
      assert.throws(() => applyAction(titanic, [], 1, use), new RegExp(rule));
    }
    if (rule === 'Chronosorcerous Bleed' || rule === 'Stinking Mire') {
      const engaged = structuredClone(state);
      engaged.models![1].position = { x: 21, y: 20 };
      assert.throws(() => applyAction(engaged, [], 1, use), new RegExp(rule));
    }
    const paid = applyAction(state, [], 1, use).state;
    assert.equal(paid.scores?.[1]?.cp, 0);
    const [source, target] = state.models!;
    assert.equal(attackBoostChargePenalty(paid, '2-0', ['1-0'], 2), modifier.nonCumulative ? 2 : 3);
    assert.equal(attackBoostChargePenalty(paid, '2-0', ['1-0']), modifier.amount);
    assert.equal(attackBoostChargePenalty({ ...paid, round: 2 }, '2-0', ['1-0']), 0);
    if (modifier.target === 'protected') assert.equal(attackBoostChargePenalty(paid, '2-0', ['1-8']), 0);
    else assert.equal(attackBoostChargePenalty(paid, '2-8', [source.id]), 0);
    const charged = withRecordedMatchRandom([6, 6], () => applyAction(paid, [], 2, { type: 'rollCharge', id: target.id, targets: ['1-0'] })).state;
    assert.equal(charged.charges?.['2-0']?.penalty, modifier.amount);
  });
}

test('Shock and Horror tests all engaged enemies after the Death Guard unit completes its charge', () => {
  const rule = 'Shock and Horror';
  const state = lethalFixture('Shamblerot Vectorium', ['DEATH GUARD']);
  state.phase = 3;
  state.models![1].position = { x: 21, y: 20 };
  state.models!.push({ ...state.models![1], id: '2-1-0-0', position: { x: 20, y: 21 } },
    { ...state.models![1], id: '2-2-0-0', position: { x: 25, y: 20 } });
  state.armies![2]!.push({ name: 'Nearby', models: [enemy] }, { name: 'Far', models: [enemy] });
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use));
  state.crushingImpactWindow = '1-0';
  state.charges = { '1-0': { phase: '1:1:3', successful: true, moved: true, dice: [4, 4], target: '2-0' } };
  const paid = withRecordedMatchRandom([3, 4, 4, 4], () => applyAction(state, [], 1, use)).state;
  assert.deepEqual(paid.battleShockResults?.map(result => [result.unit, result.passed]), [['2-0', false], ['2-1', true]]);
});

test('Nauseating Paroxysms takes one engaged enemy Battle-shock roll at minus one', () => {
  const rule = 'Nauseating Paroxysms';
  const state = lethalFixture('Flyblown Host', ['DEATH GUARD', 'PLAGUE MARINES']);
  state.phase = 4;
  state.active = 2;
  state.phaseOpening = movementPhaseKey(state);
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], enemyTarget: '2-0' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use));
  state.models![1].position = { x: 21, y: 20 };
  const paid = withRecordedMatchRandom([3, 4], () => applyAction(state, [], 1, use)).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.battleShockResults?.[0]?.unit, '2-0');
  assert.equal(paid.battleShockResults?.[0]?.passed, false);
});

test('The Arro’kon Protocol counts living models in each declared target unit', () => {
  const rule = 'The Arro’kon Protocol';
  const state = lethalFixture('Retaliation Cadre', ['T’AU EMPIRE', 'BATTLESUIT']);
  const [source, target] = state.models!;
  const activated = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  for (const [size, extra] of [[5, 0], [6, 1], [10, 1], [11, 2]]) {
    const members = Array.from({ length: size }, (_, index) => ({ ...target, id: '2-0-0-' + index }));
    members.push({ ...target, id: '2-0-0-99', wounds: 0 });
    assert.equal(attackBoostWeaponGrant(activated, source, false, members)?.sustainedHits ?? 0, extra);
  }
  assert.equal(attackBoostWeaponGrant({ ...activated, phase: 4 }, source, true, [target]), undefined);
});

test('Motive Imperative grants M +3 and Advance and Charge +1 until the next own Command', () => {
  const rule = 'Motive Imperative';
  const state = lethalFixture('Cohort Cybernetica', ['ADEPTUS MECHANICUS', 'VEHICLE']);
  const [source] = state.models!;
  const action = { type: 'useRosterStratagem' as const, rule: 'Motive Imperative' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
  assert.throws(() => applyAction({ ...state, phase: 0, active: 2 }, [], 1, action), new RegExp(rule));
  const activated = applyAction({ ...state, phase: 0 }, [], 1, action).state;
  assert.equal(activated.scores?.[1]?.cp, 0);
  assert.equal(movementCharacteristic({ ...activated, phase: 1 }, source), source.movement + 3);
  assert.equal(datasheetMovementRollBonus({ ...activated, phase: 3 }, source.id), 1);
  assert.equal(datasheetMovementRollBonus({ ...activated, phase: 3, active: 2 }, source.id), 1);
  assert.equal(movementCharacteristic({ ...activated, round: 2, phase: 0 }, source), source.movement);
  assert.equal(datasheetMovementRollBonus({ ...activated, round: 2, phase: 0 }, source.id), 0);
});

test('Rabid Infusion grants Fights First at the opening only to a unit with two live Characters', () => {
  const rule = 'Rabid Infusion';
  const state = lethalFixture('Champions of Contagion', ['DEATH GUARD', 'CHARACTER']);
  const [source, target] = state.models!;
  target.position = { x: 21, y: 20 };
  state.phase = 4;
  state.phaseOpening = '1:1:4';
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'] } as const satisfies
    import('@techlab/protocol').Command['action'];
  assert.throws(() => applyAction(state, [], 1, action), /Rabid Infusion/);
  state.armies![1]![0].models.push({ ...shooter, keywords: ['DEATH GUARD', 'CHARACTER'] });
  state.models!.push({ ...source, id: '1-0-1-0', position: { x: 20, y: 21 } });
  assert.throws(() => applyAction({ ...state, phaseOpening: undefined }, [], 1, action), /Rabid Infusion/);
  const activated = applyAction(state, [], 1, action).state;
  assert.equal(activated.scores?.[1]?.cp, 0);
  assert.equal(fightOrder(activated).selectable.find(unit => unit.id === '1-0')?.first, true);
});

for (const { rule, detachment, faction, beforeMove } of [
  { rule: 'Ceaseless Onslaught', detachment: 'Rapid Evisceration', faction: 'EMPEROR’S CHILDREN', beforeMove: false },
  { rule: 'Full-Throttle Assault', detachment: 'Goretrack Onslaught', faction: 'WORLD EATERS', beforeMove: true },
  { rule: 'Aggressive Impulse', detachment: 'Haloscreed Battle Clade', faction: 'ADEPTUS MECHANICUS', beforeMove: true },
  { rule: 'Pounce on the Prey', detachment: 'Skysplinter Assault', faction: 'DRUKHARI', beforeMove: false },
] as const) test(rule + ' allows a Charge after disembarking from a transport that made a Normal move', () => {
  const state = lethalFixture(detachment, [faction, 'INFANTRY'], 'Passengers');
  const passenger = { ...state.models![0], position: null };
  state.models![0] = passenger;
  const carrierId = '1-1-0-0';
  const carrierName = rule === 'Aggressive Impulse' ? 'Skorpius Dunerider' : 'Chaos Rhino';
  const carrierKeywords = [faction, rule === 'Aggressive Impulse' ? 'SKORPIUS DUNERIDER' : 'RHINO', 'TRANSPORT'];
  state.armies![1]!.push({ name: carrierName, models: [{ ...shooter, name: carrierName,
    keywords: carrierKeywords, transport: { capacity: 6, accepts: [faction] } }] });
  state.models!.push({ ...passenger, id: carrierId, unit: carrierName, keywords: carrierKeywords, position: { x: 20, y: 20 } });
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2],
    formations: { 1: { pointLimit: 2000, reserves: [], passengers: [{ unit: 0, transport: carrierId }] },
      2: { pointLimit: 2000, reserves: [], passengers: [] } } };
  state.phase = 1;
  const move = { type: 'moveUnit' as const, id: carrierId, position: { x: 23, y: 20 } };
  const use = { type: 'useRosterStratagem' as const, rule, units: [beforeMove ? '1-1' : '1-0'] };
  const disembark = { type: 'arriveUnit' as const, id: passenger.id,
    placements: [{ id: passenger.id, position: { x: 23, y: 22 } }] };
  const ordinaryMove = applyAction(state, [], 1, move).state;
  if (rule === 'Pounce on the Prey') assert.throws(() => applyAction(ordinaryMove, [], 1, use), new RegExp(rule));
  const ordinaryArrival = applyAction(ordinaryMove, [], 1, disembark).state;
  const ordinaryCharge = { ...ordinaryArrival, phase: 3 };
  assert.match(declareChargeIssue(ordinaryCharge, 1, [ordinaryCharge.models![0]]) ?? '', /высадки/);
  const supportedMove = beforeMove ? applyAction(applyAction(state, [], 1, use).state, [], 1, move).state : ordinaryMove;
  if (beforeMove) assert.throws(() => applyAction(ordinaryMove, [], 1, use), new RegExp(rule));
  const arrival = applyAction(supportedMove, [], 1, disembark).state;
  assert.equal(arrival.arrivals?.['1-0']?.afterTransportNormal, true);
  const chargePhase = { ...arrival, phase: 3 };
  if (!beforeMove) {
    const earlyArrival = applyAction(state, [], 1, { ...disembark,
      placements: [{ id: passenger.id, position: { x: 20, y: 22 } }] }).state;
    assert.throws(() => applyAction({ ...earlyArrival, phase: 3 }, [], 1, use), new RegExp(rule));
  }
  const eligible = beforeMove ? chargePhase : rule === 'Pounce on the Prey'
    ? { ...applyAction(arrival, [], 1, use).state, phase: 3 } : applyAction(chargePhase, [], 1, use).state;
  assert.equal(declareChargeIssue(eligible, 1, [eligible.models![0]]), undefined);
  const rolled = withRecordedMatchRandom([5, 5], () => applyAction(eligible, [], 1,
    { type: 'rollCharge', id: passenger.id, targets: ['2-0'] })).state;
  const moved = applyAction(rolled, [], 1, { type: 'reformUnit', id: passenger.id,
    moves: [{ id: passenger.id, position: { x: 28.25, y: 20 } }] }).state;
  assert.equal(moved.models?.[0].position?.x, 28.25);
});

for (const rule of ['Blades of Asuryan', 'Point-blank Destruction', 'Point-Blank Purgation'] as const) {
  test(rule + ' affects only its matching ranged profiles and allows Pistol shooting while engaged', () => {
    const card = attackBoostStratagems[rule];
    const state = lethalFixture(card.detachment, [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? [])]);
    const [source, target] = state.models!;
    const rifle = shooter.weapons![0];
    state.armies![1]![0].models[0].weapons = [
      { ...rifle, name: 'Storm Bolter' }, { ...rifle, name: 'Blast weapon', keywords: ['Blast 1'] },
      { ...rifle, name: 'Melee weapon', range: null },
    ];
    const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
    if (card.engagedSource) assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    target.position = { x: 21, y: 20 };
    const shot = { type: 'proposeShot' as const, attacker: source.id, target: target.id, weapon: 0 };
    assert.throws(() => applyAction(state, [], 1, shot), /Pistol/);
    const armed = applyAction(state, [], 1, use).state;
    const weapons = boardModelProfile(armed, source)?.weapons;
    assert.ok(weapons?.[0].keywords.includes('Pistol'));
    assert.equal(weapons?.[0].keywords.includes('Twin-linked'), rule === 'Point-Blank Purgation');
    assert.equal(weapons?.[1].keywords.includes('Pistol'), rule === 'Blades of Asuryan');
    assert.ok(!weapons?.[2].keywords.includes('Pistol'));
    assert.equal(applyAction(armed, [], 1, shot).state.pending?.type, 'shot');
    assert.ok(!boardModelProfile({ ...armed, round: 2 }, source)?.weapons?.[0].keywords.includes('Pistol'));
  });
}

test('Aggressor Imperative fixes Advance at six for an eligible Skitarii Battleline pair', () => {
  const rule = 'Aggressor Imperative';
  const state = lethalFixture('Rad-Zone Corps', ['SKITARII', 'BATTLELINE']);
  state.phase = 1;
  const support = { ...state.models![0], id: '1-1-0-0', keywords: ['SKITARII'], position: { x: 24, y: 20 } };
  state.armies![1]!.push({ name: 'Support', models: [{ ...shooter, keywords: ['SKITARII'] }] });
  state.models!.push(support);
  const use = { type: 'useRosterStratagem', rule, units: ['1-0', '1-1'] } satisfies Parameters<typeof applyAction>[3];
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(fixedAdvance(paid, '1-0')?.distance, 6);
  assert.equal(fixedAdvance(paid, '1-1')?.distance, 6);
  assert.notEqual(fixedAdvance({ ...paid, phase: 2 }, '1-0')?.name, rule);
  support.movedOnTurn = cpTurn(state);
  assert.throws(() => applyAction(state, [], 1, use));
});

test('Repolarised Augurs decreases Detection by three until the end of the turn', () => {
  const rule = 'Repolarised Augurs';
  const state = lethalFixture('Cohort Acquisitus', ['RECON AUGURY']);
  state.phase = 1;
  state.active = 2;
  state.phaseOpening = movementPhaseKey(state);
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(increasedDetectionRange({ ...paid, phase: 2 }, 2, state.models![0]), -3);
  assert.equal(increasedDetectionRange({ ...paid, active: 1 }, 2, state.models![0]), 0);
  state.models![1].position = { x: 21, y: 20 };
  assert.throws(() => applyAction(state, [], 1, use));
});

test('Transcendent Cogitation adds both Imperatives to a vehicle until its next Command phase', () => {
  const rule = 'Transcendent Cogitation';
  const state = lethalFixture('Cohort Cybernetica', ['ADEPTUS MECHANICUS', 'VEHICLE']);
  state.phase = 0;
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(imperativeActive(paid, paid.models![0], 'conqueror'), true);
  assert.equal(imperativeActive({ ...paid, active: 2 }, paid.models![0], 'protector'), true);
  assert.equal(imperativeActive({ ...paid, round: 2 }, paid.models![0], 'protector'), false);
});

test('Machine Superiority protects against characteristic penalties and permits shooting after Fall Back', () => {
  const rule = 'Machine Superiority';
  const state = lethalFixture('Cohort Cybernetica', ['ADEPTUS MECHANICUS', 'VEHICLE']);
  state.phase = 0;
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const source = state.models![0];
  assert.equal(commandAttackPenaltyProtection({ ...paid, phase: 1 }, source)?.movement, true);
  const fellBack = { ...paid, phase: 2, fallBacks: { '1-0': { turn: cpTurn(paid), mode: 'ordered', moved: true } } } satisfies Snapshot;
  assert.equal(canShootAfterRetreat(fellBack, source), true);
  assert.equal(commandAttackPenaltyProtection({ ...paid, phase: 1, active: 2 }, source)?.movement, undefined);
});

test('Priority Reclamation increases consolidation to six and requires an Acquisition marker on arrival', () => {
  const rule = 'Priority Reclamation';
  const state = lethalFixture('Explorator Maniple', ['ADEPTUS MECHANICUS']);
  state.phase = 4;
  const phase = movementPhaseKey(state);
  state.fightMovement = { phase, pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  state.fighting = { phase, used: ['1-0'], eligible: ['1-0'] };
  state.layout = { id: 'acquire', name: 'Acquire', terrain: [], objectives: [{ name: 'Gate', marker: { x: 28, y: 20 } }] };
  state.acquisitionObjectives = { 1: { index: 0, turn: 2 } };
  const source = state.models![0];
  state.models![1].position = { x: 52, y: 36 };
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(fightMoveDistance(paid, source), 6);
  assert.deepEqual(consolidationObjectives(paid, [source]).map(entry => entry.index), [0]);
  assert.equal(pileInAssessment(paid, [source], [{ ...source, position: { x: 26, y: 20 } }], undefined, true, 0).error, undefined);
  assert.match(pileInAssessment(paid, [source], [{ ...source, position: { x: 20, y: 25 } }], undefined, true, 0).error ?? '', /Priority Reclamation/);
});

for (const [rule, detachment, keywords] of [
  ['Infoslave Skull', 'Explorator Maniple', ['TECH-PRIEST']],
  ['Auto-divinatory Targeting', 'Cohort Cybernetica', ['ADEPTUS MECHANICUS', 'VEHICLE']],
  ['Extinction Order', 'Rad-Zone Corps', ['TECH-PRIEST']],
] as const) test(rule + ' selects an objective in Command and applies its distinct effect', () => {
  const state = lethalFixture(detachment, [...keywords]);
  state.phase = 0;
  state.layout = { id: 'admech', name: 'AdMech', terrain: [], objectives: [
    { name: 'Home', marker: { x: 20, y: 20 } }, { name: 'Gate', marker: { x: 31, y: 20 } },
  ] };
  const [source, target] = state.models!;
  state.acquisitionObjectives = { 1: { index: 0, turn: 2 } };
  const paid = withRecordedMatchRandom([4, 1, 1], () => applyAction(state, [], 1,
    { type: 'useObjectiveStratagem', rule, unit: '1-0', objective: 1 })).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  if (rule === 'Infoslave Skull') {
    assert.deepEqual(activeAcquisitionObjectives(paid, 1).map(objective => objective.name), ['Home', 'Gate']);
    assert.equal(activeAcquisitionObjectives({ ...paid, round: 2 }, 1).length, 0);
  } else if (rule === 'Extinction Order') {
    assert.equal(paid.models![1].wounds, target.wounds - 1);
    assert.equal(paid.battleShockResults?.[0]?.unit, '2-0');
  } else {
    const weapon = boardModelProfile({ ...paid, phase: 2 }, source)!.weapons![0];
    assert.equal(weapon.hit, 3);
    assert.ok(hasKeyword(weapon.keywords, 'Ignores Cover'));
    assert.equal(rosterStratagemAttackTargetIssue({ ...paid, phase: 2 }, source, [target]), undefined);
    assert.match(rosterStratagemAttackTargetIssue({ ...paid, phase: 2 }, source,
      [{ ...target, position: { x: 23, y: 20 } }]) ?? '', /Auto-divinatory Targeting/);
  }
});

test('Litany of the Electromancer adds one for nearby Electro-Priests and deals D3 mortal wounds', () => {
  const rule = 'Litany of the Electromancer';
  const state = lethalFixture('Data-psalm Conclave', ['CULT MECHANICUS', 'ELECTRO-PRIESTS']);
  const target = state.models![1];
  target.position = { x: 25, y: 20 };
  const paid = withRecordedMatchRandom([4, 3], () => applyAction(state, [], 1,
    { type: 'useRosterStratagem', rule, units: ['1-0'] })).state;
  assert.equal(paid.models![1].wounds, target.wounds - 2);
});

test('Reactive Safeguard embarks the charged unit and cancels the charge without a roll', () => {
  const rule = 'Reactive Safeguard';
  const state = lethalFixture('Explorator Maniple', ['ADEPTUS MECHANICUS', 'INFANTRY']);
  state.phase = 3;
  state.active = 2;
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } };
  state.layout = { id: 'safeguard', name: 'Safeguard', terrain: [], objectives: [{ name: 'Gate', marker: { x: 20, y: 20 } }] };
  state.acquisitionObjectives = { 1: { index: 0, turn: 2 } };
  state.armies![1]!.push({ name: 'Dunerider', models: [{ ...shooter, keywords: ['ADEPTUS MECHANICUS', 'TRANSPORT'],
    transport: { capacity: 6, accepts: ['ADEPTUS MECHANICUS'] } }] });
  const [defender, charger] = state.models!;
  state.models!.push({ ...defender, id: '1-1-0-0', unit: 'Dunerider', keywords: ['ADEPTUS MECHANICUS', 'TRANSPORT'],
    position: { x: 20, y: 23 } });
  const proposed = applyAction(state, [], 2, { type: 'rollCharge', id: charger.id, targets: ['1-0'] }).state;
  assert.ok(proposed.pendingChargeDeclaration);
  const paid = applyAction(proposed, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0', '1-1'] }).state;
  assert.equal(paid.models![0].position, null);
  assert.equal(paid.pendingChargeDeclaration, undefined);
  assert.equal(paid.charges?.['2-0'], undefined);
  assert.equal(snapshot.parse(paid).chargeCancelled?.['2-0'], movementPhaseKey(paid));
});

test('Mobile Vector attaches a legal nearby standalone Leader and increases Starting Strength', () => {
  const rule = 'Mobile Vector';
  const state = lethalFixture('Champions of Contagion', ['DEATH GUARD', 'CHARACTER'], 'Lord of Virulence');
  state.phase = 1;
  const source = state.models![0];
  state.armies![1]!.push({ name: 'Deathshroud Terminators', models: [{ ...shooter, keywords: ['DEATH GUARD', 'TERMINATOR'] }] });
  const bodyguard = { ...source, id: '1-1-0-0', unit: 'Deathshroud Terminators', keywords: ['DEATH GUARD', 'TERMINATOR'],
    position: { x: 22, y: 20, z: 4 } };
  state.models!.push(bodyguard);
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], attachmentTarget: '1-1' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction({ ...state, arrivals: { '1-9': { round: 1, active: 1, method: 'reserve' } } }, [], 1, use));
  bodyguard.battleShocked = true;
  assert.throws(() => applyAction(state, [], 1, use));
  bodyguard.battleShocked = false;
  source.wounds = 1;
  const attached = applyAction(state, [], 1, use).state;
  const leader = attached.models?.find(model => model.id === '1-1-1-0');
  assert.deepEqual(leader?.position, source.position);
  assert.equal(leader?.wounds, 1);
  assert.equal(boardModelProfile(attached, leader!)?.sourceUnit, 'Lord of Virulence');
  assert.equal(attached.models?.filter(model => model.id.startsWith('1-1-')).length, 2);
  assert.equal(attached.models?.some(model => model.id === source.id), false);
});

test('Smeared With Filth makes a unit that fought the destroyed Poxwalkers Afflicted for the battle', () => {
  const rule = 'Smeared With Filth';
  const state = lethalFixture('Shamblerot Vectorium', ['POXWALKERS']);
  state.phase = 4;
  state.active = 2;
  state.armyFactions = { 1: 'Death Guard' };
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: { 1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague' }, 2: { reserves: [], passengers: [] } } };
  const [poxwalker, killer] = state.models!;
  state.armies![2]!.push({ name: 'Prior attacker', models: [enemy] });
  const prior = { ...killer, id: '2-1-0-0', position: { x: 35, y: 20 } };
  state.models!.push(prior);
  const destroyed = applyAction(state, [], 1, { type: 'setWounds', id: poxwalker.id, wounds: 0 }).state;
  destroyed.manualStratagemCasualties!.models[0].destroyedByUnit = '2-0';
  const use = { type: 'useBloodyVengeance', rule, unit: '1-0', target: '2-1' } as const;
  assert.throws(() => applyAction(destroyed, [], 1, use));
  destroyed.rosterStratagemEffects = { 'Poxwalkers fought by:1-0:2-1': movementPhaseKey(destroyed) };
  const paid = applyAction(destroyed, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(activePlague({ ...paid, round: 4, phase: 2 }, prior), 'Rattlejoint Ague');
  assert.equal(activePlague(paid, killer), undefined);
});

test('Blighted Land afflicts nearby enemy units only around its selected terrain until the next turn', () => {
  const rule = 'Blighted Land';
  const state = lethalFixture('Mortarion’s Hammer', ['DEATH GUARD', 'VEHICLE']);
  state.phase = 1;
  state.scores![1]!.cp = 2;
  state.armyFactions = { 1: 'Death Guard' };
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: { 1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague' }, 2: { reserves: [], passengers: [] } } };
  state.layout = { id: 'blighted-land', name: 'Blighted Land', objectives: [], terrain: [{
    name: 'Rubble', category: 'light', height: 1, platforms: [], polygon: [{ x: 31, y: 22 }, { x: 34, y: 22 }, { x: 34, y: 26 }, { x: 31, y: 26 }],
  }] };
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], terrainTarget: 0 } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use));
  state.pending = { type: 'transition', approvals: [], reaction: null };
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(activePlague(paid, paid.models![1]), 'Rattlejoint Ague');
  assert.equal(activePlague({ ...paid, active: 2 }, paid.models![1]), 'Rattlejoint Ague');
  assert.equal(activePlague({ ...paid, round: 2 }, paid.models![1]), undefined);
});

test('All Is Rot ignores the participating unit’s engagement and pays mortal wounds after the attacks', () => {
  const rule = 'All Is Rot';
  const state = lethalFixture('Tallyband Summoners', ['PLAGUE LEGIONS']);
  const [source, target] = state.models!;
  target.position = { x: 21, y: 20 };
  const attack = { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 } as const;
  assert.throws(() => applyAction(state, [], 1, attack));
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const pending = applyAction(paid, [], 1, attack).state;
  const resolved = withRecordedMatchRandom([6, 6, 1, 5], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.models?.[1].wounds, target.wounds - 1);
  assert.equal(resolved.models?.[0].wounds, source.wounds - 1);
});

test('Fates in Flux exchanges tokens and prevents a second reroll of the same Advance', () => {
  const state = lethalFixture('Scintillating Legion', ['LEGIONES DAEMONICA', 'TZEENTCH']);
  state.phase = 1;
  const [source, target] = state.models!;
  const advance = withRecordedMatchRandom([1], () => applyAction(state, [], 1, { type: 'rollAdvance', id: source.id })).state;
  const flux = { type: 'rerollAdvance', id: source.id, flux: true } as const;
  const revised = withRecordedMatchRandom([5], () => applyAction(advance, [], 1, flux)).state;
  assert.equal(revised.advances?.['1-0']?.roll, 5);
  assert.equal(revised.scores?.[1]?.cp, 1);
  assert.deepEqual(revised.fluxTokens, { 1: 2, 2: 1 });
  assert.throws(() => applyAction(revised, [], 1, flux));
  const other = { ...revised, active: 2 as const };
  const counterAdvance = withRecordedMatchRandom([3], () => applyAction(other, [], 2, { type: 'rollAdvance', id: target.id })).state;
  const restored = withRecordedMatchRandom([4], () => applyAction(counterAdvance, [], 2, { ...flux, id: target.id })).state;
  assert.deepEqual(restored.fluxTokens, { 1: 3, 2: 0 });
});

test('Fates in Flux can reroll multiple distinct Hit dice in the same pool', () => {
  const state = lethalFixture('Scintillating Legion', ['LEGIONES DAEMONICA', 'TZEENTCH']);
  const [source, target] = state.models!;
  state.armies![1]![0].models[0].weapons![0].attacks = 2;
  const shot = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const hit = withRecordedMatchRandom([1, 2], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(hit.attackRollWindow?.stage, 'hit');
  const decision = (index: number) => ({ type: 'resolveAttackRoll', choice: { commandReroll: 'Fates in Flux', rerollIndex: index } } as const);
  const first = withRecordedMatchRandom([6], () => applyAction(hit, [], 1, decision(0))).state;
  assert.deepEqual(first.attackRollWindow?.rerollDice?.map(die => die.index), [1]);
  assert.throws(() => applyAction(first, [], 1, decision(0)));
  let resolved = withRecordedMatchRandom([5, 6, 6], () => applyAction(first, [], 1, decision(1))).state;
  while (resolved.attackRollWindow) {
    const roller = resolved.attackRollWindow.owner;
    resolved = applyAction(resolved, [], roller, { type: 'resolveAttackRoll', choice: 'pass' }).state;
  }
  assert.deepEqual(resolved.lastShot?.dicePools?.[0]?.hitRerolls?.map(die => die.source), ['Fates in Flux', 'Fates in Flux']);
  assert.deepEqual(resolved.fluxTokens, { 1: 1, 2: 2 });
});

test('Ficklefire ignores its own engagement and rolls backlash only for destroyed enemy models', () => {
  const state = lethalFixture('Scintillating Legion', ['LEGIONES DAEMONICA', 'TZEENTCH']);
  const [source, target] = state.models!;
  target.position = { x: 21, y: 20 };
  const attack = { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 } as const;
  const use = { type: 'useRosterStratagem', rule: 'Ficklefire', units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  for (const kills of [false, true]) {
    const fixture = structuredClone(state);
    if (kills) fixture.models![1].wounds = 1;
    const paid = applyAction(fixture, [], 1, use).state;
    const pending = applyAction(paid, [], 1, attack).state;
    const resolved = withRecordedMatchRandom([6, 6, 1, 5], () => applyAction(pending, [], 2, { type: 'approve' })).state;
    assert.equal(resolved.models?.[0].wounds, source.wounds - Number(kills));
    assert.equal(resolved.models?.[1].wounds, fixture.models![1].wounds - 1);
  }
});

for (const [rule, detachment, keywords] of [
  ['Signal Pox', 'Death Lord’s Chosen', ['DEATH GUARD', 'LORD OF VIRULENCE']],
  ['Eyestinger Storm', 'Mortarion’s Hammer', ['DEATH GUARD', 'VEHICLE']],
] as const) test(rule + ' uses a visible objective without requiring friendly control', () => {
  const state = lethalFixture(detachment, [...keywords]);
  state.phase = 0;
  state.active = rule === 'Signal Pox' ? 1 : 2;
  state.armyFactions = { 1: 'Death Guard' };
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: { 1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague' }, 2: { reserves: [], passengers: [] } } };
  state.models![1].position = { x: rule === 'Signal Pox' ? 35 : 23, y: 19 };
  state.layout = { id: 'plague-marker', name: 'Plague marker', terrain: [],
    objectives: [{ name: 'Gate', marker: { x: state.models![1].position.x, y: 21 } }] };
  const action = { type: 'useObjectiveStratagem', rule, unit: '1-0', objective: 0 } as const;
  const paid = withRecordedMatchRandom([1, 1], () => applyAction(state, [], 1, action)).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.notEqual(paid.objectiveState?.[0]?.secured, 1);
  if (rule === 'Signal Pox') {
    assert.equal(activePlague(paid, paid.models![1]), 'Rattlejoint Ague');
    assert.equal(activePlague({ ...paid, round: 2 }, paid.models![1]), undefined);
  } else {
    assert.deepEqual(paid.battleShockResults?.map(({ unit, passed }) => [unit, passed]), [['2-0', false]]);
    assert.equal(paid.rosterStratagemEffects?.['Eyestinger Storm tested:2-0'], movementPhaseKey(paid));
  }
});

test('Leechspore Eruption heals the chosen wounded model and deals up to six mortal wounds', () => {
  const rule = 'Leechspore Eruption';
  const state = lethalFixture('Virulent Vectorium', ['DEATH GUARD']);
  state.phase = 0;
  const [source, target] = state.models!;
  source.maxWounds = 9;
  source.wounds = 1;
  target.wounds = target.maxWounds = 9;
  const use = { type: 'useCommandHealingStratagem', rule, id: source.id, target: '2-0' } as const;
  assert.throws(() => applyAction(state, [], 1, use));
  target.position = { x: 23, y: 20 };
  const paid = withRecordedMatchRandom([5, 5, 5, 5, 5, 5, 5, 4], () => applyAction(state, [], 1, use)).state;
  assert.equal(paid.models?.[0].wounds, 7);
  assert.equal(paid.models?.[1].wounds, 3);
});

test('Bloodrust Deluge afflicts its chosen target during the Contagion Engine shooting selection', () => {
  const rule = 'Bloodrust Deluge';
  const state = lethalFixture('Contagion Engines', ['DEATH GUARD', 'CONTAGION ENGINE']);
  state.armyFactions = { 1: 'Death Guard' };
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: { 1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague' }, 2: { reserves: [], passengers: [] } } };
  const [source, target] = state.models!;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], enemyTarget: '2-0' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use));
  const selected = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  const paid = applyAction(selected, [], 1, use).state;
  assert.equal(activePlague(paid, target), 'Rattlejoint Ague');
  const pending = applyAction(paid, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const finished = withRecordedMatchRandom([2], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(activePlague(finished, target), undefined);
});

test('Overwhelming Generosity rerolls a low random shot count against the marked enemy', () => {
  const rule = 'Overwhelming Generosity';
  const state = lethalFixture('Virulent Vectorium', ['DEATH GUARD', 'CHARACTER']);
  state.phaseOpening = movementPhaseKey(state);
  const [source, target] = state.models!;
  state.armies![1]![0].models[0].weapons![0].attacks = 'D3';
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'], enemyTarget: '2-0' }).state;
  const pending = applyAction(paid, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const finished = withRecordedMatchRandom([1, 5, 1, 1, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.deepEqual(finished.lastShot?.dicePools?.[0]?.attackCounts, [3]);
});

test('Death’s Heads applies every plague to one visible eligible enemy until the next friendly turn', () => {
  const rule = 'Death’s Heads';
  const state = lethalFixture('Champions of Contagion', ['DEATH GUARD', 'BIOLOGUS PUTRIFIER']);
  const [, enemyModel] = state.models!;
  enemyModel.position = { x: 27, y: 20 };
  enemyModel.keywords = ['VEHICLE'];
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], enemyTarget: '2-0' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use));
  enemyModel.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  const paid = applyAction(state, [], 1, use).state;
  assert.ok(nurglePlagues.every(plague => hasActivePlague(paid, enemyModel, plague)));
  assert.ok(nurglePlagues.every(plague => hasActivePlague({ ...paid, active: 2 }, enemyModel, plague)));
  assert.ok(nurglePlagues.every(plague => !hasActivePlague({ ...paid, round: 2 }, enemyModel, plague)));
});

test('Aggravus Spasms marks one visible enemy within the source’s Contagion Range for detection', () => {
  const rule = 'Aggravus Spasms';
  const state = lethalFixture('Paragons of Putrescence', ['DEATH GUARD', 'CHARACTER']);
  state.phaseOpening = movementPhaseKey(state);
  const [, enemyModel] = state.models!;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], enemyTarget: '2-0' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use));
  enemyModel.position = { x: 23, y: 20 };
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(increasedDetectionRange(paid, 1, enemyModel), 6);
  assert.equal(increasedDetectionRange({ ...paid, phase: 3 }, 1, enemyModel), 0);
});

test('Gnawing Hunger boosts Poxwalker movement and melee profiles until the end of the turn', () => {
  const rule = 'Gnawing Hunger';
  const state = lethalFixture('Shamblerot Vectorium', ['DEATH GUARD', 'POXWALKERS']);
  state.phase = 0;
  const source = state.models![0];
  const rifle = state.armies![1]![0].models[0].weapons![0];
  state.armies![1]![0].models[0].weapons!.push({ ...rifle, name: 'Teeth', range: null });
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const profile = boardModelProfile(paid, source)!;
  assert.equal(profile.movement, 7);
  assert.equal(movementCharacteristic({ ...paid, phase: 1 }, source), 7);
  assert.deepEqual(profile.weapons![0], rifle);
  assert.deepEqual(profile.weapons![1], { ...rifle, name: 'Teeth', range: null, strength: rifle.strength + 1, attacks: 2 });
  assert.equal(movementCharacteristic({ ...paid, phase: 1, active: 2 }, source), 6);
});

test('Avatars of Decay afflicts enemies within six inches of Plague Legions until the phase ends', () => {
  const rule = 'Avatars of Decay';
  const state = lethalFixture('Tallyband Summoners', ['PLAGUE LEGIONS']);
  state.armyFactions = { 1: 'Death Guard' };
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: { 1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague' }, 2: { reserves: [], passengers: [] } } };
  const [, target] = state.models!;
  target.position = { x: 25, y: 20 };
  assert.equal(activePlague(state, target), undefined);
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(activePlague(paid, target), 'Rattlejoint Ague');
  assert.equal(activePlague({ ...paid, phase: 3 }, target), undefined);
  paid.models![1].position = { x: 28, y: 20 };
  assert.equal(activePlague(paid, paid.models![1]), undefined);
});

test('Eye of the Swarm grants Close-quarters after Plague Marines are selected', () => {
  const rule = 'Eye of the Swarm';
  const state = lethalFixture('Flyblown Host', ['DEATH GUARD', 'PLAGUE MARINES']);
  const [source, target] = state.models!;
  target.position = { x: 21, y: 20 };
  const rifle = state.armies![1]![0].models[0].weapons![0];
  state.armies![1]![0].models[0].weapons!.push({ ...rifle, name: 'Knife', range: null });
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use));
  const picked = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  const paid = applyAction(picked, [], 1, use).state;
  assert.deepEqual(boardModelProfile(paid, source)?.weapons?.map(weapon => hasKeyword(weapon.keywords, 'Close-quarters')), [true, false]);
  assert.doesNotThrow(() => applyAction(paid, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }));
});

for (const [rule, detachment, cost, keywords] of [
  ['Territorial Infection', 'Paragons of Putrescence', 1, ['DEATH GUARD', 'CHARACTER']],
  ['Blooming Pestilence', 'Death Lord’s Chosen', 1, ['DEATH GUARD', 'TERMINATOR']],
  ['Plaguesurge', 'Virulent Vectorium', 2, ['DEATH GUARD', 'WARLORD']],
] as const) test(rule + ' applies and expires at the printed timing', () => {
  const state = lethalFixture(detachment, [...keywords]);
  state.phase = 0;
  state.phaseOpening = movementPhaseKey(state);
  state.scores![1]!.cp = cost;
  state.layout = { id: 'death-guard-effects', name: 'Centre', terrain: [], objectives: [{ name: 'Centre', marker: { x: 20, y: 20 } }] };
  const source = state.models![0];
  const otherUnit = { ...source, id: '1-1-0-0', position: { x: 25, y: 25 } };
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  if (rule === 'Territorial Infection') {
    assert.equal(objectiveControlForState(paid)[0].oc[1], 2);
    assert.equal(objectiveControlForState({ ...paid, active: 2 })[0].oc[1], 1);
  } else if (rule === 'Blooming Pestilence') {
    assert.equal(contagionRange(paid, source), 6);
    assert.equal(contagionRange(paid, otherUnit), 3);
    assert.equal(contagionRange({ ...paid, phase: 1 }, source), 3);
  } else {
    assert.equal(contagionRange(paid, otherUnit), 6);
    assert.equal(contagionRange({ ...paid, active: 2, phase: 3 }, otherUnit), 6);
    assert.equal(contagionRange({ ...paid, round: 2 }, otherUnit), 6);
  }
});

for (const rule of ['Point-blank Brutality', 'Forged in Fire', 'Foebreaker Firestorm'] as const) test(rule + ' updates only eligible weapons while engaged', () => {
  const card = attackBoostStratagems[rule];
  const firestorm = rule === 'Foebreaker Firestorm';
  const state = lethalFixture(card.detachment, [...card.keywords, ...(firestorm ? ['VEHICLE'] : [])]);
  const [source, target] = state.models!;
  const rifle = state.armies![1]![0].models[0].weapons![0];
  state.armies![1]![0].models[0].weapons = [rifle, { ...rifle, name: 'Flamer', hit: null, keywords: ['Torrent'],
    rulesText: '[Blast 2]' }];
  const select = { type: 'selectShootingUnit' as const, id: source.id };
  const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  const unengaged = { ...state, shootingSelection: { unit: '1-0', phase: '1:1:2' } };
  assert.throws(() => applyAction(unengaged, [], 1, use), new RegExp(rule));
  target.position = { x: 21, y: 20 };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  const picked = applyAction(state, [], 1, select).state;
  const modified = applyAction(picked, [], 1, use).state;
  const weapons = boardModelProfile(modified, source)!.weapons!;
  const index = rule === 'Point-blank Brutality' ? 0 : 1;
  assert.equal(weapons[index].keywords.includes('Close-quarters'), !firestorm);
  assert.equal(weapons[1 - index].keywords.includes('Close-quarters'), false);
  if (index === 1) {
    assert.equal(weapons[1].attacks, 2);
    assert.equal(weapons[1].rulesText, '');
    if (firestorm) assert.deepEqual(weapons[0], rifle);
  } else {
    assert.ok(weapons[0].keywords.includes('Ignores Cover'));
    assert.equal(weapons[1].rulesText, '[Blast 2]');
  }
  const shot = { type: 'proposeShot' as const, attacker: source.id, target: target.id, weapon: index };
  assert.throws(() => applyAction(picked, [], 1, shot), /Close-quarters|Blast/);
  const pending = applyAction(modified, [], 1, shot).state;
  const resolved = withRecordedMatchRandom([6, 6, 1, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.attackCounts[0], index === 1 ? 2 : 1);
});

test('Doom Inescapable replaces Wailing Doom ranged Range and Damage only during this phase', () => {
  const state = lethalFixture('Aspect Host', ['AVATAR OF KHAINE']);
  const [source, target] = state.models!;
  state.armies![1]![0].models[0].weapons = [
    { ...shooter.weapons![0], name: 'The Wailing Doom – Ranged', range: 12, damage: 'D6+2' },
    { ...shooter.weapons![0], name: 'The Wailing Doom – Melee', range: null, damage: 2 },
  ];
  target.position = { x: 38, y: 20 };
  const shot = { type: 'proposeShot' as const, attacker: source.id, target: target.id, weapon: 0 };
  assert.throws(() => applyAction(state, [], 1, shot));
  const armed = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Doom Inescapable', units: ['1-0'] }).state;
  const weapons = boardModelProfile(armed, source)?.weapons;
  assert.equal(weapons?.[0].range, 18);
  assert.equal(weapons?.[0].damage, 8);
  assert.equal(weapons?.[1].damage, 2);
  const pending = applyAction(armed, [], 1, shot).state;
  const result = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.damage[0]?.lost, 8);
  assert.equal(boardModelProfile({ ...armed, round: 2 }, source)?.weapons?.[0].range, 12);
});

test('Devastating Sorcery and Truesilver Channelling affect Psychic weapons only', () => {
  for (const [rule, detachment, keywords, phase] of [
    ['Devastating Sorcery', 'Grand Coven', ['THOUSAND SONS', 'PSYKER'], 2],
    ['Truesilver Channelling', 'Brotherhood Strike', ['GREY KNIGHTS', 'INFANTRY'], 4],
  ] as const) {
    const state = lethalFixture(detachment, [...keywords]);
    state.scores![1]!.cp = 2;
    state.phase = phase;
    const [source, target] = state.models!;
    const weapon = { ...shooter.weapons![0], range: phase === 4 ? null : 15 };
    state.armies![1]![0].models[0].weapons = [{ ...weapon, keywords: ['Psychic'] }, weapon];
    const armed = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
    const [psychic, mundane] = boardModelProfile(armed, source)!.weapons!;
    if (phase === 2) {
      assert.equal(psychic.range, 24);
      assert.equal(mundane.range, 15);
      assert.equal(attackBoostRollEffects(armed, source, [target], psychic)?.hit, rule);
      assert.equal(attackBoostRollEffects(armed, source, [target], psychic)?.wound, rule);
      assert.equal(attackBoostRollEffects(armed, source, [target], mundane), undefined);
    } else {
      assert.ok(psychic.keywords.includes('Devastating Wounds'));
      assert.ok(!mundane.keywords.includes('Devastating Wounds'));
    }
  }
});

test('Infernal Fusillade adds Psychic only to the four listed Inferno profiles', () => {
  const state = lethalFixture('Rubricae Phalanx', ['THOUSAND SONS', 'PSYKER']);
  const source = state.models![0];
  state.armies![1]![0].models[0].weapons = ['Inferno bolt pistol', 'Inferno boltgun', 'Inferno combi-bolter',
    'Inferno combi-weapon', 'Inferno heavy bolter', 'Soulreaper cannon'].map(name => ({ ...shooter.weapons![0], name }));
  const armed = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Infernal Fusillade', units: ['1-0'] }).state;
  assert.deepEqual(boardModelProfile(armed, source)?.weapons?.map(weapon => weapon.keywords.includes('Psychic')),
    [true, true, true, true, false, false]);
});

test('Suffering and Sacrifice redirects individual enemy fighters in Engagement Range', () => {
  const state = lethalFixture('Hallowed Martyrs', ['ADEPTA SORORITAS', 'INFANTRY']);
  state.phase = 4;
  state.active = 2;
  state.phaseOpening = movementPhaseKey(state);
  const [martyr, fighter] = state.models!;
  martyr.position = { x: 20, y: 20 };
  fighter.position = { x: 22, y: 20 };
  const ally = { ...martyr, id: '1-1-0-0', position: { x: 24, y: 20 } };
  state.models!.push(ally);
  assert.deepEqual([...manualFightTargetUnits(state, fighter)], ['1-0', '1-1']);
  const used = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Suffering and Sacrifice', units: ['1-0'] }).state;
  assert.equal(used.scores?.[1]?.cp, 0);
  assert.deepEqual([...manualFightTargetUnits(used, fighter)], ['1-0']);
  assert.match(rosterStratagemAttackTargetIssue(used, fighter, [ally]) ?? '', /Suffering and Sacrifice/);
  assert.equal(rosterStratagemAttackTargetIssue(used, { ...fighter, position: { x: 25, y: 20 } }, [ally]), undefined);
  assert.equal(rosterStratagemAttackTargetIssue({ ...used, phase: 2 }, fighter, [ally]), undefined);
});

test('Deceptive Glamour hides its selected unit only from fighters with an eligible Scintillating Legions target', () => {
  const state = lethalFixture('Changehost of Deceit', ['THOUSAND SONS']);
  state.phase = 4;
  state.active = 2;
  state.phaseOpening = movementPhaseKey(state);
  state.scores![1]!.cp = 2;
  const [protectedModel, fighter] = state.models!;
  protectedModel.position = { x: 20, y: 20 };
  fighter.position = { x: 22, y: 20 };
  const daemon = { ...protectedModel, id: '1-1-0-0', position: { x: 24, y: 20 }, keywords: ['SCINTILLATING LEGIONS'] };
  state.models!.push(daemon);
  const used = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Deceptive Glamour', units: ['1-0'] }).state;
  assert.equal(used.scores?.[1]?.cp, 0);
  assert.deepEqual([...manualFightTargetUnits(used, fighter)], ['1-1']);
  assert.match(rosterStratagemAttackTargetIssue(used, fighter, [protectedModel]) ?? '', /Deceptive Glamour/);
  assert.equal(rosterStratagemAttackTargetIssue(used, fighter, [daemon]), undefined);
  used.models![2].position = { x: 30, y: 20 };
  assert.deepEqual([...manualFightTargetUnits(used, fighter)], ['1-0']);
});

test('Guided Retreat commits before hazard rolls and enables a Halo Override reroll', () => {
  const rule = 'Guided Retreat';
  const state = lethalFixture('Haloscreed Battle Clade', ['ADEPTUS MECHANICUS', 'INFANTRY']);
  state.phase = 1;
  state.models![1].position = { x: 21, y: 20 };
  state.haloOverrides = { 1: { turn: 2, mode: 'Muted Servomotors', targets: ['1-0'] } };
  const declare = { type: 'declareFallBack' as const, id: state.models![0].id, mode: 'desperate' as const };
  const use = { type: 'useRosterStratagem' as const, rule: 'Guided Retreat' as const, units: ['1-0'] };
  const pending = applyAction(state, [], 1, declare).state;
  assert.equal(pending.diceStats?.[1]?.d6?.count, undefined);
  assert.equal(pending.escapeHazards, undefined);
  assert.throws(() => applyAction(pending, [], 1, { type: 'finishFallBack', unit: '1-0',
    moves: [{ id: state.models![0].id, position: { x: 17, y: 20 } }] }), /стратагему перед Fall Back/);
  const used = withRecordedMatchRandom([1], () => applyAction(pending, [], 1, use)).state;
  assert.equal(used.scores?.[1]?.cp, 0);
  assert.equal(used.escapeHazards?.source, rule);
  assert.deepEqual(used.escapeHazards?.rolls, [1]);
  assert.equal(used.fallBacks?.['1-0']?.shootAfter, true);
  assert.equal(used.fallBacks?.['1-0']?.chargeAfter, true);
  const rerolled = withRecordedMatchRandom([6], () => applyAction(used, [], 1, { type: 'resolveEscapeHazards', reroll: [0] }));
  assert.match(rerolled.label, /Guided Retreat.*1→6/);
  assert.equal(rerolled.state.models?.[0].wounds, state.models?.[0].wounds);
  const withoutHalo = { ...pending, haloOverrides: undefined };
  const alternative = withRecordedMatchRandom([6], () => applyAction(withoutHalo, [], 1, use)).state;
  assert.equal(alternative.escapeHazards, undefined);
  assert.equal(alternative.fallBacks?.['1-0']?.shootAfter, true);
  const declined = withRecordedMatchRandom([6], () => applyAction(pending, [], 1, { type: 'declineFallBackStratagem' })).state;
  assert.equal(declined.scores?.[1]?.cp, 1);
  assert.equal(declined.escapeHazards, undefined);
  const noPayment = structuredClone(pending);
  noPayment.scores![1]!.cp = 0;
  const resumed = withRecordedMatchRandom([6], () => applyAction(noPayment, [], 1, { type: 'declineFallBackStratagem' })).state;
  assert.equal(resumed.fallBackStratagemStart, undefined);
  assert.equal(resumed.fallBacks?.['1-0']?.shootAfter, undefined);
});

test('Eradication Protocols always re-rolls wound ones and adds hit ones with an active Halo Override', () => {
  const rule = 'Eradication Protocols';
  const state = lethalFixture('Haloscreed Battle Clade', ['ADEPTUS MECHANICUS', 'INFANTRY']);
  const [source, target] = state.models!;
  const used = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const weapon = shooter.weapons![0];
  assert.equal(attackBoostRollEffects(used, source, [target], weapon)?.woundOnes, rule);
  assert.equal(attackBoostRollEffects(used, source, [target], weapon)?.hitOnes, undefined);
  used.haloOverrides = { 1: { turn: 2, mode: 'Muted Servomotors', targets: ['1-0'] } };
  assert.equal(attackBoostRollEffects(used, source, [target], weapon)?.hitOnes, rule);
  assert.equal(attackBoostRollEffects({ ...used, round: 2 }, source, [target], weapon)?.hitOnes, undefined);
});

test('Neural Overload grants one independent Override until next Command and damages an existing Halo unit', () => {
  const rule = 'Neural Overload';
  const state = lethalFixture('Haloscreed Battle Clade', ['ADEPTUS MECHANICUS', 'INFANTRY']);
  state.phase = 1;
  const [model] = state.models!;
  const use = { type: 'useRosterStratagem' as const, rule: 'Neural Overload' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  const fresh = applyAction(state, [], 1, { ...use, haloMode: 'Electromotive Energisation' }).state;
  assert.equal(fresh.scores?.[1]?.cp, 0);
  assert.equal(fresh.models?.[0].wounds, model.wounds);
  assert.equal(fresh.diceStats?.[1]?.d3?.count, undefined);
  assert.equal(movementCharacteristic(fresh, model), 8);
  assert.ok(!boardModelProfile(fresh, model)?.keywords.includes('HALO OVERRIDE'));
  assert.equal(movementCharacteristic({ ...fresh, active: 2 }, model), 8);
  assert.equal(movementCharacteristic({ ...fresh, round: 2 }, model), 6);
  state.haloOverrides = { 1: { turn: 2, mode: 'Microactuator Bracing', targets: ['1-0'] } };
  const stacked = withRecordedMatchRandom([2], () =>
    applyAction(state, [], 1, { ...use, haloMode: 'Electromotive Energisation' })).state;
  assert.equal(stacked.models?.[0].wounds, model.wounds - 1);
  assert.equal(movementCharacteristic(stacked, model), 8);
  assert.equal(boardModelProfile(stacked, model)?.toughness, shooter.toughness! + 1);
  assert.ok(boardModelProfile(stacked, model)?.keywords.includes('HALO OVERRIDE'));
});

test('Precision Onslaught commits before charge dice then wounds the chosen engaged unit', () => {
  const rule = 'Precision Onslaught';
  const state = lethalFixture('Eradication Cohort', ['ADEPTUS MECHANICUS', 'SICARIAN']);
  state.phase = 3;
  const [source, target] = state.models!;
  const declare = { type: 'rollCharge' as const, id: source.id, targets: ['2-0'] };
  const offer = applyAction(state, [], 1, declare).state;
  assert.equal(offer.charges?.['1-0'], undefined);
  assert.equal(offer.diceStats?.[1]?.d6?.count, undefined);
  const used = withRecordedMatchRandom([6, 6], () =>
    applyAction(offer, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] })).state;
  assert.equal(used.scores?.[1]?.cp, 0);
  assert.deepEqual(used.charges?.['1-0']?.dice, [6, 6]);
  const charge = { type: 'moveUnit' as const, id: source.id, position: { x: 28, y: 20 } };
  const moved = applyAction(used, [], 1, charge).state;
  assert.deepEqual(moved.chargeImpacts?.[0]?.targets, ['2-0']);
  const resolved = withRecordedMatchRandom([4], () => applyAction(moved, [], 1, { type: 'resolveChargeImpact', target: '2-0' }));
  assert.match(resolved.label, /Precision Onslaught.*D6: 4/);
  assert.equal(resolved.state.models?.[1].wounds, target.wounds - 1);
  const skipped = withRecordedMatchRandom([6, 6], () =>
    applyAction(offer, [], 1, { type: 'declineChargeDeclarationStratagem' })).state;
  assert.equal(skipped.scores?.[1]?.cp, 1);
  assert.equal(applyAction(skipped, [], 1, charge).state.chargeImpacts, undefined);
});

test('Cynosure of Eradication checks the entire unit in the Power Matrix and buffs only Cryptek or Canoptek models', () => {
  const rule = 'Cynosure of Eradication';
  const state = lethalFixture('Canoptek Court', ['NECRONS', 'CRYPTEK']);
  state.phaseOpening = movementPhaseKey(state);
  state.scores![1]!.cp = 2;
  state.setup = { defender: 1, sideWinner: 1, ready: [] };
  const bounds = (left: number, right: number) => [{ x: left, y: 1 }, { x: right, y: 1 }, { x: right, y: 39 }, { x: left, y: 39 }];
  state.layout = { id: 'matrix', name: 'Matrix', objectives: [], terrain: [], zones: { defender: bounds(1, 22), attacker: bounds(36, 59) } };
  const [cryptek, target] = state.models!;
  state.armies![1]![0].models.push({ ...shooter, keywords: ['NECRONS', 'INFANTRY'] });
  const bodyguard = { ...cryptek, id: '1-0-1-0', keywords: ['NECRONS', 'INFANTRY'], position: { x: 22, y: 23 } };
  state.models!.push(bodyguard);
  const use = { type: 'useRosterStratagem' as const, rule: 'Cynosure of Eradication' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  bodyguard.position = { x: 21, y: 23 };
  const armed = applyAction(state, [], 1, use).state;
  assert.equal(armed.scores?.[1]?.cp, 0);
  assert.equal(attackBoostWeaponGrant(armed, cryptek, false, [target])?.devastatingWounds, true);
  assert.equal(attackBoostWeaponGrant(armed, bodyguard, false, [target])?.devastatingWounds, undefined);
});

test('Spreading Madness adds two only when a declared target is engaged with another friendly unit', () => {
  const rule = 'Spreading Madness';
  const state = lethalFixture('Cursed Legion', ['NECRONS', 'INFANTRY']);
  state.phase = 3;
  const [source, target] = state.models!;
  const companion = { ...source, id: '1-1-0-0', position: { x: 30, y: 22 } };
  const other = { ...target, id: '2-1-0-0', position: { x: 27, y: 24 } };
  state.models!.push(companion, other);
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(attackBoostChargeBonus(paid, source, ['2-0']), 2);
  assert.equal(attackBoostChargeBonus(paid, source, ['2-1']), 0);
  const charged = withRecordedMatchRandom([6, 6], () =>
    applyAction(paid, [], 1, { type: 'rollCharge', id: source.id, targets: ['2-0'] }));
  assert.equal(charged.state.charges?.['1-0']?.bonus, 2);
  assert.match(charged.label, /Spreading Madness/);
  const retargeted = applyAction(charged.state, [], 1, { type: 'chooseChargeTargets', id: source.id, targets: ['2-1'] }).state;
  assert.equal(retargeted.charges?.['1-0']?.bonus, undefined);
});

test('Potentiality Syphon activates reanimation near an objective and adds one wound for a Cryptek unit', () => {
  const rule = 'Potentiality Syphon';
  const state = lethalFixture('Cryptek Conclave', ['NECRONS', 'CRYPTEK']);
  state.phase = 0;
  state.active = 2;
  state.models![0].wounds = 1;
  state.models![0].maxWounds = 5;
  const use = { type: 'useRosterStratagem' as const, rule: 'Potentiality Syphon' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  state.layout = { id: 'marker', name: 'Marker', terrain: [], objectives: [{ name: 'Centre', marker: state.models![0].position! }] };
  assert.throws(() => applyAction({ ...state, active: 1 }, [], 1, use), new RegExp(rule));
  const healed = withRecordedMatchRandom([1], () => applyAction(state, [], 1, use));
  assert.equal(healed.state.scores?.[1]?.cp, 0);
  assert.equal(healed.state.models?.[0].wounds, 3);
  assert.match(healed.label, /Potentiality Syphon.*D3: 1.*\+1/);
});

test('Reanimation Crypts requires a Warlord and restores all eligible Necron reserve units off-board', () => {
  const rule = 'Reanimation Crypts';
  const state = lethalFixture('Hypercrypt Legion', ['NECRONS', 'WARLORD']);
  state.phase = 0;
  const source = state.models![0];
  source.wounds = 1;
  const models = ['1-1-0-0', '1-2-0-0', '1-3-0-0'].map((id, index) => ({ ...source, id,
    keywords: index === 2 ? ['INFANTRY'] : ['NECRONS'], position: null, maxWounds: 5 }));
  state.models!.push(...models);
  state.setup = { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [1, 2, 3], pointLimit: 2000, passengers: [] },
    2: { reserves: [], pointLimit: 2000, passengers: [] },
  } };
  const result = withRecordedMatchRandom([1, 3], () =>
    applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }));
  assert.equal(result.state.scores?.[1]?.cp, 0);
  assert.deepEqual(result.state.models?.filter(model => model.owner === 1).map(model => model.wounds), [1, 2, 3, 1]);
  assert.ok(result.state.models?.slice(2).every(model => model.position === null));
  assert.match(result.label, /Reanimation Crypts.*D3: 1.*D3: 2/);
});

test('Endless Servitude heals a unit on a controlled marker when its Fight phase ends', () => {
  const rule = 'Endless Servitude';
  const state = lethalFixture('Starshatter Arsenal', ['NECRONS', 'INFANTRY']);
  state.phase = 4;
  state.models![0].wounds = 1;
  state.models![0].maxWounds = 5;
  state.layout = { id: 'marker', name: 'Marker', terrain: [], objectives: [{ name: 'Centre', marker: state.models![0].position! }] };
  const use = { type: 'useRosterStratagem' as const, rule: 'Endless Servitude' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  state.pending = { type: 'transition', approvals: [], reaction: null };
  assert.throws(() => applyAction(state, [], 1, { type: 'approve' }), new RegExp(rule));
  const healed = withRecordedMatchRandom([3], () => applyAction(state, [], 1, use));
  assert.equal(healed.state.scores?.[1]?.cp, 0);
  assert.equal(healed.state.models?.[0].wounds, 3);
  assert.match(healed.label, /Endless Servitude.*D3: 2/);
  const skipped = applyAction(state, [], 1, { type: 'declineClosingRosterStratagem', rule }).state;
  assert.throws(() => applyAction(skipped, [], 1, use), new RegExp(rule));
});

for (const rule of ['Shadows’ Reach', 'Suppressed Weapons', 'Low Profile'] as const) test(rule + ' restores Hidden after the selected unit shoots', () => {
  const card = attackBoostStratagems[rule];
  const state = lethalFixture(card.detachment, [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? []), 'INFANTRY']);
  const rect = (x: number, y: number, right: number, bottom: number) => [
    { x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom },
  ];
  state.layout = { id: 'ruin', name: 'Ruin', objectives: [], terrainAreas: [rect(19, 18, 23, 22)],
    terrain: [{ name: 'Wall', category: 'dense', height: 4, polygon: rect(21.6, 21.5, 23, 22), platforms: [] }] };
  const [attacker, target] = state.models!;
  const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  assert.equal(isHidden(state, attacker), true);
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: attacker.id, target: target.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(isHidden(shot, attacker), false);
  const paid = applyAction(shot, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(isHidden(paid, attacker), true);
  assert.equal(isHidden({ ...paid, active: 2, phase: 2 }, attacker), true);
  assert.equal(isHidden({ ...shot, active: 2, phase: 2 }, attacker), false);
});

test('Strike from the Shadows can use a Phobos unit with at least one Hidden model', () => {
  const rule = 'Strike from the Shadows';
  const state = lethalFixture('Phobos Shadow Force', ['ADEPTUS ASTARTES', 'INFANTRY', 'PHOBOS']);
  const [source] = state.models!;
  const exposed = { ...source, id: '1-0-0-1', position: { x: 20, y: 23 } };
  state.models!.push(exposed);
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  state.shootingSelection = { unit: '1-0', phase: '1:1:2' };
  assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
  const area = [{ x: 19, y: 18 }, { x: 22, y: 18 }, { x: 22, y: 21 }, { x: 19, y: 21 }];
  state.layout = { id: 'hidden', name: 'Hidden', objectives: [], terrainAreas: [area],
    terrain: [{ name: 'Cover', category: 'light', height: 1, polygon: area, platforms: [] }] };
  assert.equal(isHidden(state, source), true);
  assert.equal(isHidden(state, exposed), false);
  assert.equal(applyAction(state, [], 1, action).state.scores?.[1]?.cp, 0);
});

for (const { rule, detachment, keywords, charge } of [
  { rule: 'Mobile Lethality', detachment: 'Spearpoint Task Force', keywords: ['ADEPTUS ASTARTES'], charge: false },
  { rule: 'Unflinching Determination', detachment: 'Sacred Champions', keywords: ['CELESTIAN SACRESANTS'], charge: true },
] as const) test(rule + ' grants Assault only when the unit is selected to Advance or Fall Back', () => {
  const state = lethalFixture(detachment, [...keywords]);
  state.phase = 1;
  const [source] = state.models!;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  const offered = applyAction(state, [], 1, { type: 'rollAdvance', id: source.id }).state;
  assert.equal(offered.advances?.['1-0'], undefined);
  const paid = withRecordedMatchRandom([4], () => applyAction(offered, [], 1, use)).state;
  assert.equal(paid.advances?.['1-0']?.roll, 4);
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(unitRangedAssault({ ...paid, phase: 2 }, source), true);
  assert.equal(unitRangedAssault({ ...paid, phase: 2, active: 2 }, source), false);
  assert.equal(canChargeAfterAdvance({ ...paid, phase: 3 }, 1, [source]), charge);
});

test('Sculpting the Stage also enables mission actions when selected to Advance', () => {
  const rule = 'Sculpting the Stage';
  const state = lethalFixture('Exhibition of Slaughter', ['DRUKHARI', 'WYCH CULT', 'INFANTRY']);
  state.phase = 1;
  const [source] = state.models!;
  const choose = { type: 'useRosterStratagem' as const, rule: 'Sculpting the Stage' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, choose), new RegExp(rule));
  const pending = applyAction(state, [], 1, { type: 'rollAdvance', id: source.id }).state;
  assert.equal(pending.advances?.['1-0'], undefined);
  const entered = withRecordedMatchRandom([4], () => applyAction(pending, [], 1, choose)).state;
  assert.equal(entered.scores?.[1]?.cp, 0);
  assert.equal(entered.advances?.['1-0']?.roll, 4);
  assert.equal(unitActionPermissions({ ...entered, phase: 2 }, source.id).advanced, true);
  assert.equal(unitActionPermissions({ ...entered, phase: 2, active: 2 }, source.id).advanced, false);
  pending.scores![1]!.cp = 0;
  const skipped = withRecordedMatchRandom([4], () => applyAction(pending, [], 1, { type: 'declineAdvanceStratagem' })).state;
  assert.equal(skipped.advances?.['1-0']?.roll, 4);
  assert.equal(unitActionPermissions({ ...skipped, phase: 2 }, source.id).advanced, false);
});

test('Carry Forth the Faithful lets the carrier reroll Advance and unload after finishing its move without enabling charges', () => {
  const faction = 'ADEPTA SORORITAS';
  const state = lethalFixture('Bringers of Flame', [faction, 'TRANSPORT', 'VEHICLE'], 'Rhino');
  state.phase = 1;
  const [carrier] = state.models!;
  const passenger = { ...carrier, id: '1-1-0-0', position: null, unit: 'Battle Sisters', keywords: [faction, 'INFANTRY'] };
  state.armies![1]!.push({ name: passenger.unit, models: [{ ...shooter, keywords: passenger.keywords }] });
  state.models!.push(passenger);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [{ unit: 1, transport: carrier.id }] }, 2: { reserves: [], passengers: [] },
  } };
  const rule = 'Carry Forth the Faithful';
  const offered = applyAction(state, [], 1, { type: 'rollAdvance', id: carrier.id }).state;
  const paid = withRecordedMatchRandom([1], () =>
    applyAction(offered, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] })).state;
  const rerolled = withRecordedMatchRandom([6], () =>
    applyAction(paid, [], 1, { type: 'rerollLeaderAdvance', id: carrier.id })).state;
  assert.equal(rerolled.advances?.['1-0']?.roll, 6);
  assert.equal(rerolled.scores?.[1]?.cp, 0);
  const arrive = { type: 'arriveUnit' as const, id: passenger.id, placements: [{ id: passenger.id, position: { x: 22, y: 20 } }] };
  assert.throws(() => applyAction(rerolled, [], 1, arrive), /Advance/);
  rerolled.models![0].movementUsed = { phase: movementPhaseKey(rerolled), distance: 6 };
  const landed = applyAction(rerolled, [], 1, arrive);
  assert.match(landed.label, new RegExp(rule));
  assert.equal(landed.state.arrivals?.['1-1']?.rapid, true);
  assert.equal(landed.state.arrivals?.['1-1']?.transportCharge, undefined);
});

for (const [rule, detachment, keywords] of [
  ['Punish the Craven', 'Vessels of Wrath', ['WORLD EATERS', 'CHARACTER']],
  ['Unsparing Execution', "Marshal's Household", ['SWORD BRETHREN SQUAD']],
] as const) test(rule + ' forces an engaged vehicle to use Desperate Escape', () => {
  const state = lethalFixture(detachment, [...keywords]);
  state.phase = 1;
  state.active = 2;
  const [responder, target] = state.models!;
  target.position = { x: 21, y: 20 };
  const offered = applyAction(state, [], 2, { type: 'declareFallBack', id: target.id, mode: 'ordered' }).state;
  assert.deepEqual(offered.fallBackInterruption?.options, [{ id: responder.id, rule }]);
  const paid = applyAction(offered, [], 1, { type: 'resolveFallBackInterruption', id: responder.id, rule }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.fallBacks?.['2-0']?.mode, 'desperate');
});

for (const { rule, detachment, keywords } of [
  { rule: 'Rapid Manifestation', detachment: 'Possessed Slaughterband', keywords: ['WORLD EATERS', 'EXALTED EIGHTBOUND'] },
  { rule: 'Relic Teleportarium', detachment: 'Inner Circle Task Force', keywords: ['ADEPTUS ASTARTES', 'DEATHWING'] },
] as const) test(rule + ' allows over six inches paid on placement and prevents charging', () => {
  const state = lethalFixture(detachment, [...keywords]);
  state.round = 2;
  state.phase = 1;
  const [source] = state.models!;
  source.position = null;
  state.armies![1]![0].models[0].rules = ['Deep Strike'];
  state.setup = { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [0], deepStrike: [0], pointLimit: 2000, passengers: [] },
    2: { reserves: [], pointLimit: 2000, passengers: [] },
  } };
  const arrive = { type: 'arriveUnit' as const, id: source.id, placements: [{ id: source.id, position: { x: 22, y: 20 } }] };
  assert.throws(() => applyAction(state, [], 1, arrive), /8″/);
  assert.throws(() => applyAction({ ...state, scores: {} }, [], 1, { ...arrive, closeDeepStrike: rule }), new RegExp(rule));
  assert.throws(() => applyAction(state, [], 1, { ...arrive, closeDeepStrike: rule,
    placements: [{ id: source.id, position: { x: 24, y: 20 } }] }), /6″/);
  const placed = applyAction(state, [], 1, { ...arrive, closeDeepStrike: rule });
  assert.equal(placed.state.scores?.[1]?.cp, 0);
  assert.equal(placed.state.arrivals?.['1-0']?.closeDeepStrike, rule);
  assert.match(declareChargeIssue({ ...placed.state, phase: 3 }, 1, [placed.state.models![0]]) ?? '', new RegExp(rule));
});

for (const [rule, detachment, keywords] of [
  ['Scramble Field', 'Recon Element', ['ASTRA MILITARUM', 'INFANTRY']],
  ['Scrambled Coordinates', 'Deceptors', ['HERETIC ASTARTES']],
] as const) test(rule + ' opens before the first reserve lands and blocks only opponents within twelve inches', () => {
  const state = lethalFixture(detachment, [...keywords]);
  state.round = 2;
  state.phase = 1;
  state.active = 2;
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [0], passengers: [] },
  } };
  const [source, reserve] = state.models!;
  source.position = { x: 14, y: 20 };
  reserve.position = null;
  const arrive = (y: number) => ({ type: 'arriveUnit', id: reserve.id,
    placements: [{ id: reserve.id, position: { x: 4, y } }] } satisfies Parameters<typeof applyAction>[3]);
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  const offered = applyAction(state, [], 2, arrive(20)).state;
  assert.equal(offered.models![1].position, null);
  assert.throws(() => applyAction(offered, [], 2, arrive(20)), new RegExp(rule));
  const paid = applyAction(offered, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.throws(() => applyAction(paid, [], 2, arrive(20)), new RegExp(rule + '.*12″'));
  const placed = applyAction(paid, [], 2, arrive(35)).state;
  assert.deepEqual(placed.models![1].position, { x: 4, y: 35 });
  const declined = applyAction(offered, [], 1, { type: 'declineOpeningRosterStratagem', rule }).state;
  assert.deepEqual(applyAction(declined, [], 2, arrive(20)).state.models![1].position, { x: 4, y: 20 });
});

test('Circle of Sanctuary blocks reserve placement within twelve inches of the selected Character only', () => {
  const state = lethalFixture('Banishers', ['GREY KNIGHTS', 'CHARACTER']);
  state.active = 2;
  state.phase = 1;
  state.phaseOpening = movementPhaseKey(state);
  const [character, reserve] = state.models!;
  character.position = { x: 15, y: 15 };
  state.models!.push({ ...character, id: '1-0-1-0', position: { x: 45, y: 15 } });
  const use = { type: 'useRosterStratagem', rule: 'Circle of Sanctuary', units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), /Circle of Sanctuary/);
  const paid = applyAction(state, [], 1, { ...use, sourceModel: character.id }).state;
  assert.match(reservePlacementDenial(paid, reserve, { x: 25, y: 15 }, 0) ?? '', /Circle of Sanctuary/);
  assert.equal(reservePlacementDenial(paid, reserve, { x: 46, y: 15 }, 0), undefined);
});

for (const [rule, detachment, kind] of [
  ['Redirected Strike', 'Augurium Task Force', undefined],
  ['Mirage of Echoes', 'Augurium Task Force', 'enemy-reinforcement'],
  ['Duty Unending', 'Brotherhood Strike', 'enemy-fall-back'],
] as const) test(rule + ' moves a Deep Strike unit to reserves only in the specified window', () => {
  const state = lethalFixture(detachment, ['GREY KNIGHTS', 'PSYKER', 'INFANTRY']);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  state.armies![1]![0].models[0].rules = ['Deep Strike'];
  state.active = kind ? 2 : 1;
  state.phase = kind ? 1 : 0;
  const use = { type: 'useRegisteredReserveExit', rule, units: ['1-0'] } as const;
  assert.throws(() => applyAction(state, [], 1, { ...use, units: [...use.units] }), new RegExp(rule));
  if (kind) state.greyKnightReserveWindow = { kind, phase: movementPhaseKey(state), trigger: '2-0', withdrewFrom: ['1-0'] };
  else state.pending = { type: 'transition', approvals: [], reaction: null };
  const active = applyAction(state, [], 1, { ...use, units: [...use.units] }).state;
  assert.equal(active.scores?.[1]?.cp, 0);
  assert.equal(active.models?.[0].position, null);
  assert.deepEqual(active.setup?.formations?.[1]?.reserves, [0]);
});

test('Unending Fidelity can retain a slain model to shoot after the enemy attack', () => {
  const state = lethalFixture('Hallowed Conclave', ['GREY KNIGHTS', 'INFANTRY']);
  state.active = 2;
  const [source, attacker] = state.models!;
  source.wounds = 1;
  state.armies![2]![0].models[0].weapons = [{ ...shooter.weapons![0], strength: 20, ap: -5, damage: 1 }];
  const declared = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: source.id, weapon: 0 }).state;
  const paid = applyAction(declared, [], 1, { type: 'useRosterStratagem', rule: 'Unending Fidelity', units: ['1-0'] }).state;
  const after = withRecordedMatchRandom([6, 6, 1, 4], () => applyAction(paid, [], 1, { type: 'approve' })).state;
  assert.equal(after.proximityMove?.options[0]?.rule, 'Unending Fidelity');
  assert.deepEqual(after.officersAwaitingDemise, [source.id]);
  const ready = applyAction(after, [], 1, { type: 'acceptProximityMove', unit: '1-0' }).state;
  const shot = applyAction(ready, [], 1, { type: 'proposeShot', attacker: source.id, target: attacker.id, weapon: 0 }).state;
  const done = withRecordedMatchRandom([1], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(done.models?.[0].position, null);
  assert.equal(done.officersAwaitingDemise, undefined);
});

for (const [rule, detachment, keywords] of [
  ['By Thought Alone', 'Immaterial Interdiction', ['GREY KNIGHTS', 'INTERCEPTOR SQUAD']],
  ['Simultaneous Contamination', 'Paragons of Putrescence', ['DEATH GUARD', 'CHARACTER']],
  ['Holy Avarice', 'Lords of the Forge', ['ADEPTUS MECHANICUS', 'TECH-PRIEST']],
  ['Microdrone Support', 'Advanced Acquisition Cadre', ['T’AU EMPIRE', 'PATHFINDER TEAM', 'INFANTRY']],
] as const) test(rule + ' allows shooting once the selected unit has begun an action', () => {
  const state = lethalFixture(detachment, [...keywords]);
  const [source] = state.models!;
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, { ...use, units: [...use.units] }), new RegExp(rule));
  const started = applyAction(state, [], 1, { type: 'setUnitAction', id: source.id, performing: true }).state;
  assert.equal(unitActionPermissions(started, source.id).shooting, false);
  const paid = applyAction(started, [], 1, { ...use, units: [...use.units] }).state;
  assert.equal(unitActionPermissions(paid, source.id).shooting, true);
  assert.equal(unitActionPermissions({ ...paid, active: 2 }, source.id).shooting, false);
});

test('Hexwrought Reprisal targets only the credited enemy and applies Psychic mortal wounds', () => {
  const state = lethalFixture('Banishers', ['GREY KNIGHTS', 'PSYKER']);
  state.pending = { type: 'transition', approvals: [], reaction: null };
  const [source, enemy] = state.models!;
  state.hexwroughtLosses = { phase: movementPhaseKey(state), units: { '1-0': { wounds: 3, sources: ['2-0'] } } };
  const action = { type: 'useRosterStratagem', rule: 'Hexwrought Reprisal', units: ['1-0'], enemyTarget: '2-0' } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, { ...action, enemyTarget: '2-1' }), /Hexwrought Reprisal/);
  const paid = withRecordedMatchRandom([1, 2, 6], () => applyAction(state, [], 1, action)).state;
  assert.equal(paid.models?.find(model => model.id === source.id)?.wounds, source.wounds);
  assert.equal(paid.models?.find(model => model.id === enemy.id)?.wounds, enemy.wounds - 2);
});

test('Hallowed Beacon and Combat Manifestation both arrive at six inches with distinct terrain and charge conditions', () => {
  for (const [rule, detachment] of [['Hallowed Beacon', 'Warpbane Task Force'], ['Combat Manifestation', 'Brotherhood Strike']] as const) {
    const state = lethalFixture(detachment, ['GREY KNIGHTS', 'INFANTRY']);
    state.phase = 1;
    state.round = 2;
    const [source, enemy] = state.models!;
    source.position = null;
    enemy.position = { x: 28, y: 20 };
    state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
    } };
    const start = { type: 'arriveUnit', id: source.id, closeDeepStrike: rule,
      placements: [{ id: source.id, position: { x: 20, y: 20 } }] } satisfies Parameters<typeof applyAction>[3];
    if (rule === 'Hallowed Beacon') {
      assert.throws(() => applyAction(state, [], 1, start), /Hallowed Ground/);
      state.greyKnightEnhancements = {
        [source.id + ':Paragon of Sanctity']: { target: '1-0', phase: movementPhaseKey(state), round: state.round },
      };
    }
    const placed = applyAction(state, [], 1, start).state;
    assert.equal(placed.scores?.[1]?.cp, 0);
    const issue = declareChargeIssue({ ...placed, phase: 3 }, 1, [placed.models![0]]);
    assert.equal(!!issue?.includes(rule), rule === 'Combat Manifestation');
  }
});

for (const detachment of ['Hearthband', 'Hearthguard Covenant']) test('Materialisation Matrices has distinct charge permission in ' + detachment, () => {
  const state = lethalFixture(detachment, ['LEAGUES OF VOTANN', 'EINHYR HEARTHGUARD']);
  state.phase = 1;
  state.round = 2;
  const [source, target] = state.models!;
  source.position = null;
  target.position = { x: 30, y: 20 };
  state.setup = { sideWinner: 1, ready: [1, 2], formations: {
    1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  const arrive = { type: 'arriveUnit', id: source.id, closeDeepStrike: 'Materialisation Matrices',
    placements: [{ id: source.id, position: { x: 22, y: 20 } }] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, { ...arrive, placements: [{ id: source.id, position: { x: 25, y: 20 } }] }));
  const placed = applyAction(state, [], 1, arrive).state;
  assert.equal(placed.scores?.[1]?.cp, 0);
  const issue = declareChargeIssue({ ...placed, phase: 3 }, 1, [placed.models![0]]);
  assert.equal(!!issue?.includes(arrive.closeDeepStrike), detachment === 'Hearthguard Covenant');
});

test('Privateer Arsenal buys only the hit reroll upgrade and debits Yield Points', () => {
  const state = lethalFixture('Mercenary Oathband', ['LEAGUES OF VOTANN', 'INFANTRY']);
  const action = { type: 'useRosterStratagem', rule: 'Privateer Arsenal', units: ['1-0'], spendYield: 3 } satisfies Parameters<typeof applyAction>[3];
  state.yieldPoints = { 1: 2 };
  assert.throws(() => applyAction(state, [], 1, action), /Yield Points/);
  state.yieldPoints[1] = 3;
  const paid = applyAction(state, [], 1, action).state;
  const effects = attackBoostRollEffects(paid, paid.models![0], [paid.models![1]], shooter.weapons![0]);
  assert.equal(effects?.hit, action.rule);
  assert.equal(effects?.woundOnes, action.rule);
  assert.equal(effects?.wound, undefined);
  assert.equal(paid.yieldLedger?.[1]?.spent, 3);
});

test('Outflanking Armour permits exactly two Sagitaurs to ingress for one CP', () => {
  const profile = { ...shooter, keywords: ['LEAGUES OF VOTANN', 'VEHICLE', 'SAGITAUR'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Armoured Trailblazers'],
    roster: Array.from({ length: 3 }, (_, index) => ({ name: 'Sagitaur ' + index, models: [profile] })) }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [enemy] }] }).state;
  const state: Snapshot = { ...ready, round: 2, phase: 1, active: 2, firstPlayer: 1,
    setup: { sideWinner: 1, ready: [1, 2], formations: { 1: { reserves: [0, 1, 2], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    pending: { type: 'transition', approvals: [], reaction: 1 }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  state.models!.at(-1)!.position = { x: 30, y: 20 };
  const arrive = (snapshot: Snapshot, index: number) => {
    const id = snapshot.models![index].id;
    return applyAction(snapshot, [], 1, { type: 'arriveUnit', id, placements: [{ id, position: { x: 2, y: 10 + 3 * index } }],
      rapidIngress: { rule: 'outflankingArmour' } }).state;
  };
  assert.equal(rapidIngressOptions({ ...state, round: 1 }, 1, '1-0-0-0').length, 0);
  const first = arrive(state, 0);
  assert.equal(first.scores?.[1]?.cp, 0);
  const second = arrive(first, 1);
  assert.equal(second.scores?.[1]?.cp, 0);
  assert.throws(() => arrive(second, 2), /Rapid Ingress/);
});

test('From Beyond the Veil brings in a Mounted strategic reserve at either first-round Movement end', () => {
  const mounted = { ...shooter, keywords: ['LEGIONES DAEMONICA', 'MOUNTED'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cavalcade of Chaos'],
    roster: [{ name: 'Mounted reserves', models: [mounted] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [enemy] }] }).state;
  const id = ready.models![0].id;
  for (const active of [1, 2] as const) {
    const state: Snapshot = { ...ready, round: 1, phase: 1, active, firstPlayer: 1,
      setup: { sideWinner: 1, ready: [1, 2], formations: { 1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } },
      pending: { type: 'transition', approvals: [], reaction: active === 2 ? 1 : null },
      models: ready.models!.map(model => model.owner === 1 ? { ...model } : { ...model, position: { x: 30, y: 20 } }),
      scores: { 1: { cp: 2, primary: 0, secondary: 0 } } };
    assert.deepEqual(rapidIngressOptions(state, 1, id).map(option => option.rule), ['beyondTheVeil']);
    const arrived = applyAction(state, [], 1, { type: 'arriveUnit', id, placements: [{ id, position: { x: 2, y: 10 } }],
      rapidIngress: { rule: 'beyondTheVeil' } }).state;
    assert.equal(arrived.scores?.[1]?.cp, 0);
    assert.ok(arrived.models?.find(model => model.id === id)?.position);
  }
});

test('Cosmic Precision lets a non-Monster Strategic Reserve arrive away from every edge but bars charging', () => {
  const reserve = { ...shooter, keywords: ['NECRONS', 'INFANTRY'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hypercrypt Legion'],
    roster: [{ name: 'Strategic reserve', models: [reserve] }] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [enemy] }] }).state;
  const state: Snapshot = { ...ready, round: 2, phase: 1, active: 1, firstPlayer: 1,
    setup: { sideWinner: 1, ready: [1, 2], formations: { 1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    models: ready.models?.map(model => model.owner === 1 ? model : { ...model, position: { x: 29, y: 20 } }),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const id = state.models![0].id;
  const normal = { type: 'arriveUnit', id, placements: [{ id, position: { x: 21, y: 20 } }] } as const;
  assert.throws(() => applyAction(state, [], 1, { ...normal, placements: [...normal.placements] }), /края/);
  const use = { ...normal, placements: [...normal.placements], closeDeepStrike: 'Cosmic Precision' } satisfies Parameters<typeof applyAction>[3];
  const arrived = applyAction(state, [], 1, use).state;
  assert.equal(arrived.scores?.[1]?.cp, 0);
  assert.throws(() => applyAction({ ...arrived, phase: 3 }, [], 1, { type: 'rollCharge', id }), /Cosmic Precision/);
  state.models![0].keywords!.push('MONSTER');
  assert.throws(() => applyAction(state, [], 1, use), /Cosmic Precision/);
});

test('Dimensional Corridor removes only the early Monolith Eternity Gate charge restriction', () => {
  const rule = 'Dimensional Corridor';
  const state = lethalFixture('Hypercrypt Legion', ['NECRONS', 'INFANTRY']);
  const [source] = state.models!;
  state.phase = 3;
  state.eternityGateCharges = { '1-0': cpTurn(state) };
  state.eternityGates = { '1-1-0-0': { target: '1-0', turn: cpTurn(state) } };
  state.scores![1]!.cp = 2;
  const declaration = { type: 'rollCharge', id: source.id, targets: ['2-0'] } as const;
  assert.throws(() => applyAction(state, [], 1, { ...declaration, targets: [...declaration.targets] }), /Eternity Gate/);
  const used = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const charged = withRecordedMatchRandom([6, 6], () =>
    applyAction(used, [], 1, { ...declaration, targets: [...declaration.targets] }));
  assert.match(charged.label, /чардж|charge/i);
  assert.equal(used.scores?.[1]?.cp, 0);
  state.arrivals = { '1-1': { round: state.round, active: state.active, method: 'reserve' } };
  assert.throws(() => applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }), /Dimensional Corridor/);
});

test('Hyperphasic Recall places an injured Infantry unit wholly within six inches of the chosen Monolith', () => {
  const rule = 'Hyperphasic Recall';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hypercrypt Legion'], roster: [
    { name: 'Infantry', models: [{ ...shooter, keywords: ['NECRONS', 'INFANTRY'], count: 2 }] },
    { name: 'Monolith', models: [{ ...shooter, name: 'Monolith', keywords: ['NECRONS', 'MONOLITH', 'VEHICLE'] }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [enemy] }] }).state;
  const state: Snapshot = { ...ready, round: 1, phase: 2, active: 2, firstPlayer: 1,
    setup: { sideWinner: 1, ready: [1, 2] }, scores: { 1: { cp: 2, primary: 0, secondary: 0 } },
    models: ready.models?.map((model, index) => ({ ...model, wounds: index === 1 ? 0 : model.wounds,
      position: index === 1 ? null : { x: [30, 31, 15, 36][index], y: 20 } })) };
  const infantry = state.models![0].id;
  const monolith = state.models![2].id;
  const use = { type: 'useHyperphasicRecall', unit: '1-0', monolith } as const;
  assert.throws(() => applyAction(state, [], 1, use), /Hyperphasic Recall/);
  state.rosterStratagemEffects = { [rule + ' trigger:1-0']: movementPhaseKey(state) };
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.models?.[0].position, null);
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.throws(() => applyAction(paid, [], 2, { type: 'request' }), /Hyperphasic Recall/);
  const arrive = (x: number) => ({ type: 'arriveUnit', id: infantry, placements: [{ id: infantry, position: { x, y: 20 } }] }) as const;
  assert.throws(() => applyAction(paid, [], 1, { ...arrive(30), placements: [...arrive(30).placements] }), /6″/);
  const placed = applyAction(paid, [], 1, { ...arrive(19), placements: [...arrive(19).placements] }).state;
  assert.equal(placed.models?.[0].position?.x, 19);
  assert.equal(placed.hyperphasicRecall, undefined);
});

test('Particle Pulse adds three inches of Detection for only the visible target until Shooting ends', () => {
  const rule = 'Particle Pulse';
  const state = lethalFixture("The Phaeron's Armoury", ['NECRONS', 'TITANIC', 'FLY']);
  const target = state.models![1];
  state.phaseOpening = movementPhaseKey(state);
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], enemyTarget: '2-0' } as const;
  const paid = applyAction(state, [], 1, { ...use, units: [...use.units] }).state;
  assert.equal(increasedDetectionRange(paid, 1, target), 3);
  assert.equal(increasedDetectionRange({ ...paid, phase: 4 }, 1, target), 0);
  target.position = { x: 40, y: 20 };
  assert.throws(() => applyAction(state, [], 1, { ...use, units: [...use.units] }), /Particle Pulse/);
});

test('Solar Pulse marks a nearby objective at the start of Shooting without requiring control', () => {
  const rule = 'Solar Pulse';
  const state = lethalFixture('Canoptek Court', ['NECRONS', 'CRYPTEK']);
  state.layout = { id: 'solar', name: 'Solar', terrain: [], objectives: [
    { name: 'Near', marker: { x: 30, y: 20 } }, { name: 'Far', marker: { x: 45, y: 20 } },
  ] };
  state.phaseOpening = movementPhaseKey(state);
  const use = { type: 'useObjectiveStratagem', rule, unit: '1-0', objective: 0 } as const;
  assert.throws(() => applyAction(state, [], 1, { ...use, objective: 1 }), /Solar Pulse/);
  assert.throws(() => applyAction({ ...state, phaseOpening: undefined }, [], 1, use), /Solar Pulse/);
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.rosterStratagemEffects?.['Solar Pulse marker:1:' + movementPhaseKey(state)], '0');
  assert.equal(paid.scores?.[1]?.cp, 0);
});

function facadeFixture(mode: 'auto' | 'revive' | 'heal' | 'projector' = 'auto', owner: Seat = 1) {
  const actor = owner === 1 ? 2 : 1;
  const rule = 'Suboptimal Facade';
  const target = { ...shooter, count: mode === 'auto' ? 1 : mode === 'projector' ? 3 : 2,
    wounds: mode === 'auto' ? 5 : 2, keywords: ['NECRONS', 'CANOPTEK'] };
  const macrocyte = { ...shooter, name: 'Macrocyte', keywords: target.keywords,
    weapons: [{ ...shooter.weapons![0], name: 'Atomiser Beam' }] };
  const own = applyAction(initial, [], owner, { type: 'setRoster', detachments: ['Canoptek Court'],
    roster: [{ name: 'Canoptek Scarab Swarms', models: [target] },
      ...(mode === 'projector' ? [{ name: 'Canoptek Macrocytes', models: [macrocyte] }] : [])] }).state;
  const state = applyAction(own, [], actor, { type: 'setRoster', roster: [{ name: 'Tank', models: [enemy] }] }).state;
  const [source, ...others] = state.models!.filter(m => m.owner === owner);
  const charger = state.models!.find(m => m.owner === actor)!;
  state.firstPlayer = owner;
  state.round = 1;
  state.phase = 3;
  state.active = actor;
  state.scores = { [owner]: { cp: 1, primary: 0, secondary: 0 } };
  source.position = { x: 20, y: 20 };
  charger.position = { x: 30, y: 20 };
  if (mode === 'auto' || mode === 'heal') source.wounds = 1;
  for (const model of others) {
    if (model.id.startsWith(owner + '-1-')) model.position = { x: 18, y: 20 };
    else if (mode === 'heal') { model.position = { x: 20, y: 22 }; model.wounds = 1; }
    else { model.position = null; model.wounds = 0; }
  }
  state.setup = { sideWinner: owner, defender: owner, ready: [1, 2] };
  const box = (x1: number, x2: number) => [{ x: x1, y: 0 }, { x: x2, y: 0 }, { x: x2, y: 44 }, { x: x1, y: 44 }];
  state.layout = { id: 'power-matrix', name: 'Power Matrix', terrain: [], objectives: [],
    zones: { defender: box(0, 22), attacker: box(38, 60) } };
  const declaration = { type: 'rollCharge', id: charger.id, target: source.id } as const;
  const offered = applyAction(state, [], actor, declaration).state;
  assert.ok(offered.pendingChargeDeclaration);
  const paid = withRecordedMatchRandom([4, 5, 6], () => applyAction(offered, [], owner,
    { type: 'useRosterStratagem', rule, units: [owner + '-0'] }), true).state;
  assert.equal(paid.scores?.[owner]?.cp, 0);
  if (mode !== 'auto') {
    assert.deepEqual(paid.pendingChargeDeclaration, declaration);
    assert.equal(paid.reanimation?.owner, owner);
    assert.equal(paid.reanimation?.queue[0].rule, rule);
    assert.equal(paid.reanimation?.queue[0].remaining, 2);
    assert.equal(paid.charges?.[actor + '-0'], undefined);
  }
  return paid;
}

function resumedCharge(state: Snapshot) {
  assert.equal(state.pendingChargeDeclaration, undefined);
  assert.equal(state.reanimation, undefined);
  assert.equal(state.scores?.[1]?.cp, 0);
  assert.deepEqual(state.charges?.['2-0']?.targets, ['1-0']);
  assert.deepEqual(state.charges?.['2-0']?.dice, [5, 6]);
}

test('Suboptimal Facade reanimates a charged Canoptek unit in its Power Matrix before charge rolls', () => {
  const used = facadeFixture();
  assert.equal(used.models![0].wounds, 3);
  resumedCharge(used);
});

function recoveryStep(state: Snapshot) {
  const frame = { state, turnStart: state, layouts: [] };
  assert.deepEqual(candidates({ ...frame, actor: 2 }), []);
  const choices = candidates({ ...frame, actor: 1 });
  assert.equal(choices.length, 1);
  const { action } = choices[0];
  const next = withRecordedMatchRandom([5, 6], () => applyAction(state, [], 1, action), true).state;
  return { action, next };
}

test('Suboptimal Facade gives the defender the next action while the charge is suspended', () => {
  const { action, next } = recoveryStep(facadeFixture('revive'));
  assert.equal(action.type, 'resolveReanimation');
  assert.ok(action.position);
  const revived = next.models!.find(m => m.id === action.target)!;
  assert.deepEqual(revived.position, action.position);
  assert.equal(revived.wounds, 2);
  resumedCharge(next);
});

test('Suboptimal Facade heals wounded models before resuming the charge', () => {
  const { action, next } = recoveryStep(facadeFixture('heal'));
  assert.equal(action.type, 'resolveReanimation');
  assert.ok(action.target);
  assert.equal(action.position, undefined);
  assert.deepEqual(next.models!.filter(m => m.owner === 1).map(m => m.wounds), [2, 2]);
  resumedCharge(next);
});

test('Suboptimal Facade ends legally if no model can anchor the placement', () => {
  const state = facadeFixture('revive');
  state.returnedAtPhase = { [state.models![0].id]: movementPhaseKey(state) };
  const { action, next } = recoveryStep(state);
  assert.deepEqual(action, { type: 'resolveReanimation', unit: '1-0' });
  assert.equal(next.models![1].wounds, 0);
  assert.equal(next.models![1].position, null);
  resumedCharge(next);
});

test('Suboptimal Facade resolves the projector once then rechecks each remaining placement', () => {
  const state = facadeFixture('projector');
  const { action, next } = recoveryStep(state);
  assert.deepEqual(action, { type: 'useNanoscarabProjector', unit: '1-0', id: '1-1-0-0' });
  assert.equal(next.nanoscarabProjectorUsed?.['1-1-0-0'], state.round);
  assert.equal(next.reanimation?.queue[0].remaining, 3);
  const first = recoveryStep(next);
  assert.equal(first.next.reanimation?.queue[0].remaining, 1);
  assert.ok(first.next.pendingChargeDeclaration);
  const second = recoveryStep(first.next);
  assert.equal(first.action.type, 'resolveReanimation');
  assert.equal(second.action.type, 'resolveReanimation');
  assert.notEqual(first.action.target, second.action.target);
  assert.deepEqual(second.next.models!.slice(0, 3).map(m => m.wounds), [2, 2, 1]);
  resumedCharge(second.next);
});

test('Suboptimal Facade accepts declining the projector without a bonus', () => {
  const state = facadeFixture('projector');
  const declined = applyAction(state, [], 1, { type: 'useNanoscarabProjector', unit: '1-0' }).state;
  assert.equal(declined.nanoscarabProjectorUsed, undefined);
  assert.equal(declined.reanimation?.queue[0].remaining, 2);
  const { next } = recoveryStep(declined);
  assert.deepEqual(next.models!.slice(0, 3).map(m => m.wounds), [2, 2, 0]);
  resumedCharge(next);
});

for (const defender of [1, 2] as const) test('Suboptimal Facade in practice, defender ' + defender, { timeout: 10000 }, async () => {
  const room: Room = { code: 'facade', practice: 'listhammer', seats: 2, version: 1,
    snapshot: facadeFixture('revive', defender), events: [] };
  const sent: string[] = [];
  const applied = await new Promise<Room>((resolve, reject) => {
    const db = {
      replayEvents: async () => [], turnStartingState: async () => undefined,
      dispatch: async (_: string, seat: Seat, command: Command) => {
        assert.equal(seat, 2);
        sent.push(command.action.type);
        const { state } = withRecordedMatchRandom([5, 6], () => applyAction(room.snapshot, [], seat, command.action));
        return { room: { ...room, practice: undefined, version: room.version + 1, snapshot: state } };
      },
    } as unknown as Database;
    const queue = practiceOpponent(db, [room.snapshot.layout!], undefined, resolve, reject);
    queue(room);
    if (defender === 1) setImmediate(() => {
      try {
        assert.deepEqual(sent, []);
        room.snapshot = recoveryStep(room.snapshot).next;
        ++room.version;
        queue(room);
      } catch (error) { reject(error); }
    });
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0] === 'resolveReanimation', defender === 2);
  assert.equal(applied.snapshot.reanimation, undefined);
  assert.equal(applied.snapshot.pendingChargeDeclaration, undefined);
  assert.deepEqual(applied.snapshot.charges?.[room.snapshot.active + '-0']?.dice, [5, 6]);
});

test('Suboptimal Facade advances through the same choices during self-play and training', () => {
  const state = facadeFixture('projector');
  const events: MatchEvent[] = [{ version: 1, actor: 1, label: 'Suboptimal Facade', after: state, voided: false }];
  const decisions = (actor: Seat) => candidates({ ...visibleFrame(events.at(-1)!.after, events, actor),
    tacticalPolicy: activeTacticalPolicy });
  const opening = decisions(1)[0];
  for (const expected of ['useNanoscarabProjector', 'resolveReanimation', 'resolveReanimation']) {
    assert.deepEqual(decisions(2), []);
    const { action } = decisions(1)[0];
    assert.equal(action.type, expected);
    const before = events.at(-1)!.after;
    const result = withRecordedMatchRandom([5,6], () => applyAction(before, events, 1, action), true);
    assert.notDeepEqual(result.state.reanimation, before.reanimation);
    events.push({ version: events.length + 1, actor: 1, label: result.label, after: result.state, voided: false });
  }
  resumedCharge(events.at(-1)!.after);
  const steps: number[] = [];
  simulate(events.slice(0, 1), 1, opening, 1717, activeTacticalPolicy, version => steps.push(version));
  assert.deepEqual(steps.slice(0, 4), [2, 3, 4, 5]);
});

test('Protocol of the Eternal Revenant restores a destroyed Infantry Character as an independent half-wounds unit', () => {
  const rule = 'Protocol of the Eternal Revenant';
  const state = lethalFixture('Awakened Dynasty', ['NECRONS', 'INFANTRY']);
  const [bodyguard] = state.models!;
  const leader = { ...bodyguard, id: '1-0-1-0', name: 'Overlord', position: { x: 20, y: 22 },
    keywords: ['NECRONS', 'INFANTRY', 'CHARACTER'], wounds: 5, maxWounds: 5 };
  state.models!.push(leader);
  state.armies![1]![0].models.push({ ...shooter, name: leader.name, sourceUnit: leader.name, keywords: leader.keywords, wounds: 5 });
  const killed = applyAction(state, [], 1, { type: 'setWounds', id: leader.id, wounds: 0 }).state;
  const use = { type: 'useBloodyVengeance', rule, unit: leader.id } as const;
  const paid = applyAction(killed, [], 1, use).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  const requested = applyAction(paid, [], 1, { type: 'request' }).state;
  const approved = applyAction(requested, [], 1, { type: 'approve' }).state;
  const ready = applyAction(approved, [], 2, { type: 'approve' }).state;
  assert.equal(ready.willOfIron?.[0]?.wounds, 3);
  assert.deepEqual(ready.willOfIron?.[0]?.nearest, leader.position);
  const revived = applyAction(ready, [], 1, { type: 'placeWillOfIron', id: leader.id, position: leader.position }).state;
  assert.equal(revived.armies?.[1]?.[1].models[0].count, 1);
  assert.equal(revived.models?.find(model => model.id === '1-1-0-0')?.wounds, 3);
});

test('Molecular Erosion checks a visible unravelling enemy with a penalty and rolls damage only on failure', () => {
  const rule = 'Molecular Erosion';
  const state = lethalFixture('Pantheon of Woe', ['NECRONS', 'MONSTER']);
  state.phase = 0;
  state.armies![2]![0].models[0].leadership = 7;
  const target = state.models![1];
  target.position = { x: 25, y: 20 };
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'], enemyTarget: '2-0' };
  const result = withRecordedMatchRandom([3, 4, 6], () => applyAction(state, [], 1, use as Parameters<typeof applyAction>[3])).state;
  assert.equal(result.models![1].battleShocked, true);
  assert.equal(result.models![1].wounds, target.wounds - 4);
  assert.equal(result.scores?.[1]?.cp, 0);
  target.position = { x: 31, y: 20 };
  assert.throws(() => applyAction(state, [], 1, use as Parameters<typeof applyAction>[3]), /Molecular Erosion/);
});

test('Your Time Is Nigh requires a newly destroyed enemy Warlord and persists for the battle', () => {
  const rule = 'Your Time Is Nigh';
  const state = lethalFixture('Obeisance Phalanx', ['NECRONS', 'WARLORD']);
  const target = state.models![1];
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), /Your Time Is Nigh/);
  state.manualStratagemCasualties = { phase: movementPhaseKey(state), models: [{ id: target.id, position: target.position! }] };
  target.wounds = 0;
  assert.throws(() => applyAction(state, [], 1, use), /Your Time Is Nigh/);
  target.keywords!.push('WARLORD');
  const paid = applyAction(state, [], 1, use).state;
  assert.equal(paid.rosterStratagemEffects?.['Your Time Is Nigh:1'], 'battle');
  assert.equal(paid.scores?.[1]?.cp, 0);
});

test('Protocol of the Sudden Storm gives Assault through the turn and an attached leader unlocks the Advance reroll', () => {
  const rule = 'Protocol of the Sudden Storm';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Awakened Dynasty'], roster: [{
    name: 'Led unit', models: [{ ...shooter, keywords: ['NECRONS', 'INFANTRY'] },
      { ...shooter, name: 'Overlord', sourceUnit: 'Overlord', keywords: ['NECRONS', 'CHARACTER'] }],
  }] }).state;
  const state: Snapshot = { ...own, round: 1, active: 1, phase: 1, firstPlayer: 1,
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    models: own.models?.map((model, index) => ({ ...model, position: { x: 20 + index, y: 20 } })) };
  const id = state.models![0].id;
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const advance = withRecordedMatchRandom([1], () => applyAction(paid, [], 1, { type: 'rollAdvance', id })).state;
  assert.equal(advance.leaderAdvanceWindow, '1-0');
  const rerolled = withRecordedMatchRandom([4], () => applyAction(advance, [], 1, { type: 'rerollLeaderAdvance', id })).state;
  assert.equal(rerolled.advances?.['1-0']?.roll, 4);
  assert.equal(unitRangedAssault({ ...rerolled, phase: 2 }, rerolled.models![0]), true);
  assert.equal(unitRangedAssault({ ...rerolled, active: 2, phase: 2 }, rerolled.models![0]), false);
});

test('Entrophasic Aura Targeting rerolls Hit ones and only rerolls Wound ones against an unravelling unit', () => {
  const rule = 'Entrophasic Aura Targeting';
  const state = lethalFixture('Pantheon of Woe', ['NECRONS', 'INFANTRY']);
  const [source, target] = state.models!;
  state.armies![1]!.push({ name: 'C’tan', models: [{ ...shooter, keywords: ['NECRONS', 'MONSTER'] }] });
  const monster = { ...source, id: '1-1-0-0', keywords: ['NECRONS', 'MONSTER'], position: { x: 27, y: 20 } };
  state.models!.push(monster);
  const used = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(attackBoostRollEffects(used, source, [target], shooter.weapons![0])?.hitOnes, rule);
  assert.equal(attackBoostRollEffects(used, source, [target], shooter.weapons![0])?.woundOnes, rule);
  used.models![2].position = { x: 5, y: 20 };
  assert.equal(attackBoostRollEffects(used, source, [target], shooter.weapons![0])?.woundOnes, undefined);
});

test('Untapped Power allows two different Technosorcerous Augmentations for the chosen unit', () => {
  const rule = 'Untapped Power';
  const state = lethalFixture('Cryptek Conclave', ['NECRONS', 'CRYPTEK']);
  const [source, target] = state.models!;
  target.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  const modes = [{ source: source.id, mode: 'ignoresCover' as const, extraMode: 'antiInfantry3' as const }];
  const attack = { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0, weaponModes: modes } as const;
  assert.throws(() => applyAction(state, [], 1, attack), /режим оружия/);
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.throws(() => applyAction(paid, [], 1, { ...attack, weaponModes: [{ ...modes[0], extraMode: 'ignoresCover' }] }), /режим оружия/);
  const pending = applyAction(paid, [], 1, attack).state;
  const resolved = withRecordedMatchRandom([6, 1], () => applyAction(pending, [], 2, { type: 'approve' }));
  assert.equal(resolved.state.attackWeaponModes?.[source.id + ':Technosorcerous Augmentations']?.extraMode, 'antiInfantry3');
  assert.match(resolved.label, /Ignores Cover.*Anti-Infantry/);
});

test('Synergistic Empowerment grants Cryptek to the selected nearby non-Vehicle model only until phase end', () => {
  const state = lethalFixture('Cryptek Conclave', ['NECRONS', 'CRYPTEK']);
  const unit = '1-1';
  const id = unit + '-0-0';
  state.phaseOpening = movementPhaseKey(state);
  state.armies![1]!.push({ name: 'Nearby infantry', models: [{ ...shooter, keywords: ['NECRONS', 'INFANTRY'] }] });
  state.models!.push({ ...state.models![0], id, keywords: ['NECRONS', 'INFANTRY'], position: { x: 23, y: 20 } });
  const use = { type: 'useSynergisticEmpowerment', unit: '1-0', target: id } as const;
  const paid = applyAction(state, [], 1, use).state;
  const model = paid.models!.at(-1)!;
  assert.ok(boardModelProfile(paid, model)?.keywords.includes('CRYPTEK'));
  assert.equal(boardModelProfile({ ...paid, phase: 3 }, model)?.keywords.includes('CRYPTEK'), false);
  assert.equal(paid.scores?.[1]?.cp, 0);
  state.models!.at(-1)!.keywords!.push('VEHICLE');
  assert.throws(() => applyAction(state, [], 1, use), /Synergistic Empowerment/);
});

test('Opportunistic Escalation offers a normal move only to eligible vehicles with Hostile Acquisition', () => {
  const state = lethalFixture('Brandfast Oathband', ['LEAGUES OF VOTANN', 'VEHICLE', 'SAGITAUR']);
  state.active = 2;
  state.armyFactions = { 1: 'Leagues of Votann' };
  assert.ok(shootingReactionStratagemPayments(state, 1, '1-0', 'Opportunistic Escalation').length);
  state.votannDoctrine = { 1: 'Fortify Takeover' };
  assert.equal(shootingReactionStratagemPayments(state, 1, '1-0', 'Opportunistic Escalation').length, 0);
  state.votannDoctrine[1] = 'Hostile Acquisition';
  state.models![0].keywords!.push('HEKATON LAND FORTRESS');
  assert.equal(shootingReactionStratagemPayments(state, 1, '1-0', 'Opportunistic Escalation').length, 0);
});

test('Vengeance Flare selects a nearby responder, pays for a Hekaton and locks the enemy target', () => {
  const faction = 'LEAGUES OF VOTANN';
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Brandfast Oathband'],
    roster: [{ name: 'Hearthkyn', models: [{ ...shooter, wounds: 6, keywords: [faction, 'INFANTRY'] }] },
      ...['Sagitaur', 'Hekaton Land Fortress'].map(unit => ({ name: unit, models: [{ ...shooter, keywords: [faction, 'VEHICLE', unit] }] }))] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [shooter] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 2, round: 1, phase: 2, yieldPoints: { 1: 2 },
    models: ready.models?.map((model, index) => ({ ...model, position: { x: index === 3 ? 29 : 20 + index * 2, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const shot = applyAction(state, [], 2, { type: 'proposeShot', attacker: '2-0-0-0', target: '1-0-0-0', weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([5, 1], () => applyAction(shot, [], 1, { type: 'approve' })).state;
  const window = resolved.postShotChoice?.[0];
  assert.equal(window?.rule, 'Vengeance Flare');
  assert.deepEqual(window?.reprisalUnits, [
    { unit: '1-1', name: 'Sagitaur', spendYield: undefined },
    { unit: '1-2', name: 'Hekaton Land Fortress', spendYield: 2 },
  ]);
  const response = { type: 'resolvePostShotImpact', id: '1-0-0-0', target: '2-0', reprisalUnit: '1-2' } as const;
  assert.throws(() => applyAction(resolved, [], 1, response), /Vengeance Flare/);
  const paid = applyAction(resolved, [], 1, { ...response, spendYield: 2 }).state;
  assert.equal(paid.yieldPoints?.[1], 0);
  assert.equal(paid.proximityMove?.trigger, '2-0');
  assert.equal(paid.proximityMove?.options[0].unit, '1-2');
});

test('Adaptable Avarice spends down to six and reverts at the next own turn', () => {
  const state = lethalFixture('Persecution Prospect', ['LEAGUES OF VOTANN', 'CHARACTER']);
  state.armyFactions = { 1: 'Leagues of Votann' };
  state.votannDoctrine = { 1: 'Fortify Takeover' };
  state.yieldPoints = { 1: 8 };
  state.phaseOpening = movementPhaseKey(state);
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Adaptable Avarice', units: ['1-0'], spendYield: 2 }).state;
  assert.equal(paid.yieldPoints?.[1], 6);
  assert.equal(votannUnitDoctrine(paid, '1-0'), 'Hostile Acquisition');
  assert.equal(votannUnitDoctrine({ ...paid, active: 2 }, '1-0'), 'Hostile Acquisition');
  assert.equal(votannUnitDoctrine({ ...paid, round: 2 }, '1-0'), 'Fortify Takeover');
});

test('Fires of Covenant uses the Hallowed Ground bonus on a completed enemy move', () => {
  const state = lethalFixture('Warpbane Task Force', ['GREY KNIGHTS', 'INFANTRY']);
  state.phase = 1;
  state.active = 2;
  state.phaseOpening = movementPhaseKey(state);
  const [source, enemy] = state.models!;
  state.greyKnightEnhancements = {
    [source.id + ':Paragon of Sanctity']: { target: '1-0', phase: movementPhaseKey(state), round: state.round },
  };
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Fires of Covenant', units: ['1-0'] }).state;
  const moved = withRecordedMatchRandom([2, 4], () => applyAction(paid, [], 2, {
    type: 'moveUnit', id: enemy.id, position: { x: 25, y: 20 },
  })).state;
  assert.equal(moved.models?.[1].wounds, enemy.wounds - 2);
});

test('Flames of Sanctity rolls once per nearby unit after an eligible Purifier has fought', () => {
  const state = lethalFixture('Warpbane Task Force', ['GREY KNIGHTS', 'PURIFIER SQUAD', 'CASTELLAN CROWE']);
  state.phase = 4;
  state.fighting = { phase: movementPhaseKey(state), used: ['1-0'] };
  state.pending = { type: 'transition', approvals: [], reaction: null };
  const [, enemy] = state.models!;
  enemy.position = { x: 25, y: 20 };
  const paid = withRecordedMatchRandom([3, 5], () => applyAction(state, [], 1, {
    type: 'useRosterStratagem', rule: 'Flames of Sanctity', units: ['1-0'],
  })).state;
  assert.equal(paid.models?.[1].wounds, enemy.wounds - 3);
});

test('Repelling Sphere penalizes charges by two only while the target is wholly on Hallowed Ground', () => {
  const state = lethalFixture('Warpbane Task Force', ['GREY KNIGHTS', 'INFANTRY']);
  state.active = 2;
  state.phase = 3;
  state.phaseOpening = movementPhaseKey(state);
  const [source] = state.models!;
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Repelling Sphere', units: ['1-0'] }).state;
  assert.equal(attackBoostChargePenalty(paid, '2-0', ['1-0']), 1);
  paid.greyKnightEnhancements = {
    [source.id + ':Paragon of Sanctity']: { target: '1-0', phase: movementPhaseKey(state), round: state.round },
  };
  assert.equal(attackBoostChargePenalty(paid, '2-0', ['1-0']), 2);
  assert.equal(attackBoostChargePenalty(paid, '2-0', ['1-1']), 0);
});

test('Imposing Arrival pays CP only for a Titanic reserve arriving wholly within eight inches of the edge', () => {
  const rule = 'Imposing Arrival';
  const state = lethalFixture('Steel Hammer', ['ASTRA MILITARUM', 'TITANIC']);
  state.round = 2;
  state.phase = 1;
  const [source, enemy] = state.models!;
  source.position = null;
  enemy.position = { x: 14.5, y: 20 };
  state.setup = { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [0], pointLimit: 2000, passengers: [] },
    2: { reserves: [], pointLimit: 2000, passengers: [] },
  } };
  const arrive = (x: number) => ({ type: 'arriveUnit', id: source.id, closeDeepStrike: rule,
    placements: [{ id: source.id, position: { x, y: 20 } }] } satisfies Parameters<typeof applyAction>[3]);
  assert.throws(() => applyAction({ ...state, round: 1 }, [], 1, arrive(7)), /Imposing Arrival/);
  assert.throws(() => applyAction(state, [], 1, arrive(9)), /8″/);
  const placed = applyAction(state, [], 1, arrive(7));
  assert.equal(placed.state.scores?.[1]?.cp, 0);
  assert.equal(placed.state.arrivals?.['1-0']?.closeDeepStrike, rule);
  assert.equal(declareChargeIssue({ ...placed.state, phase: 3 }, 1, [placed.state.models![0]]), undefined);
  enemy.position = { x: 13, y: 20 };
  assert.throws(() => applyAction(state, [], 1, arrive(7)), /6″/);
});

test('Horrifying Violence tests the engaged enemy in their Command phase with a minus one modifier', () => {
  const state = lethalFixture('Possessed Slaughterband', ['WORLD EATERS', 'POSSESSED']);
  state.phase = 0;
  const [source, target] = state.models!;
  source.position = { x: 20, y: 20 };
  target.position = { x: 22, y: 20 };
  const use = { type: 'useRosterStratagem' as const, rule: 'Horrifying Violence' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), /Horrifying Violence/);
  const paid = withRecordedMatchRandom([3, 4], () => applyAction({ ...state, active: 2 }, [], 1, use));
  assert.equal(paid.state.scores?.[1]?.cp, 0);
  assert.equal(paid.state.models?.[1].battleShocked, true);
  assert.match(paid.label, /Horrifying Violence.*−1/);
});

test('Adamantine Terror tests every enemy engaged with the chosen Dreadnought, only at Fight opening', () => {
  const rule = 'Adamantine Terror';
  const state = lethalFixture('Ironclad Champions', ['ADEPTUS ASTARTES', 'DREADNOUGHT']);
  state.phase = 4;
  state.active = 2;
  const [, target] = state.models!;
  target.position = { x: 21, y: 20 };
  for (const [index, x] of [[1, 19], [2, 29]]) {
    state.armies![2]!.push({ name: 'Enemy ' + index, models: [structuredClone(enemy)] });
    state.models!.push({ ...target, id: '2-' + index + '-0-0', position: { x, y: 20 } });
  }
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
  state.phaseOpening = movementPhaseKey(state);
  const result = withRecordedMatchRandom([3, 4, 3, 4], () => applyAction(state, [], 1, action));
  assert.equal(result.state.scores?.[1]?.cp, 0);
  assert.deepEqual(result.state.battleShockResults?.filter(test => test.penalty === 1).map(test => test.unit), ['2-0', '2-1']);
  assert.equal(result.state.models![3].battleShocked, undefined);
});

test('Daemonic Strength modifies damage according to the attacker and allocated defender', () => {
  for (const exalted of [false, true]) for (const vehicle of [false, true]) {
    const state = lethalFixture('Possessed Slaughterband',
      ['WORLD EATERS', 'POSSESSED', exalted ? 'EXALTED EIGHTBOUND' : 'EIGHTBOUND']);
    const [source, target] = state.models!;
    state.phase = 4;
    state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    state.charges = { '1-0': { phase: '1:1:3', moved: true, successful: true, dice: [4, 4] } };
    state.armies![1]![0].models[0].weapons![0].range = null;
    state.armies![2]![0].models[0].keywords = target.keywords = vehicle ? ['VEHICLE'] : ['INFANTRY'];
    target.position = { x: 21, y: 20 };
    const active = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Daemonic Strength', units: ['1-0'] }).state;
    const pending = applyAction(active, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: target.id, weapon: 0 }).state;
    const resolved = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
    assert.equal(resolved.models?.find(model => model.id === target.id)?.wounds, target.wounds - (exalted === vehicle ? 2 : 1));
  }
});

test('Apoplectic Clarity protects skill, hit and wound rolls in both attack windows', () => {
  for (const melee of [false, true]) {
    const state = lethalFixture('Brazen Engines', ['WORLD EATERS', 'DAEMON', 'VEHICLE']);
    const [attacker, defender] = state.models!;
    const weapon = state.armies![1]![0].models[0].weapons![0];
    if (melee) {
      state.phase = 4;
      weapon.range = null;
      defender.position = { x: 21, y: 20 };
      state.charges = { '1-0': { phase: '1:1:3', moved: true, successful: true, dice: [4, 4] } };
    }
    const use = { type: 'useRosterStratagem' as const, rule: 'Apoplectic Clarity' as const, units: ['1-0'] };
    if (!melee) assert.throws(() => applyAction(state, [], 1, use), /Apoplectic Clarity/);
    const claimed = melee ? state : applyAction(state, [], 1, { type: 'selectShootingUnit', id: attacker.id }).state;
    const applied = applyAction(claimed, [], 1, use).state;
    const effects = attackBoostRollEffects(applied, attacker, [defender], weapon);
    assert.deepEqual([effects?.ignoreSkillPenalties, effects?.ignoreHitRollPenalties, effects?.ignoreWoundRollPenalties],
      [true, true, true]);
  }
});

test('Bloodthirsty Horde allows rear models to attack an engaged unit but not a nearby unengaged unit', () => {
  const rule = 'Bloodthirsty Horde';
  const state = lethalFixture('Cult of Blood', ['WORLD EATERS', 'JAKHALS']);
  state.phase = 4;
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  state.charges = { '1-0': { phase: '1:1:3', moved: true, successful: true, dice: [4, 4] } };
  const [front, target] = state.models!;
  state.armies![1]![0].models[0].weapons![0].range = null;
  target.position = { x: 21.5, y: 20 };
  const rear = { ...front, id: '1-0-0-1', position: { x: 18, y: 20 } };
  const unengaged = { ...target, id: '2-1-0-0', position: { x: 18, y: 23.5 } };
  state.armies![2]!.push({ name: 'Screen', models: [structuredClone(enemy)] });
  state.models!.push(rear, unengaged);
  const attack = { type: 'proposeShot' as const, mode: 'melee' as const, attacker: rear.id, target: target.id, weapon: 0 };
  assert.throws(() => applyAction(state, [], 1, attack));
  const armed = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(armed.scores?.[1]?.cp, 0);
  assert.equal(applyAction(armed, [], 1, attack).state.pending?.type, 'shot');
  assert.throws(() => applyAction(armed, [], 1, { ...attack, target: unengaged.id }));
});

test('Skulls for the Skull Throne! opens after a qualifying Fight kill and adds a third Blessing', () => {
  const rule = 'Skulls for the Skull Throne!';
  const state = lethalFixture('Berzerker Warband', ['WORLD EATERS', 'KHORNE BERZERKERS']);
  const [attacker, defender] = state.models!;
  state.phase = 4;
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  state.charges = { '1-0': { phase: '1:1:3', moved: true, successful: true, dice: [4, 4] } };
  state.armies![1]![0].models[0].weapons![0].range = null;
  state.armies![2]![0].models[0].keywords = defender.keywords = ['MONSTER'];
  state.armies![2]![0].models[0].save = 7;
  defender.position = { x: 21, y: 20 };
  defender.wounds = 1;
  state.khorneBlessings = { 1: { round: 1, active: ['Unbridled Bloodlust', 'Total Carnage'], dice: [], finished: true } };
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, use), /Skulls for the Skull Throne/);
  const pending = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const offered = withEvaluationSeed(1513, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(offered.models?.find(model => model.id === defender.id)?.wounds, 0);
  assert.ok(rosterStratagemTargets({ ...offered, skullThroneBlessing: { owner: 1, unit: '1-0' } }, 1, rule, true).length);
  assert.deepEqual(offered.skullThroneBlessing, { owner: 1, unit: '1-0' });
  const rolled = withRecordedMatchRandom(Array(8).fill(6), () => applyAction(offered, [], 1, use)).state;
  assert.equal(rolled.scores?.[1]?.cp, 0);
  const chosen = applyAction(rolled, [], 1, { type: 'chooseKhorneBlessing', choice: { name: 'Decapitating Strikes', value: 6, count: 2 } }).state;
  assert.equal(chosen.skullThroneBlessing, undefined);
  assert.deepEqual(chosen.khorneBlessings?.[1]?.active, ['Unbridled Bloodlust', 'Total Carnage', 'Decapitating Strikes']);
  assert.ok(snapshot.safeParse(chosen).success);
});

test('Drawn to the Slaughter creates a new full-strength Jakhals unit in Strategic Reserves', () => {
  const state = lethalFixture('Cult of Blood', ['WORLD EATERS', 'JAKHALS'], 'Jakhals');
  state.scores![1]!.cp = 2;
  state.active = 2;
  state.setup = { sideWinner: 2, defender: 2, ready: [1, 2] };
  const [defender, attacker] = state.models!;
  state.armies![1]![0].models[0].save = 7;
  defender.wounds = 1;
  const use = { type: 'useDrawnToTheSlaughter' as const, unit: '1-0' };
  assert.throws(() => applyAction(state, [], 1, use), /Drawn to the Slaughter/);
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const killed = withRecordedMatchRandom(Array(8).fill(6), () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const used = applyAction(killed, [], 1, use).state;
  const replacement = used.models!.find(model => model.id === '1-1-0-0')!;
  assert.equal(used.scores?.[1]?.cp, 0);
  assert.equal(used.models?.find(model => model.id === defender.id)?.wounds, 0);
  assert.equal(replacement.wounds, defender.maxWounds);
  assert.equal(replacement.position, null);
  assert.equal(boardModelProfile(used, replacement)?.weapons?.[0].name, 'Rifle');
  assert.deepEqual(used.setup?.formations?.[1].reserves, [1]);
  assert.deepEqual(used.setup?.formations?.[1].deepStrike, []);
  assert.throws(() => applyAction(used, [], 1, use), /Drawn to the Slaughter/);
});

test('Daemontide only restores chosen Blood Legions model types within six inches', () => {
  const state = lethalFixture('Khorne Daemonkin', ['WORLD EATERS']);
  state.phase = 0;
  state.armies![1]!.push({ name: 'Flesh Hounds', models: [{ ...shooter, keywords: ['BLOOD LEGIONS', 'BEAST'], count: 3 }] });
  const source = state.models![0];
  const living = { ...source, id: '1-1-0-0', unit: 'Flesh Hounds', keywords: ['BLOOD LEGIONS', 'BEAST'], position: { x: 24, y: 20 } };
  const firstLoss = { ...living, id: '1-1-0-1', wounds: 0, position: null };
  const secondLoss = { ...firstLoss, id: '1-1-0-2' };
  state.models!.push(living, firstLoss, secondLoss);
  const use = { type: 'useDaemontide' as const, source: '1-0', unit: '1-1', kind: 'BEAST' as const };
  assert.throws(() => applyAction(state, [], 1, { ...use, kind: 'INFANTRY' }), /Daemontide/);
  const distant = structuredClone(state);
  distant.models!.find(model => model.id === living.id)!.position = { x: 28, y: 20 };
  assert.throws(() => applyAction(distant, [], 1, use), /Daemontide/);
  const offered = withRecordedMatchRandom([2], () => applyAction(state, [], 1, use)).state;
  assert.equal(offered.scores?.[1]?.cp, 0);
  assert.equal(offered.reanimation?.queue[0]?.remaining, 1);
  const resolved = applyAction(offered, [], 1, { type: 'resolveReanimation', unit: '1-1',
    target: firstLoss.id, position: { x: 24, y: 21.2 } }).state;
  assert.equal(resolved.models?.find(model => model.id === firstLoss.id)?.wounds, living.maxWounds);
  assert.equal(resolved.models?.find(model => model.id === secondLoss.id)?.wounds, 0);
});

test('Bloody Vengeance grants next-turn hit rerolls only against the unit that destroyed its target', () => {
  const state = lethalFixture('Cult of Blood', ['WORLD EATERS', 'MONSTER'], 'Daemon Prince');
  state.active = 2;
  const [victim, killer] = state.models!;
  state.armies![1]![0].models[0].save = 7;
  victim.wounds = 1;
  const avenger = { ...victim, id: '1-1-0-0', unit: 'Jakhals', position: { x: 20, y: 26 }, wounds: 2,
    keywords: ['WORLD EATERS', 'JAKHALS'] };
  state.armies![1]!.push({ name: avenger.unit, models: [{ ...shooter, keywords: avenger.keywords }] });
  state.models!.push(avenger);
  const other = { ...killer, id: '2-1-0-0', position: { x: 30, y: 26 } };
  state.armies![2]!.push({ name: 'Other', models: [structuredClone(enemy)] });
  state.models!.push(other);
  const use = { type: 'useBloodyVengeance' as const, unit: '1-0' };
  assert.throws(() => applyAction(state, [], 1, use), /Bloody Vengeance/);
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: killer.id, target: victim.id, weapon: 0 }).state;
  const killed = withEvaluationSeed(1550, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const ready = applyAction(killed, [], 1, use).state;
  assert.equal(ready.scores?.[1]?.cp, 0);
  assert.deepEqual(ready.bloodyVengeancePrey?.[1], ['2-0']);
  const pool = (target: string) => {
    const reply = applyAction({ ...ready, active: 1, round: 2 }, [], 1,
      { type: 'proposeShot', attacker: avenger.id, target, weapon: 0 }).state;
    return withRecordedMatchRandom([1, 6, 6, 1], () => applyAction(reply, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  };
  assert.equal(pool(killer.id)?.hitRerolls?.[0]?.source, 'Bloody Vengeance');
  assert.deepEqual(pool(other.id)?.hitRerolls, []);
});

for (const [rule, detachment, faction, transportMode] of [
  ['Endless Pursuit of Violence', 'Goretrack Onslaught', 'WORLD EATERS', { endlessPursuit: true }],
  ['Duty is Never Done', 'Gauntlet Task Force', 'ADEPTUS ASTARTES', { dutyIsNeverDone: true }],
  ['Keep It Runnin’', 'Blitz Brigade', 'ORKS', { keepItRunnin: true }],
  ['Skyborne Sanctuary', 'Warhost', 'ASURYANI', { skyborne: true }],
  ['Skyborne Sanctuary', 'Aspect Host', 'ASURYANI', { skyborne: true }],
  ['New Horizons', 'Mercenary Oathband', 'LEAGUES OF VOTANN', { newHorizons: true }],
] as const) test(rule + ' embarks the whole unit within six inches at the end of Fight', () => {
  const state = lethalFixture(detachment, [faction, 'INFANTRY'], 'Infantry');
  state.phase = 4;
  const infantry = state.models![0];
  const carrier = { ...infantry, id: '1-1-0-0', unit: 'Rhino', position: { x: 25, y: 20 },
    keywords: [faction, 'TRANSPORT', 'VEHICLE'] };
  state.armies![1]!.push({ name: 'Rhino', models: [{ ...shooter, keywords: carrier.keywords,
    transport: { capacity: 6, accepts: [faction] } }] });
  state.models!.push(carrier);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  const embark = { type: 'embarkUnit' as const, id: infantry.id, transport: carrier.id, ...transportMode };
  const error = new RegExp(rule);
  assert.throws(() => applyAction(state, [], 1, embark), error);
  state.pending = { type: 'transition', approvals: [2], reaction: null };
  if (rule === 'New Horizons') {
    assert.throws(() => applyAction(state, [], 1, embark), error);
    state.active = 2;
  } else if (rule !== 'Endless Pursuit of Violence') {
    assert.throws(() => applyAction(state, [], 1, embark), error);
    state.fighting = { phase: movementPhaseKey(state), eligible: ['1-0'], used: [] };
    state.models![1].position = { x: 21, y: 20 };
    assert.throws(() => applyAction(state, [], 1, embark), error);
    state.models![1].position = { x: 32, y: 20 };
  }
  carrier.position = { x: 26.2, y: 20 };
  assert.throws(() => applyAction(state, [], 1, embark), error);
  carrier.position = { x: 25, y: 20 };
  const boarded = applyAction(state, [], 1, embark).state;
  assert.equal(boarded.scores?.[1]?.cp, 0);
  assert.equal(boarded.models?.[0].position, null);
  assert.deepEqual(boarded.setup?.formations?.[1].passengers, [{ unit: 0, transport: carrier.id }]);
  assert.deepEqual(boarded.pending, { type: 'transition', approvals: [], reaction: null });
});

test('Gauntlet Aggressive Disembarkation changes how the setup distance is measured without changing its reach or engagement rules', () => {
  const detachment = 'Gauntlet Task Force';
  const faction = 'ADEPTUS ASTARTES';
  const state = lethalFixture(detachment, [faction, 'INFANTRY']);
  state.phase = 1;
  const [passenger, opponent] = state.models!;
  passenger.position = null;
  opponent.position = { x: 33, y: 20 };
  const carrier = { ...passenger, id: '1-1-0-0', unit: 'Rhino', position: { x: 20, y: 20 },
    keywords: [faction, 'TRANSPORT', 'VEHICLE'] };
  state.armies![1]!.push({ name: 'Rhino', models: [{ ...shooter, keywords: carrier.keywords,
    transport: { capacity: 6, accepts: [faction] } }] });
  state.models!.push(carrier);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [{ unit: 0, transport: carrier.id }] }, 2: { reserves: [], passengers: [] },
  } };
  const arrive = { type: 'arriveUnit' as const, id: passenger.id, placements: [{ id: passenger.id, position: { x: 23.75, y: 20 } }] };
  assert.throws(() => applyAction(state, [], 1, arrive), /дистанцию высадки/);
  assert.throws(() => applyAction(state, [], 1, { ...arrive, mode: 'aggressive',
    placements: [{ id: passenger.id, position: { x: 24.5, y: 20 } }] }), /дистанцию высадки/);
  const landed = applyAction(state, [], 1, { ...arrive, mode: 'aggressive' }).state;
  assert.equal(landed.scores?.[1]?.cp, 0);
  assert.equal(landed.arrivals?.['1-0']?.rapid, false);
  assert.equal(landed.arrivals?.['1-0']?.combat, undefined);
  assert.equal(landed.stratagemTargetsUsed?.['1-0'], movementPhaseKey(state));
  assert.equal(landed.stratagemTargetsUsed?.['1-1'], undefined);
  opponent.position = { x: 25, y: 20 };
  assert.throws(() => applyAction(state, [], 1, { ...arrive, mode: 'aggressive' }), /в зоне боя/);
});

test('Aggressive Disembarkation lets passengers of an unmoved Rhino set up engaged within six inches', () => {
  const state = lethalFixture('Goretrack Onslaught', ['WORLD EATERS', 'INFANTRY'], 'Berzerkers');
  state.phase = 1;
  const [passenger, enemy] = state.models!;
  passenger.position = null;
  enemy.position = { x: 26, y: 20 };
  const carrier = { ...passenger, id: '1-1-0-0', unit: 'Rhino', position: { x: 20, y: 20 },
    keywords: ['WORLD EATERS', 'RHINO', 'TRANSPORT', 'VEHICLE'] };
  state.armies![1]!.push({ name: 'Rhino', models: [{ ...shooter, keywords: carrier.keywords,
    transport: { capacity: 6, accepts: ['WORLD EATERS'] } }] });
  state.models!.push(carrier);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [{ unit: 0, transport: carrier.id }] }, 2: { reserves: [], passengers: [] },
  } };
  const arrive = { type: 'arriveUnit' as const, id: passenger.id, placements: [{ id: passenger.id, position: { x: 24.7, y: 20 } }] };
  assert.throws(() => applyAction(state, [], 1, arrive), /высадк/);
  const moved = structuredClone(state);
  moved.models!.find(model => model.id === carrier.id)!.movementUsed = { phase: '1:1:1', distance: 1 };
  assert.throws(() => applyAction(moved, [], 1, { ...arrive, mode: 'aggressive' }), /Aggressive Disembarkation/);
  const landed = applyAction(state, [], 1, { ...arrive, mode: 'aggressive' }).state;
  assert.deepEqual(landed.models?.find(model => model.id === passenger.id)?.position, { x: 24.7, y: 20 });
  assert.equal(landed.models?.find(model => model.id === passenger.id)?.battleShocked, undefined);
  assert.equal(landed.scores?.[1]?.cp, 0);
});

for (const { rule, faction, detachment, cost, payer } of [
  { rule: 'Burning Vengeance', faction: 'ADEPTUS ASTARTES', detachment: "Forgefather's Seekers", cost: 1, payer: '1-1' },
  { rule: 'Blazing Ire', faction: 'ADEPTA SORORITAS', detachment: 'Bringers of Flame', cost: 2, payer: '1-0' },
] as const) test(rule + ' selects one embarked unit and provides normal shooting only at the original attacker', () => {
  const state = lethalFixture(detachment, [faction, 'TRANSPORT', 'VEHICLE'], 'Rhino');
  state.scores![1]!.cp = cost;
  state.active = 2;
  const [carrier, attacker] = state.models!;
  for (const index of [1, 2]) {
    const keywords = [faction, 'INFANTRY'];
    state.armies![1]!.push({ name: 'Passenger ' + index, models: [{ ...shooter, keywords }] });
    state.models!.push({ ...carrier, id: '1-' + index + '-0-0', unit: 'Passenger ' + index, keywords, position: null });
  }
  state.setup = { sideWinner: 2, defender: 2, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [1, 2].map(unit => ({ unit, transport: carrier.id })) }, 2: { reserves: [], passengers: [] },
  } };
  state.armies![2]!.push({ name: 'Other enemy', models: [shooter] });
  state.models!.push({ ...attacker, id: '2-1-0-0', position: { x: 30, y: 23 } });
  const attack = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: carrier.id, weapon: 0 }).state;
  const offered = withRecordedMatchRandom([1], () => applyAction(attack, [], 1, { type: 'approve' })).state;
  assert.equal(offered.proximityMove?.options[0].rule, rule);
  const pay = { type: 'acceptProximityMove' as const, unit: '1-0', reactionRule: rule, passenger: '1-1' };
  assert.throws(() => applyAction(offered, [], 1, { ...pay, passenger: '1-3' }), new RegExp(rule));
  const staged = applyAction(offered, [], 1, pay).state;
  assert.equal(staged.scores?.[1]?.cp, 0);
  assert.equal(staged.stratagemTargetsUsed?.[payer], movementPhaseKey(state));
  assert.equal(staged.stratagemTargetsUsed?.[payer === '1-0' ? '1-1' : '1-0'], undefined);
  const arrive = (id: string) => ({ type: 'arriveUnit' as const, id, placements: [{ id, position: { x: 22, y: 20 } }] });
  assert.throws(() => applyAction(staged, [], 1, arrive('1-2-0-0')));
  const landed = applyAction(staged, [], 1, arrive('1-1-0-0')).state;
  assert.equal(activeProximityShot(landed, 1)?.target, '2-0');
  assert.equal(activeProximityShot(landed, 1)?.unit, '1-1');
  const reply = { type: 'proposeShot' as const, attacker: '1-1-0-0', target: attacker.id, weapon: 0 };
  assert.throws(() => applyAction(landed, [], 1, { ...reply, target: '2-1-0-0' }));
  const pending = applyAction(landed, [], 1, reply).state;
  const report = withRecordedMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot;
  assert.equal(report?.dicePools?.[0]?.hit.threshold, 3);
});

test('Fury Unleashed disembarks only one Berzerker unit and queues its D6+2 Surge after a shot hits', () => {
  const state = lethalFixture('Goretrack Onslaught', ['WORLD EATERS', 'RHINO', 'TRANSPORT', 'VEHICLE'], 'Rhino');
  state.active = 2;
  const [carrier, enemy] = state.models!;
  const units = [['Berzerkers', 'KHORNE BERZERKERS'], ['Second Berzerkers', 'KHORNE BERZERKERS'], ['Other', 'JAKHALS']];
  for (const [index, [name, keyword]] of units.entries()) {
    const keywords = ['WORLD EATERS', 'INFANTRY', keyword];
    state.armies![1]!.push({ name, models: [{ ...shooter, keywords }] });
    state.models!.push({ ...carrier, id: '1-' + (index + 1) + '-0-0', unit: name, keywords, position: null });
  }
  state.setup = { sideWinner: 2, defender: 2, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [1, 2, 3].map(unit => ({ unit, transport: carrier.id })) },
    2: { reserves: [], passengers: [] },
  } };
  const shot = applyAction(state, [], 2, { type: 'proposeShot', attacker: enemy.id, target: carrier.id, weapon: 0 }).state;
  const approve = (dice: number[]) => withRecordedMatchRandom(dice, () => applyAction(shot, [], 1, { type: 'approve' })).state;
  assert.equal(approve([1]).proximityMove, undefined);
  const hit = approve([6, 1]);
  assert.ok(hit.proximityMove?.options[0].reactionRules?.includes('Fury Unleashed'));
  const paid = applyAction(hit, [], 1, { type: 'acceptProximityMove', unit: '1-0', reactionRule: 'Fury Unleashed' }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  const arrive = (id: string) => ({ type: 'arriveUnit' as const, id, placements: [{ id, position: { x: 22, y: 20 } }] });
  assert.throws(() => applyAction(paid, [], 1, arrive('1-3-0-0')));
  const landed = applyAction(paid, [], 1, arrive('1-1-0-0')).state;
  assert.equal(landed.arrivals?.['1-1']?.transport, carrier.id);
  assert.ok(landed.models?.find(model => model.id === '1-1-0-0')?.position);
  assert.ok(landed.models?.filter(model => /^1-[23]-/.test(model.id)).every(model => model.position === null));
  assert.equal(landed.proximityMove?.options[0].rule, 'Fury Unleashed Surge');
  const surge = withRecordedMatchRandom([4], () => applyAction(landed, [], 1, { type: 'acceptProximityMove',
    unit: '1-1', reactionRule: 'Fury Unleashed Surge', surgeTarget: '2-0' })).state;
  assert.equal(surge.proximityMove?.options[0].limit, 6);
});

test('Brazen Idol overrides one monster aura until the next friendly Command and spends only once per battle', () => {
  const state = lethalFixture('Cult of Blood', ['WORLD EATERS', 'JAKHALS'], 'Jakhals');
  state.phase = 0;
  state.phaseOpening = '1:1:0';
  state.scores![1]!.cp = 4;
  const cultist = state.models![0];
  const prince = { ...cultist, id: '1-1-0-0', unit: 'Daemon Prince', position: { x: 25, y: 20 },
    keywords: ['WORLD EATERS', 'MONSTER'] };
  state.armies![1]!.push({ name: prince.unit, models: [{ ...shooter, keywords: prince.keywords }] });
  state.models!.push(prince);
  const chosen = applyAction(state, [], 1, { type: 'selectKhorneIdol', idol: 'Idol of Burning Wrath' }).state;
  assert.ok(boardModelProfile(chosen, cultist)?.keywords.includes('BATTLELINE'));
  assert.equal(movementCharacteristic(chosen, cultist), cultist.movement + 1);
  assert.equal(datasheetMovementRollBonus(chosen, cultist.id), 1);
  const overridden = applyAction(chosen, [], 1, { type: 'selectKhorneIdol', id: prince.id, idol: 'Idol of Blessed Blood' }).state;
  assert.equal(overridden.scores?.[1]?.cp, 2);
  assert.equal(khorneIdolAura(overridden, cultist, 'Idol of Burning Wrath'), false);
  assert.equal(phaseDefenceSave(overridden, cultist.id, cultist), 4);
  assert.equal(phaseDefenceSave({ ...overridden, round: 2 }, cultist.id, cultist), undefined);
  assert.ok(!khorneIdolOptions({ ...overridden, round: 2, phaseOpening: '2:1:0' }, 1).includes('Idol of Burning Wrath'));
  assert.throws(() => applyAction({ ...overridden, round: 2 }, [], 1,
    { type: 'selectKhorneIdol', id: prince.id, idol: 'Idol of Infinite Rage' }), /Brazen Idol/);
});

test('A Worthy Skull adds D3 Blood Tithe after a melee monster kill and allows a blessing immediately', () => {
  const state = lethalFixture('Khorne Daemonkin', ['WORLD EATERS']);
  const [attacker, victim] = state.models!;
  state.phase = 4;
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  state.charges = { '1-0': { phase: '1:1:3', moved: true, successful: true, dice: [4, 4] } };
  state.armies![1]![0].models[0].weapons![0].range = null;
  state.armies![2]![0].models[0].keywords = victim.keywords = ['MONSTER'];
  state.armies![2]![0].models[0].save = 7;
  victim.position = { x: 21, y: 20 };
  victim.wounds = 1;
  const rule = 'A Worthy Skull';
  const pending = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: attacker.id, target: victim.id, weapon: 0 }).state;
  const offered = withEvaluationSeed(22509, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(offered.worthySkullOffer?.unit, '1-0');
  assert.equal(offered.bloodTithe?.[1]?.points, 1);
  const paid = withRecordedMatchRandom([4], () => applyAction(offered, [], 1,
    { type: 'useBloodTitheStratagem', rule, source: '1-0' })).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.bloodTithe?.[1]?.points, 3);
  const awarded = applyAction(paid, [], 1, { type: 'chooseBloodTithe', blessing: 'Enraged Abjuration' }).state;
  assert.equal(awarded.worthySkullOffer, undefined);
  assert.equal(awarded.bloodTithe?.[1]?.points, 1);
  assert.equal(bloodTitheActive(awarded, 1, 'Enraged Abjuration'), true);
  assert.equal(feelNoPainThreshold(awarded, attacker, true), 5);
});

for (const boon of [false, true]) test('Blessing of Burning Blood grants the attacked World Eaters unit ' + (boon ? '4+' : '5+'), () => {
  const state = lethalFixture('Khorne Daemonkin', ['WORLD EATERS', 'INFANTRY']);
  state.active = 2;
  const [target, enemy] = state.models!;
  const blood = { ...target, id: '1-1-0-0', unit: 'Bloodletters', keywords: ['BLOOD LEGIONS'], position: { x: 24, y: 21 } };
  state.models!.push(blood);
  state.armies![1]!.push({ name: blood.unit, models: [{ ...shooter, keywords: blood.keywords }] });
  const setup = { ...state, bloodTithe: { 1: { points: 0, active: boon ? ['Boon of Blood' as const] : [] } } };
  const declared = applyAction(setup, [], 2, { type: 'proposeShot', attacker: enemy.id, target: target.id, weapon: 0 }).state;
  const used = applyAction(declared, [], 1, { type: 'useBloodTitheStratagem', rule: 'Blessing of Burning Blood',
    source: '1-1', target: '1-0' }).state;
  assert.equal(used.scores?.[1]?.cp, 0);
  assert.equal(phaseDefenceSave(used, target.id, target), boon ? 4 : 5);
  assert.equal(phaseDefenceSave({ ...used, phase: 3 }, target.id, target), undefined);
  assert.ok(snapshot.safeParse(used).success);
});

test('Daemonic Fury grants Lance and adds Twin-linked through active Daemonic Rage', () => {
  const state = lethalFixture('Khorne Daemonkin', ['WORLD EATERS', 'INFANTRY']);
  state.phase = 4;
  state.phaseOpening = '1:1:4';
  const target = state.models![0];
  const blood = { ...target, id: '1-1-0-0', unit: 'Bloodletters', keywords: ['BLOOD LEGIONS'], position: { x: 24, y: 21 } };
  state.models!.push(blood);
  state.armies![1]!.push({ name: blood.unit, models: [{ ...shooter, keywords: blood.keywords }] });
  state.bloodTithe = { 1: { points: 0, active: ['Daemonic Rage'] } };
  const used = applyAction(state, [], 1, { type: 'useBloodTitheStratagem', rule: 'Daemonic Fury', source: '1-1', target: '1-0' }).state;
  assert.equal(used.scores?.[1]?.cp, 0);
  assert.deepEqual(daemonicFuryMelee(used, target), { lance: true, twinLinked: true });
  assert.deepEqual(daemonicFuryMelee(used, blood), { lance: true, twinLinked: false });
  assert.deepEqual(daemonicFuryMelee({ ...used, active: 2 }, target), { lance: false, twinLinked: false });
});

test('Summoned by Slaughter uses the final casualty as an immediate Bloodletters reserve origin', () => {
  const state = lethalFixture('Khorne Daemonkin', ['WORLD EATERS'], 'Prince');
  state.round = 2;
  state.active = 2;
  const [victim, enemy] = state.models!;
  victim.wounds = 1;
  victim.position = { x: 29, y: 20 };
  enemy.position = { x: 20, y: 20 };
  state.armies![1]![0].models[0].save = 7;
  const bloodletters = { ...victim, id: '1-1-0-0', unit: 'Bloodletters', wounds: 2, position: null, keywords: ['BLOOD LETTERS', 'BLOODLETTERS'] };
  state.armies![1]!.push({ name: bloodletters.unit, models: [{ ...shooter, keywords: bloodletters.keywords }] });
  state.models!.push(bloodletters);
  state.setup = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [1], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: enemy.id, target: victim.id, weapon: 0 }).state;
  const killed = withEvaluationSeed(22509, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const arrive = (x: number) => ({ type: 'arriveUnit' as const, id: bloodletters.id, placements: [{ id: bloodletters.id, position: { x, y: 20 } }],
    summonedSlaughter: { origin: victim.id } });
  assert.throws(() => applyAction(killed, [], 1, arrive(25)), /Summoned by Slaughter/);
  assert.throws(() => applyAction(killed, [], 1, arrive(40)), /Summoned by Slaughter/);
  assert.throws(() => applyAction({ ...killed, round: 1, startingReserves: ['1-1'],
    summonedSlaughterWindow: { ...killed.summonedSlaughterWindow!, phase: '1:2:2' } }, [], 1, arrive(30)), /Summoned by Slaughter/);
  const summoned = applyAction(killed, [], 1, arrive(30)).state;
  assert.equal(summoned.scores?.[1]?.cp, 0);
  assert.equal(summoned.models?.find(model => model.id === victim.id)?.position, null);
  assert.equal(summoned.arrivals?.['1-1']?.method, 'reserve');
  assert.equal(summoned.detachmentStratagemUses?.['1:Summoned by Slaughter'], 'round:2');
});

for (const rule of ['Hasty Extraction', 'Move Out', 'Combat Embarkation'] as const) test(rule + ' embarks a legal unit into a partially occupied carrier', () => {
  const tau = rule === 'Combat Embarkation';
  const faction = tau ? 'T’AU EMPIRE' : 'ASTRA MILITARUM';
  const state = lethalFixture(tau ? 'Kauyon' : 'Mechanised Assault', [faction, 'INFANTRY'], tau ? 'Pathfinders' : 'Cadians');
  state.active = 2;
  state.phase = rule === 'Move Out' ? 4 : 3;
  const [unit, enemy] = state.models!;
  const carrier = { ...unit, id: '1-1-0-0', unit: tau ? 'Devilfish' : 'Chimera', keywords: [faction, 'TRANSPORT', 'VEHICLE'],
    position: { x: 20, y: 22 } };
  const passenger = { ...unit, id: '1-2-0-0', unit: 'Existing passenger', position: null };
  state.armies![1]!.push({ name: carrier.unit, models: [{ ...shooter, keywords: carrier.keywords,
    transport: { capacity: 2, accepts: [faction] } }] }, { name: passenger.unit, models: [{ ...shooter, keywords: passenger.keywords! }] });
  state.models!.push(carrier, passenger);
  state.setup = { sideWinner: 2, defender: 2, ready: [1, 2], formations: {
    1: { reserves: [], passengers: [{ unit: 2, transport: carrier.id }] }, 2: { reserves: [], passengers: [] },
  } };
  if (rule !== 'Move Out') {
    state.charges = { '2-0': { phase: '1:2:3', successful: true, moved: false, dice: [6, 6] } };
    const targeted = applyAction(state, [], 2, { type: 'chooseChargeTargets', id: enemy.id, targets: ['1-0'] }).state;
    assert.equal(targeted.combatEmbarkation?.options[0]?.rule, rule);
    const boarded = applyAction(targeted, [], 1, { type: 'resolveCombatEmbarkation', transport: carrier.id, unit: '1-0' }).state;
    assert.equal(boarded.combatEmbarkation?.changed, true);
    assert.deepEqual(boarded.charges?.['2-0']?.targets, []);
    assert.equal(boarded.scores?.[1]?.cp, 0);
    assert.equal(boarded.models?.find(model => model.id === unit.id)?.position, null);
  } else {
    const action = { type: 'useMoveOut' as const, transport: carrier.id, unit: '1-0' };
    assert.throws(() => applyAction(state, [], 1, action), /Move Out/);
    state.pending = { type: 'transition', endTurn: true, approvals: [2], reaction: null };
    const boarded = applyAction(state, [], 1, action).state;
    assert.equal(boarded.scores?.[1]?.cp, 0);
    assert.equal(boarded.models?.find(model => model.id === unit.id)?.position, null);
    assert.deepEqual(boarded.setup?.formations?.[1].passengers.map(entry => entry.unit), [2, 0]);
  }
});

for (const rule of ['Burst of Speed', 'Rapid Dispersal'] as const) test(rule + ' grants one D6 Normal move only in its printed window', () => {
  const card = attackBoostStratagems[rule];
  const state = lethalFixture(card.detachment, ['ASTRA MILITARUM', 'INFANTRY']);
  const source = state.models![0];
  state.phase = 1;
  const action = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
  if (rule === 'Burst of Speed') {
    state.pending = { type: 'transition', approvals: [2], reaction: null };
    assert.throws(() => applyAction(state, [], 1, action), /Burst of Speed/);
    source.movementUsed = { phase: '1:1:1', distance: 1 };
    assert.throws(() => applyAction({ ...state, arrivals: { '1-0': { method: 'reserve', phase: 1, round: 1, active: 1 } } }, [], 1, action), /Burst of Speed/);
  } else {
    state.arrivals = { '1-0': { method: 'transport', phase: 1, round: 1, active: 1, rapid: true } };
  }
  const used = withRecordedMatchRandom([4], () => applyAction(state, [], 1, action)).state;
  assert.equal(used.scores?.[1]?.cp, 0);
  assert.equal(used.proximityMove?.options[0]?.limit, 4);
  const finish = (y: number) => ({ type: 'finishProximityMove' as const, unit: '1-0', moves: [{ id: source.id, position: { x: 20, y } }] });
  assert.throws(() => applyAction(used, [], 1, finish(25)));
  assert.equal(applyAction(used, [], 1, finish(23)).state.models?.[0].position?.y, 23);
});

test('Execution Order grants Precision against the selected Character unit until the next own Command', () => {
  const state = lethalFixture('Ordo Hereticus, Purgation Force', ['ADEPTUS ARBITES']);
  state.phase = 0;
  state.scores![1]!.cp = 2;
  const [source, target] = state.models!;
  target.keywords = ['CHARACTER'];
  state.armies![2]![0].models[0].keywords = ['CHARACTER'];
  const other = { ...target, id: '2-1-0-0', keywords: ['INFANTRY'], position: { x: 25, y: 21 } };
  state.armies![2]!.push({ name: 'Other target', models: [{ ...enemy, keywords: ['INFANTRY'] }] });
  state.models!.push(other);
  const use = { type: 'useRosterStratagem' as const, rule: 'Execution Order' as const, units: ['1-0'], enemyTarget: '2-0' };
  assert.throws(() => applyAction(state, [], 1, { ...use, enemyTarget: '2-1' }), /Execution Order/);
  const armed = applyAction(state, [], 1, use).state;
  assert.equal(armed.scores?.[1]?.cp, 0);
  assert.equal(attackBoostWeaponGrant({ ...armed, phase: 2 }, source, false, [target])?.precision, true);
  assert.equal(attackBoostWeaponGrant({ ...armed, phase: 4, active: 2 }, source, true, [target])?.precision, true);
  assert.equal(attackBoostWeaponGrant({ ...armed, phase: 2 }, source, false, [other])?.precision, undefined);
  assert.equal(attackBoostWeaponGrant({ ...armed, phase: 2, round: 2 }, source, false, [target])?.precision, undefined);
});

for (const rule of ['Incessant Violence', 'Trophy Hunter', 'Moment of Glory'] as const) {
  test(rule + ' extends Consolidation to six inches without changing the three-inch target range', () => {
    const card = attackBoostStratagems[rule];
    const state = lethalFixture(card.detachment, [...card.keywords]);
    const [source, target] = state.models!;
    target.position = { x: 27, y: 20 };
    state.phase = 4;
    state.fighting = { phase: '1:1:4', eligible: ['1-0', '2-0'], used: ['1-0', '2-0'] };
    const action = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
    assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
    state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    const activated = applyAction(state, [], 1, action).state;
    assert.equal(activated.scores?.[1]?.cp, 0);
    assert.equal(fightMoveDistance(activated, source), 6);
    assert.match(pileInAssessment(activated, [source], [{ ...source, position: { x: 22, y: 20 } }], ['2-0'], true).error!, new RegExp(rule));
    assert.match(pileInAssessment(activated, [source], [{ ...source, position: { x: 25.5, y: 20 } }], ['2-0'], true).error!, /доступную точку консолидации/);
    const closeEnemy = activated.models![1];
    closeEnemy.position!.x -= baseDistance(source, closeEnemy) - 3;
    assert.equal(pileInAssessment(activated, [source], [{ ...source, position: { x: 22.5, y: 20 } }], ['2-0'], true).error, undefined);
    closeEnemy.position!.x += 0.05;
    assert.match(pileInAssessment(activated, [source], [{ ...source, position: { x: 22.5, y: 20 } }], ['2-0'], true).error!, /доступную точку консолидации/);
  });
}

test('Establish Supremacy lets Entrenched Infantry Consolidate out of engagement to an objective', () => {
  const rule = 'Establish Supremacy';
  const state = lethalFixture('Ceramite Sentinels', ['ADEPTUS ASTARTES', 'INFANTRY']);
  const [source, target] = state.models!;
  target.position = { x: 21, y: 20 };
  state.phase = 4;
  state.fighting = { phase: '1:1:4', eligible: ['1-0', '2-0'], used: ['1-0', '2-0'] };
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const area = [{ x: 18, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 22 }, { x: 18, y: 22 }];
  state.layout = { id: 'zone', name: 'Zone', terrain: [], objectives: [{ name: 'Marker', marker: { x: 16, y: 20 } }] };
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
  state.layout.terrainAreas = [area];
  assert.deepEqual(consolidationObjectives(state, [source]), []);
  const used = applyAction(state, [], 1, action).state;
  assert.equal(used.scores?.[1]?.cp, 0);
  assert.deepEqual(consolidationObjectives(used, [source]).map(entry => entry.index), [0]);
  const move = [{ ...source, position: { x: 17, y: 20 } }];
  assert.equal(pileInAssessment(used, [source], move, undefined, true, 0).error, undefined);
  assert.deepEqual([...pileInAssessment(used, [source], move, undefined, true, 0).issues], []);
});

for (const rule of ['Lightning Wrath', 'Devout Push', 'Tactical Focus'] as const) test(rule + ' rolls D3 + 3 for the selected fight movement only', () => {
  const card = attackBoostStratagems[rule];
  const state = lethalFixture(card.detachment, [...card.keywords]);
  const [source, target] = state.models!;
  target.position = { x: 22, y: 20 };
  state.phase = 4;
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [], moved: [] }, consolidate: { passes: [], moved: [] } };
  const action = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  let afterPileIn = state;
  if (card.fightMoveRoll === 'consolidate') assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
  else {
    const activated = withRecordedMatchRandom([4], () => applyAction(state, [], 1, action));
    assert.equal(activated.state.scores?.[1]?.cp, 0);
    assert.equal(fightMoveDistance(activated.state, source), 5);
    assert.ok(activated.label.includes('D3 + 3: 2 + 3'));
    afterPileIn = activated.state;
  }
  const later: Snapshot = { ...afterPileIn, fightMovement: { ...state.fightMovement, pileIn: { passes: [1, 2], moved: [] } },
    fighting: { phase: '1:1:4', eligible: ['1-0', '2-0'], used: ['1-0', '2-0'] } };
  assert.equal(fightMoveDistance(later, source), 3);
  const beforeConsolidation = { ...later, scores: state.scores, detachmentStratagemUses: undefined, stratagemTargetsUsed: undefined };
  if (card.fightMoveRoll !== 'pileIn') {
    const consolidated = withRecordedMatchRandom([6], () => applyAction(beforeConsolidation, [], 1, action)).state;
    assert.equal(fightMoveDistance(consolidated, source), 6);
  } else {
    assert.throws(() => applyAction(beforeConsolidation, [], 1, action), new RegExp(rule));
  }
});

for (const rule of ['Violent Crescendo', 'Hyper-metabolic Vigour', 'Sure of Purpose', 'Pitiless Hunters', 'Unstoppable Force'] as const) {
  test(rule + ' gives six inches in Pile-in and Consolidation if purchased before the unit fights', () => {
    const detachment = rule === 'Pitiless Hunters' ? 'Annihilation Legion' : attackBoostStratagems[rule].detachment;
    const card = attackBoostProfile([detachment], rule)!;
    const state = lethalFixture(detachment, [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? [])]);
    const [source, target] = state.models!;
    state.scores![1]!.cp = card.cost;
    target.position = { x: 22, y: 20 };
    state.phase = 4;
    state.fightMovement = { phase: '1:1:4', pileIn: { passes: [], moved: [] }, consolidate: { passes: [], moved: [] } };
    const action = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
    const alreadyFought: Snapshot = { ...state, fighting: { phase: '1:1:4', eligible: ['1-0'], used: ['1-0'] } };
    assert.throws(() => applyAction(alreadyFought, [], 1, action), new RegExp(rule));
    const activated = applyAction(state, [], 1, action).state;
    assert.equal(activated.scores?.[1]?.cp, 0);
    assert.equal(fightMoveDistance(activated, source), 6);
    assert.equal(fightMoveDistance({ ...activated, round: 2 }, source), 3);
  });
}

test('Gravis Linebreaker Force can use the same Annihilating Force effect in its own detachment', () => {
  const rule = 'Annihilating Force';
  const state = lethalFixture('Gravis Linebreaker Force', ['GRAVIS']);
  const [source, target] = state.models!;
  const selected = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  const activated = applyAction(selected, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(attackBoostWeaponGrant(activated, source, false, [target])?.lethalHits, true);
  assert.equal(activated.scores?.[1]?.cp, 0);
});

test('Flush the Quarry lets only selected nearby War Dogs traverse models and terrain', () => {
  const rule = 'Flush the Quarry';
  const state = lethalFixture('Helhunt Lance', ['CHAOS KNIGHTS', 'TITANIC']);
  state.phase = 1;
  state.phaseOpening = movementPhaseKey(state);
  const [knight, enemy] = state.models!;
  enemy.position = { x: 25, y: 20 };
  const keywords = ['CHAOS KNIGHTS', 'WAR DOG'];
  state.armies![1]!.push(...[1, 2].map(() => ({ name: 'War Dog', models: [{ ...shooter, keywords }] })));
  const close = { ...knight, id: '1-1-0-0', position: { x: 24, y: 20 }, keywords };
  const far = { ...close, id: '1-2-0-0', position: { x: 40, y: 20 } };
  state.models!.push(close, far);
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'], beneficiaries: ['1-1'] } satisfies Parameters<typeof applyAction>[3];
  assert.throws(() => applyAction(state, [], 1, { ...action, beneficiaries: ['1-2'] }));
  const paid = applyAction(state, [], 1, action).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(unrestrictedModelMovement(paid, close, 'move')?.rule, rule);
  assert.equal(terrainBypassMode(unrestrictedModelMovement(paid, close, 'move')), 'horizontal');
  assert.equal(fallBackOptions(paid, 1, close.id)?.passHazards, rule);
  assert.equal(unrestrictedModelMovement(paid, far, 'move'), undefined);
  assert.equal(unrestrictedModelMovement(paid, knight, 'move'), undefined);
});

for (const rule of ['Merciless Fusillade', 'Hungry for Combat'] as const) test(rule + ' targets only an enemy shared by the selected Knights', () => {
  const hungry = rule === 'Hungry for Combat';
  const state = lethalFixture(hungry ? 'Houndpack Lance' : 'Helhunt Lance', ['CHAOS KNIGHTS', hungry ? 'WAR DOG' : 'TITANIC']);
  state.phase = hungry ? 4 : 2;
  state.phaseOpening = movementPhaseKey(state);
  const [source, target] = state.models!;
  target.position = { x: hungry ? 21 : 30, y: 20 };
  const keywords = ['CHAOS KNIGHTS', 'WAR DOG'];
  const partner = { ...source, id: '1-1-0-0', position: { x: 21, y: hungry ? 21 : 25 }, keywords };
  const unrelated = { ...target, id: '2-1-0-0', position: { x: hungry ? 22 : 31, y: 20 } };
  state.armies![1]!.push({ name: 'War Dog', models: [{ ...shooter, keywords }] });
  state.armies![2]!.push({ name: 'Other', models: [enemy] });
  state.models!.push(partner, unrelated);
  const action = { type: 'useRosterStratagem', rule, units: ['1-0'], beneficiaries: ['1-1'], enemyTarget: '2-0' } satisfies Parameters<typeof applyAction>[3];
  const distant = structuredClone(state);
  distant.models!.find(model => model.id === partner.id)!.position = { x: 58, y: 42 };
  assert.throws(() => applyAction(distant, [], 1, action));
  const paid = applyAction(state, [], 1, action).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.match(rosterStratagemAttackTargetIssue(paid, partner, [unrelated]) ?? '', new RegExp(rule));
  assert.equal(rosterStratagemAttackTargetIssue(paid, partner, [target]), undefined);
  if (hungry) {
    assert.equal(attackBoostRollEffects(paid, partner, [target], { ...shooter.weapons![0], range: null })?.criticalHit, 5);
  } else {
    assert.equal(attackBoostWeaponGrant(paid, source, false, [target])?.sustainedHits, 1);
    const dead = structuredClone(paid);
    dead.models!.find(model => model.id === target.id)!.wounds = 0;
    assert.equal(rosterStratagemAttackTargetIssue(dead, source, [unrelated]), undefined);
  }
});

test('Crushed Like Vermin follows the actual Normal Move path and only shocks after a casualty', () => {
  const state = lethalFixture('Lords of Dread', ['CHAOS KNIGHTS', 'CHARACTER', 'TITANIC']);
  state.phase = 1;
  state.armies![1]![0].models[0].rules = ['Titanic Strides'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  const [knight, target] = state.models!;
  // An eligible Normal Move must start and finish outside Engagement Range.
  knight.movement = 8;
  state.armies![1]![0].models[0].movement = 8;
  target.position = { x: 24, y: 20 };
  target.keywords = ['INFANTRY'];
  target.wounds = 2;
  state.models!.push({ ...target, id: '2-0-0-1', position: { x: 24, y: 22 }, wounds: target.maxWounds });
  const action = { type: 'reformUnit', id: knight.id, moves: [{ id: knight.id, position: { x: 28, y: 20 } }] } as const;
  const moved = applyAction(state, [], 1, { ...action, moves: [...action.moves] }).state;
  assert.equal(moved.moveImpacts?.[0]?.rule, 'Crushed Like Vermin');
  assert.deepEqual(moved.moveImpacts?.[0]?.targets, ['2-0']);
  const impact = { type: 'resolveMoveImpact', target: '2-0' } as const;
  const injured = withRecordedMatchRandom([4, 1, 1, 1, 1, 1], () => applyAction(moved, [], 1, impact)).state;
  assert.equal(injured.battleShockResults, undefined);
  const casualties = withRecordedMatchRandom([4, 4, 1, 1, 1, 1, 1, 1], () => applyAction(moved, [], 1, impact)).state;
  assert.equal(casualties.scores?.[1]?.cp, 0);
  assert.equal(casualties.models?.find(model => model.id === target.id)?.wounds, 0);
  assert.equal(casualties.battleShockResults?.at(-1)?.rule, 'Crushed Like Vermin');
  assert.equal(casualties.battleShockResults?.at(-1)?.passed, false);
});

test('Vox-Howl tests nearby enemies and lets nearby shocked War Dogs clear it with Leadership', () => {
  const rule = 'Vox-Howl';
  const state = lethalFixture('Houndpack Lance', ['CHAOS KNIGHTS', 'WAR DOG', 'CHARACTER']);
  state.active = 2;
  state.phaseOpening = movementPhaseKey(state);
  state.scores![1]!.cp = 2;
  const [source, target] = state.models!;
  target.position = { x: 24, y: 20 };
  const keywords = ['CHAOS KNIGHTS', 'WAR DOG'];
  state.armies![1]!.push(...[1, 2].map(() => ({ name: 'War Dog', models: [{ ...shooter, keywords }] })));
  state.models!.push({ ...source, id: '1-1-0-0', position: { x: 23, y: 23 }, keywords, battleShocked: true },
    { ...source, id: '1-2-0-0', position: { x: 35, y: 23 }, keywords, battleShocked: true });
  const result = withRecordedMatchRandom([1, 1, 6, 6], () => applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }));
  assert.equal(result.state.scores?.[1]?.cp, 0);
  assert.deepEqual(result.state.models?.map(model => !!model.battleShocked), [false, true, false, true]);
  assert.equal(result.state.battleShockResults?.at(-1)?.rule, rule);
  assert.match(result.label, /Leadership 6 \+ 6/);
});

for (const mode of ['shoot', 'fight'] as const) test('Animalistic Rage can ' + mode + ' at the killer before Deadly Demise', async () => {
  const { currentFightMovement } = await import('@techlab/protocol');
  const state = lethalFixture('Houndpack Lance', ['CHAOS KNIGHTS', 'WAR DOG', 'VEHICLE']);
  const melee = mode === 'fight';
  state.phase = melee ? 4 : 2;
  state.active = 2;
  const [dog, killer] = state.models!;
  const other = { ...killer, id: '2-1-0-0', position: { x: 20, y: melee ? 25 : 30 } };
  state.armies![1]![0].models[0].rules = ['Deadly Demise 3'];
  if (melee) {
    killer.position = { x: 21.5, y: 20 };
    state.armies![1]![0].models[0].weapons![0].range = null;
  }
  state.armies![2]!.push({ name: 'Other', models: [enemy] });
  state.models!.push(other);
  const destroyed = applyAction(state, [], 1, { type: 'setWounds', id: dog.id, wounds: 0 }).state;
  destroyed.manualStratagemCasualties!.models[0].destroyedByUnit = '2-0';
  const paid = applyAction(destroyed, [], 1, { type: 'useAnimalisticRage', id: dog.id, mode }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(paid.deadlyDemise, undefined);
  const attack = { type: 'proposeShot', mode: melee ? 'melee' : undefined, attacker: dog.id, weapon: 0 } as const;
  assert.throws(() => applyAction(paid, [], 1, { ...attack, target: other.id }), /уничтоживший отряд|её вызвал/);
  const proposed = applyAction(paid, [], 1, { ...attack, target: killer.id }).state;
  const after = withRecordedMatchRandom([1], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  if (melee) {
    assert.equal(currentFightMovement(after)?.step, 'consolidate');
    assert.equal(after.deadlyDemise, undefined);
    const moved = applyAction(after, [], 1, { type: 'reformUnit', id: dog.id, fightMove: 'consolidate',
      moves: [{ id: dog.id, position: { x: 20.5, y: 20 } }] }).state;
    assert.deepEqual(currentFightMovement(moved)?.moved, ['1-0']);
    assert.equal(moved.models?.find(model => model.id === dog.id)?.wounds, 0);
    const ended = applyAction(moved, [], 1, { type: 'passFightMovement', step: 'consolidate' }).state;
    assert.deepEqual(ended.deadlyDemise, [dog.id]);
  } else {
    assert.deepEqual(after.deadlyDemise, [dog.id]);
  }
});

for (const rule of terrainStratagemNames.filter(rule => rule !== 'Flush the Quarry' && !attackBoostStratagems[rule].terrain?.modelsOnly))
  test(rule + ' traverses walls without allowing models to stop inside them', () => {
  const card = attackBoostStratagems[rule].terrain!;
  for (const phase of card.phases) {
    const state = lethalFixture(card.detachment, [...card.keywords, ...(card.keywordGroups?.[0] ?? [])]);
    state.phase = phase;
    const [unit, target] = state.models!;
    target.position = { x: 29, y: 20 };
    state.layout = { id: 'wall', name: 'Wall fixture', objectives: [], terrain: [{ name: 'Tall wall', category: 'dense',
      polygon: [{ x: 22, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 25 }, { x: 22, y: 25 }], height: 5, platforms: [] }] };
    const action = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
    assert.throws(() => applyAction({ ...state, active: 2 }, [], 1, action), new RegExp(rule));
    if (card.beforeMoving && phase === 1) {
      const moved = structuredClone(state);
      moved.models![0].movedOnTurn = cpTurn(state);
      assert.throws(() => applyAction(moved, [], 1, action), new RegExp(rule));
    }
    let choice = state;
    if (card.onChargeDeclaration && phase === 3) {
      assert.throws(() => applyAction(state, [], 1, action), new RegExp(rule));
      choice = applyAction(state, [], 1, { type: 'rollCharge', id: unit.id, targets: ['2-0'] }).state;
      assert.equal(choice.pendingChargeDeclaration?.id, unit.id);
    }
    if (card.grantsMobile && phase === 1) {
      const advance = applyAction(state, [], 1, { type: 'rollAdvance', id: unit.id }).state;
      assert.equal(advance.pendingAdvanceRoll?.id, unit.id);
      const paidAdvance = withRecordedMatchRandom([4], () => applyAction(advance, [], 1, action)).state;
      assert.equal(paidAdvance.advances?.['1-0']?.roll, 4);
      assert.equal(terrainBypassMode(unrestrictedModelMovement(paidAdvance, unit, 'move')), 'horizontal');
    }
    const activated = withRecordedMatchRandom([6, 6], () => applyAction(choice, [], 1, action)).state;
    assert.equal(activated.scores?.[1]?.cp, 0);
    if (card.grantsMobile) {
      assert.ok(boardModelProfile(activated, unit)?.keywords.includes('MOBILE'));
      assert.ok(!boardModelProfile({ ...activated, phase: 2 }, unit)?.keywords.includes('MOBILE'));
    }
    if (phase === 1) {
      const travel = { type: 'reformUnit' as const, id: unit.id, moves: [{ id: unit.id, position: { x: 26, y: 20 } }] };
      assert.throws(() => applyAction(state, [], 1, travel));
      assert.deepEqual(applyAction(activated, [], 1, travel).state.models![0].position, travel.moves[0].position);
      const inside = { [unit.id]: { position: { x: 22.5, y: 20 } } };
      assert.ok(movementDraftIssues(activated, [unit], 6, inside).issues.has(unit.id));
      const retreat: Snapshot = { ...activated, fallBacks: { '1-0': { turn: cpTurn(state), mode: 'ordered', moved: false } } };
      assert.equal(terrainBypassMode(unrestrictedModelMovement(retreat, unit, 'move')) === 'horizontal', !!card.includesRetreat);
    } else {
      const moves = { [unit.id]: { position: { x: 27, y: 20 } } };
      assert.ok(chargeDraftIssues(state, [unit], ['2-0'], 8, moves).issues.size > 0);
      assert.equal(chargeDraftIssues(activated, [unit], ['2-0'], 8, moves).issues.size, 0);
    }
    assert.equal(unrestrictedModelMovement({ ...activated, phase: 2 }, unit, 'move'), undefined);
  }
});

test('Single-minded Strike lets Flawless Blades charge through ordinary enemy models only', () => {
  const state = lethalFixture('Spectacle of Slaughter', ['FLAWLESS BLADES']);
  state.phase = 3;
  const [source, defender] = state.models!;
  defender.position = { x: 29, y: 20 };
  state.armies![2]!.push({ name: 'Screen', models: [{ ...shooter, keywords: ['INFANTRY'] }] });
  const screen = { ...defender, id: '2-1-0-0', unit: 'Screen', keywords: ['INFANTRY'], position: { x: 24, y: 20 } };
  state.models!.push(screen);
  const use = { type: 'useRosterStratagem' as const, rule: 'Single-minded Strike' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), /Single-minded Strike/);
  state.charges = { '1-0': { phase: '1:1:3', target: '2-0', successful: true, moved: false, dice: [4, 4] } };
  const moves = { [source.id]: { position: { x: 27.5, y: 20 } } };
  assert.ok(chargeDraftIssues(state, [source], ['2-0'], 8, moves).issues.has(source.id));
  const finish = { type: 'reformUnit' as const, id: source.id, moves: [{ id: source.id, ...moves[source.id] }] };
  assert.throws(() => applyAction(state, [], 1, finish), /Путь чарджа/);
  const activated = applyAction(state, [], 1, use).state;
  assert.equal(activated.scores?.[1]?.cp, 0);
  assert.equal(chargeDraftIssues(activated, [source], ['2-0'], 8, moves).issues.size, 0);
  assert.equal(applyAction(activated, [], 1, finish).state.charges?.['1-0']?.moved, true);
  const withTank = structuredClone(activated);
  withTank.models!.at(-1)!.keywords = ['VEHICLE'];
  assert.ok(chargeDraftIssues(withTank, [source], ['2-0'], 8, moves).issues.has(source.id));
  assert.throws(() => applyAction(withTank, [], 1, finish), /Путь чарджа/);
  assert.equal(terrainBypassMode(unrestrictedModelMovement(activated, source, 'charge')), false);
});

for (const card of [
  { rule: 'Dynamic Breakthrough', detachment: 'Rapid Evisceration', keywords: ['EMPEROR’S CHILDREN', 'VEHICLE'] },
  { rule: 'Warp Stalkers', detachment: 'Possessed Slaughterband', keywords: ['WORLD EATERS', 'POSSESSED'] },
] as const) test(card.rule + ' crosses an Infantry screen while preserving end-position and terrain restrictions', () => {
  const state = lethalFixture(card.detachment, [...card.keywords]);
  state.phase = 1;
  const [source, screen] = state.models!;
  screen.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = ['INFANTRY'];
  screen.position = { x: 22.5, y: 20 };
  const use = { type: 'useRosterStratagem', rule: card.rule, units: ['1-0'] } as const satisfies
    import('@techlab/protocol').Command['action'];
  const activated = applyAction(state, [], 1, use).state;
  const travel = (x: number) => ({ type: 'finishFallBack' as const, unit: '1-0', moves: [{ id: source.id, position: { x, y: 20 } }] });
  assert.equal(fallBackOptions(activated, 1, source.id)?.passHazards, card.rule);
  const fallingBack = applyAction(activated, [], 1, { type: 'declareFallBack', id: source.id, mode: 'desperate' }).state;
  assert.equal(fallingBack.escapeHazards, undefined);
  assert.throws(() => applyAction(fallingBack, [], 1, travel(24)));
  const moved = applyAction(fallingBack, [], 1, travel(26)).state;
  assert.deepEqual(moved.models?.[0].position, travel(26).moves[0].position);
  const normal = structuredClone(activated);
  normal.models![0].movement = 7;
  normal.armies![1]![0].models[0].movement = 7;
  normal.models![1].position = { x: 23.1, y: 20 };
  const cross = { type: 'reformUnit' as const, id: source.id, moves: [{ id: source.id, position: { x: 27, y: 20 } }] };
  assert.deepEqual(applyAction(normal, [], 1, cross).state.models?.[0].position, cross.moves[0].position);
  const blocked = structuredClone(normal);
  blocked.models![1].keywords = ['MONSTER'];
  blocked.armies![2]![0].models[0].keywords = ['MONSTER'];
  assert.throws(() => applyAction(blocked, [], 1, cross));
  const wall: Snapshot = { ...normal, layout: { id: 'wall', name: 'Wall fixture', objectives: [],
    terrain: [{ name: 'Wall', category: 'dense', polygon: [{ x: 24, y: 17 }, { x: 25, y: 17 }, { x: 25, y: 23 }, { x: 24, y: 23 }],
      height: 5, platforms: [] }] } };
  assert.throws(() => applyAction(wall, [], 1, cross));
  if (card.rule === 'Warp Stalkers') {
    const charge = { ...state, phase: 3, models: [{ ...source, movement: 7 }, { ...screen, position: { x: 24, y: 20 } }] };
    const preCharge = applyAction(charge, [], 1, use).state;
    assert.equal(unrestrictedModelMovement(preCharge, preCharge.models![0], 'charge')?.rule, card.rule);
    const rolled = withRecordedMatchRandom([5, 5], () =>
      applyAction(charge, [], 1, { type: 'rollCharge', id: source.id, targets: ['2-0'] })).state;
    assert.throws(() => applyAction(rolled, [], 1, use), /Warp Stalkers/);
  }
});

test('Murkshadows extends Normal movement by five inches without extending an Advance', () => {
  const state = lethalFixture('Plague Legion', ['LEGIONES DAEMONICA', 'NURGLE', 'INFANTRY']);
  state.phase = 1;
  const source = state.models![0];
  const move = { type: 'moveUnit' as const, id: source.id, position: { x: 20, y: 30 } };
  assert.throws(() => applyAction(state, [], 1, move), /лимит/);
  const boosted = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Murkshadows', units: ['1-0'] }).state;
  assert.equal(movementCharacteristic(boosted, source, true), source.movement + 5);
  assert.deepEqual(applyAction(boosted, [], 1, move).state.models?.[0]?.position, { ...move.position, z: 0 });
  const advanced = withRecordedMatchRandom([1], () => applyAction(boosted, [], 1, { type: 'rollAdvance', id: source.id })).state;
  assert.equal(movementCharacteristic(advanced, source, true), source.movement);
  assert.throws(() => applyAction(advanced, [], 1, move), /лимит/);
});

test('Imperious Advance can target two War Dogs and automatically passes Desperate Escape', () => {
  const state = lethalFixture('Traitoris Lance', ['WAR DOG']);
  state.phase = 1;
  const [warDog, enemyModel] = state.models!;
  enemyModel.position = { x: 22.5, y: 20 };
  state.armies![1]!.push({ name: 'Second War Dog', models: [{ ...shooter, keywords: ['WAR DOG'] }] });
  state.models!.push({ ...warDog, id: '1-1-0-0', position: { x: 22.5, y: 22.5 } });
  const action = { type: 'useRosterStratagem' as const, rule: 'Imperious Advance' as const, units: ['1-0', '1-1'] };
  const mixed = structuredClone(state);
  mixed.models!.at(-1)!.keywords = ['TITANIC', 'CHAOS KNIGHTS'];
  mixed.armies![1]![1].models[0].keywords = ['TITANIC', 'CHAOS KNIGHTS'];
  assert.throws(() => applyAction(mixed, [], 1, action), /Imperious Advance/);
  const activated = applyAction(state, [], 1, action).state;
  assert.equal(activated.scores?.[1]?.cp, 0);
  assert.equal(fallBackOptions(activated, 1, warDog.id)?.passHazards, 'Imperious Advance');
  const escaped = applyAction(activated, [], 1, { type: 'declareFallBack', id: warDog.id, mode: 'desperate' });
  assert.equal(escaped.state.diceStats?.[1]?.d6?.count ?? 0, 0);
  assert.match(escaped.label, /Imperious Advance/);
});

for (const melee of [false, true]) test('A Trap Well Laid marks a hit target after ' + (melee ? 'Fight' : 'Shooting') + ' for friendly Kroot', () => {
  const state = lethalFixture('Kroot Hunting Pack', ['KROOT']);
  const [source, target] = state.models!;
  state.models!.push({ ...source, id: '1-1-0-0', position: { x: 22, y: 24 } });
  state.armies![1]!.push({ name: 'Kroot ally', models: [{ ...shooter, keywords: ['KROOT'] }] });
  state.armies![2]![0].models[0].toughness = 4;
  if (melee) {
    state.phase = 4;
    target.position = { x: 21, y: 20 };
    state.armies![1]![0].models[0].weapons![0].range = null;
    state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  }
  const rule = 'A Trap Well Laid';
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const shot = applyAction(paid, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, mode: melee ? 'melee' : undefined, weapon: 0 }).state;
  assert.equal(withRecordedMatchRandom([1], () => applyAction(shot, [], 2, { type: 'approve' })).state.postShotChoice, undefined);
  const hit = withRecordedMatchRandom([6, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(hit.postShotChoice?.[0]?.rule, rule);
  assert.deepEqual(hit.postShotChoice?.[0]?.targets, ['2-0']);
  const marked = applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' });
  assert.equal(marked.state.scores?.[1]?.cp, 0);
  assert.match(marked.label, new RegExp(rule));
  const ally = marked.state.models!.at(-1)!;
  const effects = activePostShotEffects(marked.state, target.id);
  assert.equal(effects.length, 1);
  assert.equal(postShotSupportApplies(marked.state, ally, effects[0], melee), true);
  ally.battleShocked = true;
  assert.equal(postShotSupportApplies(marked.state, ally, effects[0], melee), false);
  assert.deepEqual(activePostShotEffects({ ...marked.state, phase: 5 }, target.id), []);
});

test('Fever Visions adds +1 to hit and forces a chosen surviving hit unit to test Battle-shock', () => {
  const rule = 'Fever Visions';
  const state = lethalFixture('Plague Legion', ['LEGIONES DAEMONICA', 'NURGLE']);
  const [source, target] = state.models!;
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(attackBoostRollEffects(paid, source, [target], shooter.weapons![0])?.hitBonus, true);
  const shot = applyAction(paid, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const hit = withRecordedMatchRandom([6, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(hit.postShotChoice?.[0]?.rule, rule);
  assert.deepEqual(hit.postShotChoice?.[0]?.targets, ['2-0']);
  assert.throws(() => applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: source.id }));
  const tested = withRecordedMatchRandom([1, 1], () => applyAction(hit, [], 1,
    { type: 'resolvePostShotImpact', id: source.id, target: '2-0' })).state;
  assert.equal(tested.scores?.[1]?.cp, 0);
  assert.equal(tested.models?.[1].battleShocked, true);
});

test('Psy‑chaff Volley can mark a Prosecutor Squad hit for +1 AP through the end of the turn', () => {
  const rule = 'Psy‑chaff Volley';
  const state = lethalFixture('Null Maiden Vigil', ['ANATHEMA PSYKANA', 'INFANTRY'], 'Prosecutor Squad');
  const [source, target] = state.models!;
  const attack = { type: 'proposeShot' as const, attacker: source.id, target: target.id, weapon: 0 };
  const fire = (fixture: Snapshot, seed: number) => {
    fixture.chargeRerollUsed = { 1: movementPhaseKey(fixture) };
    const pending = applyAction(fixture, [], 1, attack).state;
    return withEvaluationSeed(seed, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  };
  const miss = fire(state, 1972);
  assert.deepEqual(miss.lastShot?.hitRolls, [1]);
  assert.equal(miss.postShotChoice, undefined);
  const wrongSquad = lethalFixture('Null Maiden Vigil', ['ANATHEMA PSYKANA', 'INFANTRY'], 'Witchseeker Squad');
  assert.equal(fire(wrongSquad, 1542).postShotChoice, undefined);
  const hit = fire(state, 1542);
  assert.equal(hit.postShotChoice?.[0]?.rule, rule);
  const activated = applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' }).state;
  assert.equal(activated.scores?.[1]?.cp, 0);
  const later = { ...activated, phase: 4 };
  const [effect] = activePostShotEffects(later, target.id);
  assert.equal(effect?.rule, rule);
  assert.equal(postShotSupportApplies(later, source, effect, true), true);
  assert.deepEqual(activePostShotEffects({ ...later, active: 2 }, target.id), []);
});

for (const rule of ['Eldritch Suppression', 'Casting Back the Veil', 'Shattering Salvo', 'Withering Firepower', 'Intimidating Reminder', 'Fire Shocked',
  'Domination Fire', 'Suppression Volleys', 'Illuminated Priority'] as const) test(rule + ' resolves a paid choice on a hit target', () => {
  const card = postShotStratagems[rule];
  const effect = postShotImpactRules.get(rule)!;
  const keywords = [card.keyword, ...('requires' in card ? card.requires : []), ...('anyKeyword' in card ? card.anyKeyword.slice(0, 1) : [])];
  const state = lethalFixture(card.detachment, keywords);
  const [source, target] = state.models!;
  state.chargeRerollUsed = { 1: movementPhaseKey(state) };
  const fire = (snapshot: Snapshot, seed: number) => {
    const pending = applyAction(snapshot, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    return withEvaluationSeed(seed, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  };
  const accept = (snapshot: Snapshot) => applyAction(snapshot, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' });
  assert.ok(!fire(state, 1972).postShotChoice?.some(choice => choice.rule === rule));
  let hit = fire(state, 1542);
  if (rule === 'Casting Back the Veil') {
    assert.equal(hit.postShotChoice?.[0]?.rule, 'Eldritch Suppression');
    hit = applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: source.id }).state;
  }
  assert.equal(hit.postShotChoice?.[0]?.rule, rule);
  assert.deepEqual(hit.postShotChoice?.[0]?.targets, ['2-0']);
  const marked = accept(hit).state;
  assert.equal(marked.scores?.[1]?.cp, 0);
  if (effect.effect === 'battle-shock') {
    assert.equal(marked.battleShockResults?.at(-1)?.penalty, effect.shockPenalty ?? 0);
    if (effect.shockAfterCasualty) {
      const casualty = structuredClone(state);
      casualty.models![1].wounds = 1;
      casualty.models!.push({ ...target, id: '2-0-0-1', position: { x: 31, y: 20 } });
      casualty.armies![2]![0].models[0].count = 2;
      const hitWithCasualty = fire(casualty, 1550);
      assert.deepEqual(hitWithCasualty.postShotChoice?.[0]?.casualties, ['2-0']);
      assert.equal(accept(hitWithCasualty).state.battleShockResults?.at(-1)?.penalty, 1);
    }
  } else {
    assert.equal(activePostShotEffects(marked, target.id)[0]?.rule, rule);
    const later = { ...marked, phase: 4, active: 2 as const };
    if (effect.effect === 'detection') {
      assert.equal(increasedDetectionRange(marked, 1, target), 6);
      assert.equal(increasedDetectionRange(later, 1, target), 0);
    }
    assert.equal(activePostShotEffects(later, target.id).length, effect.expires === 'own-command' ? 1 : 0);
    assert.deepEqual(activePostShotEffects({ ...later, round: 2, phase: 0, active: 1 }, target.id), []);
  }
});

test('Spiritsear offers D3+1 mortal wounds only against a hit Battle-shocked unit', () => {
  const state = lethalFixture('Fires of Purgation', ['GREY KNIGHTS', 'PURGATION SQUAD']);
  const [source, target] = state.models!;
  state.chargeRerollUsed = { 1: movementPhaseKey(state) };
  const fire = () => {
    const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    return withEvaluationSeed(1542, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  };
  assert.equal(fire().postShotChoice, undefined);
  target.battleShocked = true;
  const hit = fire();
  assert.equal(hit.postShotChoice?.[0]?.rule, 'Spiritsear');
  const resolved = withRecordedMatchRandom([6], () =>
    applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' }));
  assert.equal(resolved.state.models?.[1]?.wounds, target.wounds - 4);
  assert.equal(resolved.state.scores?.[1]?.cp, 0);
  assert.match(resolved.label, /Spiritsear/);
});

test('Poisoner’s Art marks infantry after Fight and resolves again during both players’ Command phases', () => {
  const rule = 'Poisoner’s Art';
  const state = lethalFixture('Covenite Coterie', ['HAEMONCULUS COVENS']);
  const [source, target] = state.models!;
  state.phase = 4;
  state.chargeRerollUsed = { 1: movementPhaseKey(state) };
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  state.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0], range: null }];
  target.position = { x: 21, y: 20 };
  const fire = () => {
    const pending = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: target.id, weapon: 0 }).state;
    return withEvaluationSeed(1542, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  };
  assert.equal(fire().postShotChoice, undefined);
  target.keywords = ['INFANTRY'];
  state.armies![2]![0].models[0].keywords = target.keywords;
  const hit = fire();
  assert.equal(hit.postShotChoice?.[0]?.rule, rule);
  const marked = applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' }).state;
  const transition = (snapshot: Snapshot, active: 1 | 2) => withEvaluationSeed(1600, () => applyAction({
    ...snapshot, active, phase: 4, pending: { type: 'transition', approvals: [active], reaction: null },
  }, [], active === 1 ? 2 : 1, { type: 'approve' }));
  const next = transition(marked, 1);
  assert.equal(next.state.phase, 0);
  assert.equal(next.state.active, 2);
  assert.ok(next.state.models![1].wounds < marked.models![1].wounds);
  assert.match(next.label, new RegExp(rule));
  assert.ok(transition(next.state, 2).state.models![1].wounds < next.state.models![1].wounds);
});

for (const [name, card] of Object.entries(postShotStratagems)) if ('reprisal' in card && card.reprisal !== 'fall-back' &&
  name !== 'Vengeance Flare') test(name + ' offers only legal return fire at the printed CP cost', () => {
  const keywords = [card.keyword, ...('requires' in card ? card.requires : []), ...('anyKeyword' in card ? card.anyKeyword.slice(0, 1) : [])];
  const state = lethalFixture(card.detachment, keywords);
  state.active = 2;
  state.scores![1]!.cp = card.cost;
  const [reactor, foe] = state.models!;
  foe.position = { x: 31, y: 20 };
  if ('snapUnlessHalfStrength' in card) {
    reactor.wounds = reactor.maxWounds = 8;
    state.armies![1]![0].models[0].wounds = 8;
  }
  if ('doctrine' in card) {
    state.armyFactions = { 1: 'Leagues of Votann' };
    state.votannDoctrine = { 1: card.doctrine };
  }
  let victim = reactor;
  if (card.reprisal === 'own-casualty') {
    reactor.wounds = 1;
    state.armies![1]![0].models[0].count = 2;
    state.models!.push({ ...reactor, id: '1-0-0-1', position: { x: 20, y: 22 }, wounds: 2 });
  } else if ('casualtyKeywords' in card) {
    const casualtyKeywords = [...card.casualtyKeywords.slice(0, 1), ...('casualtyFaction' in card ? [card.casualtyFaction] : [])];
    state.armies![1]!.push({ name: 'Casualty', models: [{ ...shooter, keywords: casualtyKeywords }] });
    victim = { ...reactor, id: '1-1-0-0', position: { x: 24, y: 20 }, wounds: 1, keywords: casualtyKeywords };
    state.models!.push(victim);
  }
  const fire = (fixture: Snapshot, dice: number[]) => {
    const shot = applyAction(fixture, [], 2, { type: 'proposeShot', attacker: foe.id, target: victim.id, weapon: 0 }).state;
    return withRecordedMatchRandom(dice, () => applyAction(shot, [], 1, { type: 'approve' })).state;
  };
  if (card.reprisal !== 'targeted') assert.equal(fire(state, [1]).postShotChoice?.some(entry => entry.rule === name), undefined);
  if ('doctrine' in card) {
    const changed: Snapshot = { ...state, votannDoctrine: { 1: 'Hostile Acquisition' } };
    assert.equal(fire(changed, [1]).postShotChoice, undefined);
  }
  if ('casualtyDistance' in card) {
    const far = structuredClone(state);
    far.models![0].position = { x: 16, y: 20 };
    assert.equal(fire(far, [6, 6, 1]).postShotChoice?.some(entry => entry.rule === name), undefined);
  }
  const notEnough = { ...state, scores: { 1: { cp: card.cost - 1, primary: 0, secondary: 0 } } };
  assert.equal(fire(notEnough, [6, 6, 1]).postShotChoice?.some(entry => entry.rule === name), undefined);
  const hit = fire(state, card.reprisal === 'targeted' ? [1] : [6, 6, 1]);
  const option = hit.postShotChoice?.[0];
  assert.equal(option?.rule, name);
  if ('snapUnlessHalfStrength' in card) {
    assert.throws(() => applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: option!.source,
      target: '2-0', reprisalMode: 'normal' }), /Normal shooting/);
    const half = structuredClone(hit);
    half.models![0].wounds = half.models![0].maxWounds / 2;
    const normal = applyAction(half, [], 1, { type: 'resolvePostShotImpact', id: option!.source,
      target: '2-0', reprisalMode: 'normal' }).state;
    assert.equal(activeProximityShot(normal, 1)?.snapShooting, undefined);
    const snap = applyAction(half, [], 1, { type: 'resolvePostShotImpact', id: option!.source,
      target: '2-0', reprisalMode: 'snap' }).state;
    assert.equal(activeProximityShot(snap, 1)?.snapShooting, true);
    const distant = structuredClone(state);
    distant.models![1].position = { x: 46, y: 20 };
    assert.equal(fire(distant, [1]).postShotChoice, undefined);
  }
  const accepted = applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: option!.source, target: '2-0' }).state;
  assert.equal(accepted.scores?.[1]?.cp, 0);
  assert.equal(activeProximityShot(accepted, 1)?.target, '2-0');
  assert.equal(activeProximityShot(accepted, 1)?.unit, '1-0');
  const response = applyAction(accepted, [], 1, { type: 'proposeShot', attacker: option!.source, target: foe.id, weapon: 0 }).state;
  const complete = 'snapUnlessHalfStrength' in card ? withEvaluationSeed(1542, () => {
    let resolved = applyAction(response, [], 2, { type: 'approve' }).state;
    for (let count = 0; count < 3 && resolved.attackRollWindow?.rule === 'Armoured Wrath'; count++) {
      resolved = applyAction(resolved, [], 1, { type: 'resolveAttackRoll', choice: 'keep' }).state;
    }
    return resolved;
  }) : withRecordedMatchRandom([1], () => applyAction(response, [], 2, { type: 'approve' })).state;
  if ('snapUnlessHalfStrength' in card) assert.equal(complete.lastShot?.dicePools?.[0]?.hit.threshold, 6);
  assert.equal(activeProximityShot(complete, 1), undefined);
});

test('Preventative Purge gives an eligible Votann unit restricted fire at −1 to Hit after enemy Fall Back', () => {
  const rule = 'Preventative Purge';
  const state = lethalFixture('Hearthfyre Arsenal', ['LEAGUES OF VOTANN', 'BRÔKHYR THUNDERKYN']);
  state.phase = 1;
  state.active = 2;
  const [source, enemy] = state.models!;
  enemy.position = { x: 22, y: 20 };
  const declared = applyAction(state, [], 2, { type: 'declareFallBack', id: enemy.id, mode: 'ordered' }).state;
  assert.equal(declared.postShotChoice, undefined);
  const finished = applyAction(declared, [], 2, { type: 'finishFallBack', unit: '2-0',
    moves: [{ id: enemy.id, position: { x: 26, y: 20 } }] }).state;
  assert.equal(finished.postShotChoice?.[0]?.rule, rule);
  const armed = applyAction(finished, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' }).state;
  assert.equal(armed.scores?.[1]?.cp, 0);
  assert.equal(activeProximityShot(armed, 1)?.target, '2-0');
  const shot = applyAction(armed, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const report = withRecordedMatchRandom([3], () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot;
  assert.equal(report?.dicePools?.[0]?.hit.threshold, 4);
  assert.equal(report?.dicePools?.[0]?.wound.rolls.length ?? 0, 0);
});

test('Rapid Reactions requires engagement at phase start and enables normal shooting only into the retreat', () => {
  const state = lethalFixture('Aquilan Shield', ['ADEPTUS CUSTODES', 'INFANTRY']);
  state.phase = 1;
  state.active = 2;
  const [source, enemy] = state.models!;
  enemy.position = { x: 22, y: 20 };
  const declared = applyAction(state, [], 2, { type: 'declareFallBack', id: enemy.id, mode: 'ordered' }).state;
  const finish = { type: 'finishFallBack', unit: '2-0', moves: [{ id: enemy.id, position: { x: 26, y: 20 } }] } as const;
  const action = { ...finish, moves: [...finish.moves] };
  assert.equal(applyAction(declared, [], 2, action).state.postShotChoice, undefined);
  declared.rosterStratagemEffects = { 'Rapid Reactions engagement:1-0:2-0': '1:2:1' };
  const finished = applyAction(declared, [], 2, action).state;
  assert.equal(finished.postShotChoice?.[0]?.rule, 'Rapid Reactions');
  const armed = applyAction(finished, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' }).state;
  assert.equal(armed.scores?.[1]?.cp, 0);
  assert.equal(activeProximityShot(armed, 1)?.target, '2-0');
  const shot = applyAction(armed, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const report = withRecordedMatchRandom([3, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot;
  assert.equal(report?.dicePools?.[0]?.hit.threshold, 3);
});

test('Vaul’s Vengeance can answer a unit destroyed in the Fight phase', () => {
  const state = lethalFixture('Guardian Battlehost', ['WAR WALKERS']);
  state.phase = 4; state.active = 2;
  const [walker, foe] = state.models!;
  foe.position = { x: 30, y: 20 };
  state.armies![2]![0].models[0].weapons![0].range = null;
  state.armies![1]!.push({ name: 'Guardians', models: [{ ...shooter, keywords: ['GUARDIANS'] }] });
  const guard = { ...walker, id: '1-1-0-0', position: { x: 29, y: 20 }, wounds: 1, keywords: ['GUARDIANS'] };
  state.models!.push(guard);
  state.fightMovement = { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const declared = applyAction(state, [], 2, { type: 'proposeShot', mode: 'melee', attacker: foe.id, target: guard.id, weapon: 0 }).state;
  const destroyed = withRecordedMatchRandom([6, 6, 1], () => applyAction(declared, [], 1, { type: 'approve' })).state;
  assert.equal(destroyed.postShotChoice?.[0]?.rule, 'Vaul’s Vengeance');
  const accepted = applyAction(destroyed, [], 1, { type: 'resolvePostShotImpact', id: walker.id, target: '2-0' }).state;
  const reaction = applyAction(accepted, [], 1, { type: 'proposeShot', attacker: walker.id, target: foe.id, weapon: 0 }).state;
  assert.equal(reaction.pending?.type, 'shot');
  assert.equal(reaction.phase, 4);
});

test('Subdermal Cysts can keep a Tyranid Monster on a point in opponent Shooting', () => {
  const rule = 'Subdermal Cysts' as const;
  const state = lethalFixture('Crusher Stampede', ['TYRANIDS', 'MONSTER'], 'Norn Emissary');
  state.active = 2;
  state.scores![1]!.cp = 2;
  const [defender, attacker] = state.models!;
  const other = { ...attacker, id: '2-1-0-0', position: { x: 33, y: 20 } };
  state.models!.push(other);
  const point = { name: 'Assigned point', marker: defender.position! };
  state.layout = { id: 'cysts', name: 'Cysts', terrain: [], objectives: [point] };
  state.armies![2]![0].models[0].weapons![0].damage = 2;
  state.armies![2]!.push(structuredClone(state.armies![2]![0]));
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const act = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  assert.equal(rosterStratagemTargets(state, 1, rule).length, 0);
  assert.equal(rosterStratagemTargets({ ...pending, active: 1 }, 1, rule).length, 0);
  assert.equal(rosterStratagemPayments({ ...pending, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } }, 1, ['1-0'], rule).length, 0);
  const decision = (view: Snapshot) => candidates({ state: view, turnStart: state, actor: 1, layouts: [] })[0]?.action;
  assert.equal(decision(pending)?.type, 'useRosterStratagem');
  const offPoint = structuredClone(pending);
  offPoint.layout!.objectives[0].marker = { x: 40, y: 30 };
  assert.notEqual(decision(offPoint)?.type, 'useRosterStratagem');
  const damageOne = structuredClone(pending);
  damageOne.armies![2]![0].models[0].weapons![0].damage = 1;
  assert.notEqual(decision(damageOne)?.type, 'useRosterStratagem');
  const protectedState = applyAction(pending, [], 1, act).state;
  assert.equal(protectedState.scores?.[1]?.cp, 0);
  const settle = (start: Snapshot) => withRecordedMatchRandom([6, 6, 1], () =>
    applyAction(start, [], 1, { type: 'approve' }).state);
  const saved = settle(protectedState);
  assert.equal(saved.models?.[0].wounds, 1);
  assert.equal(objectiveControlForState(saved)[0].controller, 1);
  const freshWounds = structuredClone(saved);
  freshWounds.models![0].wounds = 2;
  const otherShot = applyAction(freshWounds, [], 2, { type: 'proposeShot', attacker: other.id, target: defender.id, weapon: 0 }).state;
  const subsequent = settle(otherShot);
  assert.equal(subsequent.models?.[0].wounds, 0);
  const lost = settle(pending);
  assert.equal(lost.models?.[0].wounds, 0);
  assert.notEqual(objectiveControlForState(lost)[0].controller, 1);
});

for (const rule of attackDefenceStratagemNames) {
  const base = attackDefenceStratagems[rule];
  if (['Reactive Disembarkation', 'Brutal Attrition', 'Selfless Demise', 'Grip of the Walking Pox'].includes(rule) ||
      base.mortalFeelNoPain || base.partner || base.invulnerableUnitKeywords) continue;
  for (const config of [base, ...(base.variants ?? []).map(variant => ({ ...base, ...variant }))].filter(card => !card.proactive)) test(
    rule + ' (' + config.detachment + ') protects a declared eligible unit at the card’s cost and timing', () => {
    const printedKeywords = rule === 'Unholy Fortitude' ? ['HERETIC ASTARTES', 'VEHICLE'] : config.keywords;
    const state = lethalFixture(config.detachment, [...printedKeywords, ...(config.anyKeyword?.slice(0, 1) ?? []),
      ...(config.keywordGroups?.[0] ?? []), ...(config.feelNoPainUnitKeyword ? [config.feelNoPainUnitKeyword] : []),
      ...(config.hitPenaltyAura?.beneficiaryKeywords ?? []),
      ...(config.doctrine === 'Fortify Takeover' ? ['VEHICLE'] : [])]);
    if (config.doctrine) {
      state.armyFactions = { 1: 'Leagues of Votann' };
      state.votannDoctrine = { 1: config.doctrine };
    }
    if (rule === 'Connoisseurs of Pain') state.painTokens = { 1: 1 };
    const melee = config.phases.includes(4);
    if (config.invulnerable) state.armies![1]![0].models[0].save = 6;
    if (config.invulnerableRerollOnes) state.armies![1]![0].models[0].invulnerable = 5;
    state.phase = melee ? 4 : 2;
    state.active = 2;
    state.armies![2]![0].models[0].weapons = [{
      ...shooter.weapons![0], range: melee ? null : 30, ap: config.apPenalty ? -2 : 0, damage: config.damageReduction ? 2 : 1,
      ...(['Survivor of Strife', 'Lancebreaker'].includes(rule) ? { strength: 5 } : {}),
      keywords: config.psychicFeelNoPain || config.attackerHazardous === 'psychic' ? ['PSYCHIC'] : [],
    }];
    if (melee) {
      state.models![1].position = { x: 21, y: 20 };
      state.fightMovement = { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    }
    if (rule === 'Lancebreaker') {
      state.layout = { id: 'line', name: 'Defensive line', terrain: [], objectives: [
        { name: 'West', marker: { x: 16, y: 20 } }, { name: 'East', marker: { x: 26, y: 20 } },
      ] };
      state.knightFoundations = { 1: [0, 1] };
    }
    state.scores![1]!.cp = config.cost;
    const [defender, attacker] = state.models!;
    if (config.detectionReduction) defender.keywords!.push('INFANTRY');
    if (config.requiresHidden) {
      defender.keywords!.push('INFANTRY');
      state.armies![1]![0].models[0].keywords.push('INFANTRY');
      const rect = (x: number, y: number, right: number, bottom: number) => [
        { x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom },
      ];
      state.layout = { id: 'ruin', name: 'Ruin', objectives: [], terrainAreas: [rect(19, 18, 23, 22)],
        terrain: [{ name: 'Wall', category: 'dense', height: 4, polygon: rect(21.6, 21.5, 23, 22), platforms: [] }] };
      assert.equal(isHidden(state, defender), true);
    }
    if (config.attached) {
      assert.equal(rosterStratagemTargets(applyAction(state, [], 2, { type: 'proposeShot', mode: melee ? 'melee' : undefined,
        attacker: attacker.id, target: defender.id, weapon: 0 }).state, 1, rule).length, 0);
      state.armies![1]![0].models.push({ ...shooter, sourceUnit: 'Leader', keywords: [...config.keywords, 'CHARACTER'] });
      state.models!.push({ ...defender, id: '1-0-1-0', position: { x: 19, y: 20 } });
    }
    if (config.sourceNearSupport) {
      const support = config.sourceNearSupport;
      const keywords = [...(support.keywords ?? []), ...(support.modelKeywords ?? [])];
      state.armies![1]!.push({ name: 'Support', models: [{ ...shooter, keywords }] });
      state.models!.push({ ...defender, id: '1-1-0-0', keywords, position: { x: 18, y: 26 } });
    }
    const pending = applyAction(state, [], 2, { type: 'proposeShot', mode: melee ? 'melee' : undefined,
      attacker: attacker.id, target: defender.id, weapon: 0 }).state;
    if (rule === 'Slunk from the Underbelly') pending.layout = { id: 'cover', name: 'Cover', terrain: [], objectives: [],
      terrainAreas: [[{ x: 18, y: 18 }, { x: 22, y: 18 }, { x: 22, y: 22 }, { x: 18, y: 22 }]] };
    if (config.attackerWithin) {
      const distant = structuredClone(pending);
      distant.models![1].position = { x: 48, y: 20 };
      assert.equal(rosterStratagemTargets(distant, 1, rule).length, 0);
    }
    const action = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
    assert.equal(rosterStratagemTargets(state, 1, rule).length, 0);
    assert.equal(rosterStratagemTargets(pending, 2, rule).length, 0);
    if (rule === 'Lancebreaker') {
      const offLine = structuredClone(pending);
      offLine.models![0].position = { x: 20, y: 8 };
      assert.equal(rosterStratagemTargets(offLine, 1, rule).length, 0);
    }
    if (config.doctrine) {
      const other = config.doctrine === 'Hostile Acquisition' ? 'Fortify Takeover' : 'Hostile Acquisition';
      assert.equal(rosterStratagemTargets({ ...pending, votannDoctrine: { 1: other } }, 1, rule).length, 0);
    }
    if (!config.phases.includes(2)) assert.equal(rosterStratagemTargets({ ...pending, phase: 2 }, 1, rule).length, 0);
    if (!config.phases.includes(4)) assert.equal(rosterStratagemTargets({ ...pending, phase: 4 }, 1, rule).length, 0);
    if (config.excludedKeyword) {
      const excluded = structuredClone(pending);
      excluded.models![0].keywords!.push(config.excludedKeyword);
      assert.equal(rosterStratagemTargets(excluded, 1, rule).length, 0);
    }
    if (config.sourceNearSupport) {
      const distant = structuredClone(pending);
      distant.models!.at(-1)!.position = { x: 50, y: 30 };
      assert.equal(rosterStratagemTargets(distant, 1, rule).length, 0);
    }
    assert.deepEqual(rosterStratagemPayments(pending, 1, action.units, rule).map(option => option.label), [config.cost + ' CP']);
    if (config.controlledObjective) {
      assert.equal(rosterStratagemTargets(pending, 1, rule).length, 0);
      pending.layout = { id: 'goal', name: 'Goal', terrain: [], objectives: [{ name: 'Home', marker: { x: 20, y: 20 } }] };
      assert.equal(rosterStratagemTargets(pending, 1, rule).length, 1);
    }
    if (config.requiresObjective) {
      assert.equal(rosterStratagemTargets(pending, 1, rule).length, 0);
      pending.layout = { id: 'goal', name: 'Goal', terrain: [], objectives: [{ name: 'Objective', marker: defender.position! }] };
    }
    if (config.objective) {
      assert.equal(rosterStratagemActive(applyAction(pending, [], 1, action).state, rule, defender.id), false);
      pending.layout = { id: 'goal', name: 'Goal', terrain: [], objectives: [{ name: 'Objective', marker: { x: 20, y: 20 } }] };
    }
    if (config.invulnerableInHallowedGround) pending.greyKnightEnhancements = {
      [defender.id + ':Paragon of Sanctity']: { target: '1-0', phase: movementPhaseKey(pending), round: pending.round },
    };
    const initialDefence = rule === 'Flickering Reality' ?
      withRecordedMatchRandom([5], () => applyAction(pending, [], 1, action)).state : applyAction(pending, [], 1, action).state;
    if (rule === 'Flickering Reality') {
      assert.equal(initialDefence.fluxFlicker?.die, 5);
      const rerolled = withRecordedMatchRandom([4], () => applyAction(initialDefence, [], 1,
        { type: 'resolveFlickeringReality', reroll: true })).state;
      assert.equal(rerolled.fluxTokens?.[1], 2);
      assert.equal(rerolled.fluxTokens?.[2], 1);
      assert.equal(rerolled.rosterStratagemEffects?.['Flickering Reality face:1-0'], '4');
    }
    const protectedState = rule === 'Flickering Reality' ?
      applyAction(initialDefence, [], 1, { type: 'resolveFlickeringReality' }).state : initialDefence;
    if (config.armourCharacteristicBonus) {
      const resolve = (snapshot: Snapshot) => withRecordedMatchRandom([6, 6, 6],
        () => applyAction(snapshot, [], 1, { type: 'approve' })).state.lastShot?.dicePools?.[0]?.saves[0]?.threshold;
      assert.ok((resolve(protectedState) ?? 9) < (resolve(pending) ?? 0));
    }
    if (config.fightOnDeath) {
      const end = (wounds: Snapshot, die: number) => withRecordedMatchRandom([6, 6, 1, die],
        () => applyAction(wounds, [], 1, { type: 'approve' })).state;
      const fatal = structuredClone(protectedState);
      fatal.models![0].wounds = 1;
      const threshold = config.fightOnDeath === 'battle-round' ? fatal.round + 1 : config.fightOnDeath;
      const succeeds = end(fatal, threshold);
      const validated = snapshot.parse(succeeds);
      if (config.retainUntilFight) {
        assert.equal(validated.retainedFighters?.[defender.id], rule, JSON.stringify({ pending: succeeds.pending, model: succeeds.models?.[0], lastShot: succeeds.lastShot }));
        assert.equal(validated.fightOnDeath, undefined);
        assert.equal(end(fatal, threshold - 1).retainedFighters?.[defender.id], undefined);
        if (config.deathRollAgainstVowedObjective || config.deathRollRiledUp) {
          const boosted = structuredClone(fatal);
          if (config.deathRollAgainstVowedObjective) {
            boosted.layout = { id: 'vow', name: 'Vow', terrain: [], objectives: [{ name: 'Vowed', marker: attacker.position! }] };
            boosted.vowedObjectives = { 1: { index: 0, turn: cpTurn(boosted) } };
          }
          if (config.deathRollRiledUp) boosted.riledUp = ['1-0'];
          assert.equal(end(boosted, threshold - 1).retainedFighters?.[defender.id], rule);
          assert.equal(end(boosted, threshold - 2).retainedFighters?.[defender.id], undefined);
        }
      } else {
        assert.equal(succeeds.fightOnDeathRules?.[defender.id], rule);
        assert.equal(validated.fightOnDeathRules?.[defender.id], rule);
      }
      if (threshold > 1) assert.equal(end(fatal, threshold - 1).fightOnDeath, undefined);
      if (config.deathRollModifier) {
        const conditional = structuredClone(fatal);
        const keyword = config.deathRollModifier.modelKeyword ?? config.deathRollModifier.unitKeyword!;
        conditional.models![0].keywords!.push(keyword);
        const changedThreshold = threshold - config.deathRollModifier.bonus;
        const resolved = end(conditional, changedThreshold);
        assert.equal((config.retainUntilFight ? resolved.retainedFighters : resolved.fightOnDeathRules)?.[defender.id], rule);
        if (changedThreshold > 1) assert.equal(end(conditional, changedThreshold - 1).fightOnDeath, undefined);
      }
      if (config.deathRollLosingWager) {
        const losing = { ...fatal, reaperWager: { 1: 'harlequins' as const } };
        assert.equal(end(losing, 3).fightOnDeathRules?.[defender.id], rule);
        assert.equal(end(losing, 2).fightOnDeath, undefined);
      }
      if (config.modelKeyword) {
        const otherModel = structuredClone(fatal);
        otherModel.models![0].keywords = ['INFANTRY'];
        otherModel.armies![1]![0].models[0].keywords = ['INFANTRY'];
        assert.equal(end(otherModel, 6).fightOnDeath, undefined);
      }
    }
    if (config.retainForFight) {
      const fatal = structuredClone(protectedState);
      fatal.models![0].wounds = 1;
      const takeLoss = (opening: Snapshot, die: number) => withRecordedMatchRandom([6, 6, 1, die],
        () => applyAction(opening, [], 1, { type: 'approve' })).state;
      const retained = takeLoss(fatal, 4);
      assert.equal(retained.models![0].wounds, 0);
      assert.equal(snapshot.parse(retained).retainedFighters?.[defender.id], rule);
      assert.deepEqual(retained.models![0].position, defender.position);
      assert.equal(retained.fightOnDeath, undefined);
      assert.equal(takeLoss(fatal, 3).retainedFighters?.[defender.id], undefined);
      if (config.retainForFight === 'assault-doctrine') {
        fatal.unitDoctrines = { '1-0': { turn: 3, modes: ['assault'], additive: false } };
        assert.equal(takeLoss(fatal, 3).retainedFighters?.[defender.id], rule);
        assert.equal(takeLoss(fatal, 2).retainedFighters?.[defender.id], undefined);
      }
      fatal.fighting = { phase: movementPhaseKey(fatal), used: ['1-0'] };
      assert.equal(takeLoss(fatal, 6).retainedFighters?.[defender.id], undefined);
    }
    if (config.feelNoPainSupport) {
      assert.equal(feelNoPainThreshold(protectedState, defender), 6);
      for (const support of config.feelNoPainSupport.options) {
        const nearby = structuredClone(pending);
        const keywords = [...(support.keywords ?? [])];
        nearby.armies![1]!.push({ name: 'Support', models: [{ ...shooter, keywords }] });
        nearby.models!.push({ ...defender, id: '1-1-0-0', keywords, position: { x: 20, y: 20 + support.distance } });
        const improved = applyAction(nearby, [], 1, action).state;
        assert.equal(feelNoPainThreshold(improved, defender), 5);
        assert.equal(feelNoPainThreshold({ ...improved, round: 2 }, defender), undefined);
      }
    }
    assert.equal(protectedState.scores?.[1]?.cp, 0);
    const turnEffect = config.damageReductionDuration === 'turn';
    assert.equal(rosterStratagemActive(protectedState, rule, defender.id, turnEffect), true);
    assert.equal(rosterStratagemActive({ ...protectedState, phase: 5 }, rule, defender.id, turnEffect),
      turnEffect || rule === 'Slunk from the Underbelly');
    if (turnEffect) assert.equal(rosterStratagemActive({ ...protectedState, active: 1 }, rule, defender.id, true), false);
    const resolve = (attack: Snapshot, wound = config.toughnessBonus && rule !== 'Unholy Fortitude' ? 4 : 3, fnp = 6) => withRecordedMatchRandom([
      config.hitPenalty || config.cover || config.stealth && !melee || config.meleeHitPenalty && melee ? 3 : 5,
      rule === 'Steadfast Determination' ? 4 : wound,
      rule === 'Scriptural Prognosis' ? 3 : config.armourCharacteristicBonus ? 4 : config.armourSave ? 4 : config.apPenalty ? 6 : config.invulnerable ?? 1, fnp,
    ],
      () => applyAction(attack, [], 1, { type: 'approve' })).state;
    const unprotected = resolve({ ...pending, scores: protectedState.scores }, undefined, rule === 'Survivor of Strife' || rule === 'Scriptural Prognosis' ? 1 : 6);
    assert.equal(unprotected.models?.[0].wounds, config.damageReduction ? 0 : 1, JSON.stringify(unprotected.lastShot?.dicePools));
    assert.equal(resolve(protectedState).models?.[0].wounds, config.excludedModelKeyword ? 0 :
      config.damageReduction || config.attackerHazardous || config.maxAttackRange && !config.cover ? 1 : 2);
    if (config.armourSave) assert.equal(resolve(protectedState).lastShot?.dicePools?.[0]?.saves[0]?.threshold, config.armourSave);
    if (rule === 'Unholy Fortitude' || rule === 'Grotesque Fortitude') {
      assert.equal(resolve(protectedState).lastShot?.dicePools?.[0]?.wound.threshold, 3 + config.toughnessBonus!);
    }
    if (config.attackerHazardous || config.incomingPsychicHazardous) {
      assert.equal(resolve(protectedState).lastShot?.hazardRolls?.length, 1);
      if (config.psychicFeelNoPain || config.attackerHazardous === 'psychic') {
        const mundane = structuredClone(protectedState);
        mundane.armies![2]![0].models[0].weapons![0].keywords = [];
        assert.equal(resolve(mundane).lastShot?.hazardRolls?.length ?? 0, 0);
        assert.equal(resolve(mundane).models?.[0].wounds, 1);
      }
    }
    if (config.detectionReduction) {
      const rect = (x: number, y: number, right: number, bottom: number) => [
        { x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom },
      ];
      const distant = structuredClone(state);
      if (rule === 'Kaleidoscopic Tempest') distant.flowOfMagic = { 1: { phase: movementPhaseKey(distant), neutral: true, enemy: true } };
      distant.models![1].position = { x: 34, y: 20 };
      distant.layout = { id: 'ruin', name: 'Ruin', objectives: [], terrainAreas: [rect(19, 18, 23, 22)],
        terrain: [{ name: 'Wall', category: 'dense', height: 4, polygon: rect(22.6, 21.5, 23, 22), platforms: [] }] };
      const legal = applyAction(distant, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
      const concealed = applyAction(legal, [], 1, action);
      assert.equal(concealed.state.pending, null);
      assert.match(concealed.label, /новые цели/);
      assert.equal(concealed.state.scores?.[1]?.cp, 0);
    }
    if (config.invulnerableRerollOnes) {
      const resolved = resolve(protectedState);
      assert.equal(resolved.lastShot?.dicePools?.[0]?.saves?.[0]?.rerollSource, rule, JSON.stringify(resolved.lastShot));
      const armourBetter = structuredClone(protectedState);
      armourBetter.armies![1]![0].models[0].save = 3;
      assert.equal(resolve(armourBetter).models?.[0].wounds, 1);
    }
    if (config.excludedModelKeyword) {
      const bodyguard = structuredClone(protectedState);
      const keywords = config.keywords.filter(keyword => keyword !== config.excludedModelKeyword);
      bodyguard.models![0].keywords = keywords;
      bodyguard.armies![1]![0].models[0].keywords = keywords;
      assert.equal(resolve(bodyguard).models?.[0].wounds, 1);
    }
    if (config.feelNoPain) {
      assert.equal(feelNoPainThreshold(protectedState, defender), config.feelNoPain);
      assert.equal(feelNoPainThreshold(protectedState, defender, true), config.feelNoPain);
      assert.equal(resolve(protectedState).lastShot?.feelNoPainRolls?.[0].threshold, config.feelNoPain);
      if (config.modelKeyword) {
        const companion = { ...defender, id: '1-0-8-0', keywords: ['Infantry'] };
        assert.equal(feelNoPainThreshold(protectedState, companion), undefined);
      }
    }
    if (config.feelNoPainUnitKeyword) {
      const regular = structuredClone(protectedState);
      regular.models![0].keywords = [...config.keywords];
      regular.armies![1]![0].models[0].keywords = [...config.keywords];
      assert.equal(feelNoPainThreshold(regular, regular.models![0]), undefined);
      assert.equal(resolve(regular).lastShot?.dicePools?.[0]?.wound.threshold, 4);
    }
    if (config.feelNoPainAgainstShocked) {
      const shocked = structuredClone(protectedState);
      shocked.models![1].battleShocked = true;
      assert.equal(resolve(shocked, 3, 5).models?.[0].wounds, 2);
      assert.equal(resolve(protectedState, 3, 5).models?.[0].wounds, 1);
    }
    if (config.feelNoPainAgainstDamageOne) {
      const higherDamage = structuredClone(protectedState);
      higherDamage.armies![2]![0].models[0].weapons![0].damage = 2;
      assert.equal(resolve(higherDamage).models?.[0].wounds, 0);
    }
    if (config.invulnerable) {
      assert.equal(phaseDefenceSave(protectedState, defender.id), config.invulnerable);
      assert.equal(resolve(protectedState).lastShot?.dicePools?.[0]?.saves?.[0]?.threshold, config.invulnerable);
      if (config.modelKeyword) {
        const companion = { ...defender, id: '1-0-8-0', keywords: ['Infantry'] };
        assert.equal(phaseDefenceSave(protectedState, companion.id, companion), undefined);
      }
    }
    if (config.apPenalty) {
      const resolved = resolve(protectedState);
      assert.equal(resolved.lastShot?.dicePools?.[0]?.saves?.[0]?.ap, -1);
      assert.equal(rosterStratagemActive(resolved, rule, defender.id), config.apPenalty === 'phase');
      const cancelled = applyAction(protectedState, [], 2, { type: 'cancel' }).state;
      assert.equal(rosterStratagemActive(cancelled, rule, defender.id), config.apPenalty === 'phase');
    }
    if (config.cover) {
      const resolved = resolve(protectedState);
      assert.equal(resolved.lastShot?.dicePools?.[0]?.hit.threshold, 4);
    }
    if (config.maxAttackRange) {
      if (!config.cover) assert.equal(resolve(protectedState).lastShot?.dicePools?.[0]?.wound.threshold,
        resolve({ ...pending, scores: protectedState.scores }).lastShot?.dicePools?.[0]?.wound.threshold);
      const far = structuredClone(state);
      far.layout = pending.layout;
      far.models![1].position = { x: 42, y: 20 };
      if (config.rangeKeyword) far.models![0].keywords!.push(config.rangeKeyword);
      const remoteShot = { type: 'proposeShot' as const, attacker: attacker.id, target: defender.id, weapon: 0 };
      const incoming = applyAction(far, [], 2, remoteShot).state;
      const screened = applyAction(incoming, [], 1, action).state;
      assert.equal(screened.pending, null);
      assert.throws(() => applyAction(screened, [], 2, remoteShot), new RegExp(rule));
    }
    if (config.greaterStrengthOnly) {
      const equalStrength = structuredClone(protectedState);
      equalStrength.armies![1]![0].models[0].toughness = ['Survivor of Strife', 'Lancebreaker'].includes(rule) ? 5 : 4;
      const equalResult = resolve(equalStrength, 4, rule === 'Survivor of Strife' ? 1 : 6);
      assert.equal(equalResult.models?.[0].wounds, 1, JSON.stringify(equalResult.lastShot?.dicePools));
    }
  });
}

test('Both Soulsight cards have distinct native implementations', () => {
  const card = { name: 'Soulsight', url: '', cost: 1 };
  const ynnead = { name: 'Devoted of Ynnead', rules: [], stratagems: [card] };
  const armour = { name: 'Armoured Warhost', rules: [], stratagems: [card] };
  const faction = { name: 'Aeldari', rules: [], detachments: [ynnead, armour] };
  const reference = { factions: [faction], profiles: [], core: [], unmatchedDetachments: [],
    coreUnavailable: false, factionUnavailable: false };
  assert.deepEqual(manualStratagemCards(reference, { phase: 2, active: 1 }, 1), []);
});

for (const rule of attackDefenceStratagemNames) {
  const card = attackDefenceStratagems[rule];
  if (!card.mortalFeelNoPain) continue;
  test(rule + ' covers mortal allocation, one CP, and phase expiry', () => {
    const state = lethalFixture(card.detachment, [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? [])]);
    const [defender, attacker] = state.models!;
    state.active = 2;
    const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
    assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    const external = { ...state, phase: 3, floatingDeathDamage: { target: '1-0', wounds: 1 } };
    if (card.excludedKeyword || card.anyKeyword) {
      const ineligible = structuredClone(external);
      const keywords = [...card.keywords, ...(card.excludedKeyword ? [card.excludedKeyword] : [])];
      ineligible.models![0].keywords = keywords;
      ineligible.armies![1]![0].models[0].keywords = keywords;
      assert.throws(() => applyAction(ineligible, [], 1, use), new RegExp(rule));
    }
    const bought = applyAction(external, [], 1, use);
    assert.equal(bought.state.scores?.[1]?.cp, 0);
    assert.equal(feelNoPainThreshold(bought.state, defender, true), card.mortalFeelNoPain);
    assert.equal(feelNoPainThreshold(bought.state, defender), undefined);
    assert.equal(feelNoPainThreshold({ ...bought.state, phase: 4 }, defender, true), undefined);
    const allocated = withRecordedMatchRandom([6], () => applyAction(bought.state, [], 1, { type: 'allocateFloatingDeath', id: defender.id }));
    assert.equal(allocated.state.models?.[0].wounds, defender.wounds);
    state.armies![2]![0].models[0].weapons = [{ ...shooter.weapons![0], keywords: ['DEVASTATING WOUNDS'] }];
    const declared = applyAction(state, [], 2, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
    const pending = withEvaluationSeed(260, () => applyAction(declared, [], 1, { type: 'approve' })).state;
    assert.equal(pending.attackRollWindow?.rule, rule);
    assert.equal(pending.attackRollWindow?.stage, 'mortal');
    const protectedAttack = withEvaluationSeed(260, () => applyAction(pending, [], 1, { type: 'resolveAttackRoll', choice: 'change' }));
    assert.equal(protectedAttack.state.scores?.[1]?.cp, 0);
    assert.equal(protectedAttack.state.lastShot?.dicePools?.[0]?.feelNoPain[0].threshold, card.mortalFeelNoPain);
    assert.match(protectedAttack.label, new RegExp(rule));
  });
}

test('Honoured Interred provides live auras to friendly Custodes within range after the Dreadnought has shot', () => {
  const rule = 'Honoured Interred';
  const opening = lethalFixture('Might of the Moritoi', ['ADEPTUS CUSTODES', 'DREADNOUGHT']);
  const [source, target] = opening.models!;
  const keywords = ['ADEPTUS CUSTODES'];
  const ally = { ...source, id: '1-1-0-0', keywords, position: { x: 25, y: 24 } };
  opening.models!.push(ally);
  opening.armies![1]!.push({ name: 'Ally', models: [{ ...shooter, keywords }] });
  opening.shooting = { turn: 3, used: [source.id + ':0'] };
  const active = applyAction(opening, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const attack = (state: Snapshot) => {
    const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: ally.id, target: target.id, weapon: 0 }).state;
    return withRecordedMatchRandom([1, 6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot;
  };
  assert.deepEqual(attack(active)?.hitRerolls, [{ index: 0, value: 6, source: rule }]);
  const noAura = structuredClone(active);
  noAura.models![0].wounds = 0;
  assert.equal(attack(noAura)?.hitRerolls?.length ?? 0, 0);
  const distant = structuredClone(active);
  distant.models![0].position = { x: 30, y: 43 };
  assert.equal(attack(distant)?.hitRerolls?.length ?? 0, 0);
});

test('Siegebreaker Strike spends one CP to grant Ignores Cover to two Deep Strike arrivals', () => {
  const state = lethalFixture('Warpstrike Champions', ['HERETIC ASTARTES']);
  const [first] = state.models!;
  const second = { ...first, id: '1-1-0-0', unit: 'Second unit', position: { x: 20, y: 22 } };
  state.models!.push(second);
  state.arrivals = { '1-0': { round: 1, active: 1, method: 'reserve', deepStrike: true } };
  const use = { type: 'useRosterStratagem' as const, rule: 'Siegebreaker Strike' as const, units: ['1-0', '1-1'] };
  assert.throws(() => applyAction(state, [], 1, use), /Siegebreaker Strike/);
  state.arrivals['1-1'] = { ...state.arrivals['1-0'] };
  const prepared = applyAction(state, [], 1, use).state;
  assert.equal(prepared.scores?.[1]?.cp, 0);
  for (const model of [first, second]) assert.equal(attackBoostWeaponGrant(prepared, model, false)?.ignoresCover, true);
});

test('Portal of Spite adds two to the same-turn Deep Strike charge before declaration', () => {
  const state = lethalFixture('Warpstrike Champions', ['HERETIC ASTARTES']);
  state.phase = 3;
  const [source] = state.models!;
  const activate = { type: 'useRosterStratagem' as const, rule: 'Portal of Spite' as const, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, activate), /Portal of Spite/);
  state.arrivals = { '1-0': { round: 1, active: 1, method: 'reserve', deepStrike: true } };
  const roll = { type: 'rollCharge' as const, id: source.id, targets: ['2-0'] };
  const declared = withRecordedMatchRandom([3, 4], () => applyAction(state, [], 1, roll)).state;
  assert.throws(() => applyAction(declared, [], 1, activate), /Portal of Spite/);
  const ready = applyAction(state, [], 1, activate).state;
  const result = withRecordedMatchRandom([3, 4], () => applyAction(ready, [], 1, roll));
  assert.equal(result.state.charges?.['1-0'].bonus, 2);
  assert.equal(chargeLimit(result.state.charges!['1-0']), 9);
  assert.match(result.label, /3 \+ 4 \+ 2/);
});

const kraken = attackBoostStratagems['Kraken Rounds'];
for (const config of [kraken, ...(kraken.variants ?? []).map(variant => ({ ...kraken, ...variant }))]) test(
  'Kraken Rounds (' + config.detachment + ') extends the same weapon range for profile and server', () => {
    let state = lethalFixture(config.detachment, [...config.keywords]);
    state.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0], range: 12 }];
    state.armies![2]![0].models[0].toughness = 5;
    const [source, target] = state.models!;
    target.position = { x: 37, y: 20 };
    const use = { type: 'useRosterStratagem' as const, rule: 'Kraken Rounds' as const, units: ['1-0'] };
    const shot = { type: 'proposeShot' as const, attacker: source.id, target: target.id, weapon: 0 };
    assert.throws(() => applyAction(state, [], 1, shot));
    if (config.onShootingSelection) state = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
    const powered = applyAction(state, [], 1, use).state;
    assert.equal(boardModelProfile(powered, source)?.weapons?.[0].range, 18);
    assert.equal(boardModelProfile({ ...powered, phase: 3 }, source)?.weapons?.[0].range, 12);
    const pending = applyAction(powered, [], 1, shot).state;
    const result = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
    assert.equal(result.lastShot?.dicePools?.[0]?.wound.threshold, config.strengthBonus ? 4 : 5);
    assert.equal(result.lastShot?.dicePools?.[0]?.saves?.[0]?.ap, config.apBonus ? -1 : 0);
  });

for (const rule of ['Hellfire Rounds', 'Chaos Bane'] as const) {
  const base = attackBoostStratagems[rule];
  for (const config of [base, ...(base.variants ?? []).map(variant => ({ ...base, ...variant }))]) test(
    rule + ' (' + config.detachment + ') applies the exact Anti threshold to its matching target', () => {
    let state = lethalFixture(config.detachment, [...config.keywords]);
    const [source, target] = state.models!;
    const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
    if (config.onShootingSelection) state = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
    const activated = applyAction(state, [], 1, use).state;
    const critical = (keyword: string, devastating = false) => {
      const prepared = structuredClone(activated);
      prepared.models![1].keywords = [keyword];
      prepared.armies![2]![0].models[0].keywords = [keyword];
      if (devastating) prepared.armies![1]![0].models[0].weapons![0].keywords = ['Devastating Wounds'];
      const pending = applyAction(prepared, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
      return withRecordedMatchRandom([5, 4, 1, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0]?.wound.critical;
    };
    for (const anti of config.grants!.anti!) {
      const keyword = anti.keyword.startsWith('non-') ? 'INFANTRY' : anti.keyword;
      assert.equal(critical(keyword), anti.threshold);
      if (config.grants?.antiExcludesDevastating) assert.equal(critical(keyword, true), 6);
    }
    assert.equal(critical('VEHICLE'), 6);
  });
}

test('Destined by Fate pauses after a failed save and may prevent a later failed save in the same attack', () => {
  const state = lethalFixture('Grand Coven', ['THOUSAND SONS', 'PSYKER']);
  const [defender, attacker] = state.models!;
  state.active = 2;
  defender.wounds = defender.maxWounds = 4;
  state.armies![2]![0].models[0].weapons = [{ ...shooter.weapons![0], attacks: 2, damage: 2 }];
  const shot = { type: 'proposeShot' as const, attacker: attacker.id, target: defender.id, weapon: 0 };
  const pending = applyAction(state, [], 2, shot).state;
  const approve = (seed: number) => withEvaluationSeed(seed, () =>
    applyAction(pending, [], 1, { type: 'approve' })).state;
  function skipCommandReroll(opening: Snapshot) {
    return opening.attackRollWindow?.rule === 'Command Re-roll'
      ? applyAction(opening, [], 1, { type: 'resolveAttackRoll', choice: 'pass' }).state : opening;
  }
  const first = skipCommandReroll(approve(1104));
  assert.equal(first.attackRollWindow?.rule, 'Destined by Fate', JSON.stringify({ pending: first.pending, lastShot: first.lastShot, detachments: first.rosterDetachments }));
  assert.deepEqual(first.attackRollWindow?.diceStage, { rolls: [1], threshold: 5, ap: 0, index: 0 });
  assert.equal(first.scores?.[1]?.cp, 1);
  assert.throws(() => applyAction(first, [], 2, { type: 'resolveAttackRoll', choice: 'change' }));
  const second = applyAction(first, [], 1, { type: 'resolveAttackRoll', choice: 'keep' }).state;
  assert.equal(second.attackRollWindow?.diceStage?.index, 1);
  const restored = snapshot.parse(JSON.parse(JSON.stringify(second)));
  const final = applyAction(restored, [], 1, { type: 'resolveAttackRoll', choice: 'change' });
  assert.equal(final.state.scores?.[1]?.cp, 0);
  assert.equal(final.state.models?.[0].wounds, 2);
  assert.deepEqual(final.state.lastShot?.dicePools?.[0]?.damage.map(entry => entry.lost), [2, 0]);
  assert.match(final.label, /Destined by Fate.*Damage 0/);
  assert.notEqual(skipCommandReroll(approve(700)).attackRollWindow?.rule, 'Destined by Fate');
});

for (const [rule, detachment, keywords] of [
  ['Prime Target', 'Guardians of the Throne', ['ADEPTUS CUSTODES']],
  ['Soulsight', 'Armoured Warhost', ['AELDARI', 'VEHICLE']],
] as const) test(rule + ' (' + detachment + ') rerolls each roll type once and rerolls all damage dice', () => {
  const state = lethalFixture(detachment, [...keywords]);
  const [attacker, defender] = state.models!;
  state.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0], attacks: 2, strength: 12, damage: '2D6' }];
  const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  const chosen = applyAction(state, [], 1, { type: 'selectShootingUnit', id: attacker.id }).state;
  const activated = applyAction(chosen, [], 1, use).state;
  const pending = applyAction(activated, [], 1, { type: 'proposeShot', attacker: attacker.id, target: defender.id, weapon: 0 }).state;
  const approve = withEvaluationSeed(290, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  const choose = (opening: Snapshot, stage: string, index = 0) => {
    assert.equal(opening.attackRollWindow?.rule, rule);
    assert.equal(opening.attackRollWindow?.stage, stage);
    return withEvaluationSeed(290, () => applyAction(opening, [], 1, { type: 'resolveAttackRoll', choice: { rerollIndex: index } })).state;
  };
  const hit = choose(approve, 'hit');
  const wound = choose(hit, 'wound');
  const final = choose(wound, 'damage');
  assert.equal(final.attackRollWindow, undefined);
  assert.deepEqual(final.lastShot?.hitRerolls?.map(die => die.source), [rule]);
  assert.deepEqual(final.lastShot?.woundRerolls?.map(die => die.source), [rule]);
  const damage = final.lastShot?.dicePools?.[0]?.damageDice;
  assert.deepEqual(damage?.[0]?.rerolls.map(die => [die.index, die.source]), [[0, rule], [1, rule]]);
  assert.equal(damage?.[1]?.rerolls.length ?? 0, 0);
});

test('Threat-Cogitation Targeters rerolls separate Damage rolls only for allocated Monster/Vehicle models', () => {
  const rule = 'Threat-Cogitation Targeters';
  const state = lethalFixture('Eradication Cohort', ['SKITARII', 'VEHICLE']);
  const [source, target] = state.models!;
  target.wounds = target.maxWounds = 50;
  state.armies![1]![0].models[0].weapons = [{ ...shooter.weapons![0], attacks: 2, strength: 12, damage: '2D6' }];
  const ready = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const fire = (opening: Snapshot) => {
    const pending = applyAction(opening, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    return withEvaluationSeed(290, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  };
  const first = fire(ready);
  assert.equal(first.attackRollWindow?.rule, rule);
  const accept = (opening: Snapshot) => withEvaluationSeed(290,
    () => applyAction(opening, [], 1, { type: 'resolveAttackRoll', choice: { rerollIndex: 0 } })).state;
  const second = accept(first);
  assert.equal(second.attackRollWindow?.rule, rule);
  const finished = accept(second);
  assert.equal(finished.attackRollWindow, undefined);
  assert.equal(finished.lastShot?.dicePools?.[0]?.damageDice?.flatMap(roll => roll.rerolls).length, 4);
  const infantry = structuredClone(ready);
  infantry.models![1].keywords = ['INFANTRY'];
  infantry.armies![2]![0].models[0].keywords = ['INFANTRY'];
  assert.equal(fire(infantry).attackRollWindow, undefined);
});

test('Courageous Diversion opens before shooting and only penalises the closest eligible target', () => {
  const rule = 'Courageous Diversion' as const;
  const state = lethalFixture('Recon Element', ['ASTRA MILITARUM', 'INFANTRY']);
  state.active = 2;
  const [defender, source] = state.models!;
  const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  const ready = applyAction({ ...state, phaseOpening: '1:2:2' }, [], 1, use).state;
  assert.equal(ready.scores?.[1]?.cp, 0);
  assert.equal(feelNoPainThreshold(ready, defender), 6);
  const fire = (opening: Snapshot) => {
    const pending = applyAction(opening, [], 2, { type: 'proposeShot', attacker: source.id, target: defender.id, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 6, 1, 6], () => applyAction(pending, [], 1, { type: 'approve' })).state.lastShot;
  };
  const baseline = fire(state)?.dicePools?.[0]?.hit.threshold;
  assert.equal(fire(ready)?.dicePools?.[0]?.hit.threshold, baseline! + 1);
  const nearer = structuredClone(ready);
  nearer.models!.push({ ...defender, id: '1-1-0-0', position: { x: 26, y: 22 } });
  nearer.armies![1]!.push({ name: 'Closer', models: [shooter] });
  assert.equal(fire(nearer)?.dicePools?.[0]?.hit.threshold, baseline);
});

for (const rule of ['Benevolence of the Omnissiah', 'Machine Spirit Resurgent'] as const) test(rule + ' lasts through the opposing turn and expires at next Command', () => {
  const state = lethalFixture('Cohort Cybernetica', ['LEGIO CYBERNETICA']);
  const [source, target] = state.models!;
  const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  state.phase = 0;
  assert.throws(() => applyAction({ ...state, active: 2 }, [], 1, use), new RegExp(rule));
  if (rule === 'Machine Spirit Resurgent') {
    assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
    source.maxWounds = 4;
    source.wounds = 1;
  }
  const activated = applyAction(state, [], 1, use).state;
  assert.equal(activated.scores?.[1]?.cp, 0);
  assert.equal(rosterStratagemActive({ ...activated, active: 2, phase: 4 }, rule, source.id), true);
  const next = { ...activated, round: 2, phase: 0 };
  assert.equal(rosterStratagemActive(next, rule, source.id), false);
  if (rule === 'Benevolence of the Omnissiah') {
    assert.equal(feelNoPainThreshold(activated, source), 6);
    assert.equal(feelNoPainThreshold({ ...activated, active: 2, phase: 3 }, source, true), 5);
    assert.equal(feelNoPainThreshold(next, source, true), undefined);
  } else {
    const pending = applyAction({ ...activated, phase: 2 }, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    const resolved = withRecordedMatchRandom([1, 6, 1, 6, 6], () => applyAction(pending, [], 2, { type: 'approve' })).state;
    assert.equal(resolved.lastShot?.hitRerolls?.[0]?.source, rule);
    assert.equal(resolved.lastShot?.woundRerolls?.[0]?.source, rule);
  }
});

test('Court of the Phoenician can use Contemptuous Disregard on declared targets before rolling', () => {
  const rule = 'Contemptuous Disregard';
  const state = lethalFixture('Court of the Phoenician', ['EMPEROR’S CHILDREN'], 'Flawless Blades');
  state.active = 2;
  const [defender, source] = state.models!;
  state.armies![1]!.push(structuredClone(state.armies![1]![0]));
  state.models!.push({ ...defender, id: '1-1-0-0', position: { x: 20, y: 26 } });
  const shot = applyAction(state, [], 2, { type: 'proposeShot', attacker: source.id, target: defender.id, weapon: 0 }).state;
  assert.deepEqual(rosterStratagemTargets(shot, 1, rule, true).map(entry => entry.unit), ['1-0']);
  const use = (unit: string) => applyAction(shot, [], 1, { type: 'useRosterStratagem', rule, units: [unit] }).state;
  assert.throws(() => use('1-1'), /Недопустимые цели/);
  const protectedShot = use('1-0');
  assert.equal(protectedShot.scores?.[1]?.cp, 0);
  assert.equal(protectedShot.pending?.type, 'shot');
  assert.deepEqual(rosterStratagemTargets(protectedShot, 1, rule, true), []);
  const result = withRecordedMatchRandom([6, 6, 6], () => applyAction(protectedShot, [], 1, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0].wound.threshold, 4);
  assert.ok(rosterStratagemActive(result, rule, defender.id));
  assert.equal(rosterStratagemActive({ ...result, phase: 3 }, rule, defender.id), false);
});

test('Court of the Phoenician Contemptuous Disregard protects against higher Strength after pre-emptive activation', () => {
  const rule = 'Contemptuous Disregard' as const;
  const state = lethalFixture('Court of the Phoenician', ['EMPEROR’S CHILDREN']);
  state.active = 2;
  const [defender, source] = state.models!;
  const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  const active = applyAction(state, [], 1, use).state;
  const fire = (opening: Snapshot, strength: number) => {
    const prepared = structuredClone(opening);
    prepared.armies![2]![0].models[0].weapons![0].strength = strength;
    const pending = applyAction(prepared, [], 2, { type: 'proposeShot', attacker: source.id, target: defender.id, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state.lastShot;
  };
  assert.equal(fire(active, 4)?.dicePools?.[0]?.wound.threshold, 4);
  assert.equal(fire(active, 3)?.dicePools?.[0]?.wound.threshold, 4);
  assert.equal(fire(active, 4)?.dicePools?.[0]?.saves[0].ap, 0);
});

for (const rule of ['Baleful Halo', 'Bulwark Imperative', 'Incense Exhausts'] as const) test(rule + ' applies to the declared unit and a valid nearby support unit', () => {
  const card = attackDefenceStratagems[rule];
  const condition = card.partner!;
  const state = lethalFixture(card.detachment, [...card.keywords, ...(condition.sourceKeyword ? [condition.sourceKeyword] : [])]);
  const melee = !card.phases.includes(2);
  const [defender, source] = state.models!;
  state.scores![1]!.cp = card.cost;
  state.active = 2;
  state.phase = melee ? 4 : 2;
  state.armies![2]![0].models[0].weapons![0].range = melee ? null : 30;
  if (melee) {
    source.position = { x: 21, y: 20 };
    state.fightMovement = { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  }
  const keywords = [...condition.keywords];
  state.armies![1]!.push({ name: 'Support', models: [{ ...shooter, keywords }] });
  state.models!.push({ ...defender, id: '1-1-0-0', unit: 'Support', keywords, position: { x: 20, y: 25 } });
  const pending = applyAction(state, [], 2, { type: 'proposeShot', mode: melee ? 'melee' : undefined,
    attacker: source.id, target: defender.id, weapon: 0 }).state;
  const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0', '1-1'] };
  const distant = structuredClone(pending);
  distant.models![2].position = { x: 8, y: 8 };
  assert.throws(() => applyAction(distant, [], 1, use), new RegExp(rule));
  if (condition.required) assert.throws(() => applyAction(pending, [], 1, { ...use, units: ['1-0'] }), new RegExp(rule));
  else assert.equal(applyAction(pending, [], 1, { ...use, units: ['1-0'] }).state.scores?.[1]?.cp, 0);
  assert.throws(() => applyAction(pending, [], 1, { ...use, units: ['1-1', '1-0'] }), new RegExp(rule));
  const active = applyAction(pending, [], 1, use);
  assert.equal(active.state.scores?.[1]?.cp, 0);
  assert.equal(active.state.rosterStratagemEffects?.['Attack defence:1-1'], rule);
  if (card.invulnerable) assert.equal(phaseDefenceSave(active.state, '1-1-0-0'), card.invulnerable);
  const resolved = withRecordedMatchRandom([6, 6, 1], () => applyAction(active.state, [], 1, { type: 'approve' })).state;
  if (card.stealth) assert.equal(resolved.lastShot?.dicePools?.[0]?.hit.threshold, 4);
  if (card.woundPenalty) assert.equal(resolved.lastShot?.dicePools?.[0]?.wound.threshold, 4);
});

test('Pre-calibrated Purge Solution rerolls hits for the support unit only inside the enemy deployment zone', () => {
  const rule = 'Pre-calibrated Purge Solution' as const;
  const state = lethalFixture('Rad-Zone Corps', ['ADEPTUS MECHANICUS', 'BATTLELINE']);
  state.setup = { sideWinner: 2, defender: 2, ready: [1, 2] };
  state.layout = { id: 'zones', name: 'Zones', objectives: [], terrain: [], zones: {
    attacker: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 44 }, { x: 0, y: 44 }],
    defender: [{ x: 28, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 44 }, { x: 28, y: 44 }],
  } };
  const [source, target] = state.models!;
  const keywords = ['SKITARII'];
  const partner = { ...source, id: '1-1-0-0', keywords, position: { x: 20, y: 24 } };
  state.models!.push(partner);
  state.armies![1]!.push({ name: 'Skitarii', models: [{ ...shooter, keywords }] });
  const activated = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0', '1-1'] }).state;
  assert.equal(activated.scores?.[1]?.cp, 0);
  const fire = (opening: Snapshot) => {
    const pending = applyAction(opening, [], 1, { type: 'proposeShot', attacker: partner.id, target: target.id, weapon: 0 }).state;
    return withRecordedMatchRandom([1, 6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  };
  assert.deepEqual(fire(activated).lastShot?.hitRerolls, [{ index: 0, value: 6, source: rule }]);
  const outside = structuredClone(activated);
  outside.models![1].position = { x: 25, y: 20 };
  assert.equal(fire(outside).lastShot?.hitRerolls?.length ?? 0, 0);
});

for (const rule of ['Combined Fire', 'Servo-designators'] as const) test(rule + ' marks only a surviving target actually hit, spends CP, and benefits later shots', () => {
  const card = postShotStratagems[rule];
  const opening = lethalFixture(card.detachment, [card.keyword]);
  const [source, target] = opening.models!;
  opening.armies![2]![0].models[0].rules = ['Stealth'];
  opening.armies![2]![0].models[0].toughness = 6;
  for (const [index, keywords] of [[1, [card.keyword]], [2, ['INFANTRY']]] as const) {
    opening.models!.push({ ...source, id: `1-${index}-0-0`, keywords: [...keywords], position: { x: 20, y: 20 + index } });
    opening.armies![1]!.push({ name: `Ally ${index}`, models: [{ ...shooter, keywords: [...keywords] }] });
  }
  const attack = (state: Snapshot, attacker: string, hits = true) => {
    const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker, target: target.id, weapon: 0 }).state;
    return withEvaluationSeed(hits ? 1104 : 1, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  };
  assert.equal(attack(opening, source.id, false).postShotChoice, undefined);
  const result = attack(opening, source.id);
  assert.equal(result.postShotChoice?.[0]?.rule, rule);
  assert.deepEqual(result.postShotChoice?.[0]?.targets, ['2-0']);
  const paid = applyAction(result, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' });
  assert.equal(paid.state.scores?.[1]?.cp, 0);
  assert.match(paid.label, new RegExp(rule + '.*1 CP'));
  // Combined Fire expressly removes the Benefit of Cover. Servo-designators grants
  // the weapon ability Ignores Cover, which must not bypass December Stealth.
  assert.equal(attack(paid.state, '1-1-0-0').lastShot?.dicePools?.[0]?.hit.threshold, rule === 'Combined Fire' ? 3 : 4);
  assert.equal(attack(paid.state, '1-1-0-0').lastShot?.dicePools?.[0]?.wound.threshold, rule === 'Combined Fire' ? 4 : 5);
  assert.equal(attack(paid.state, '1-2-0-0').lastShot?.dicePools?.[0]?.hit.threshold, rule === 'Combined Fire' ? 3 : 4);
});

test('Death Begets Vengeance hates the killer only after the entire Death Company unit is lost', () => {
  const rule = 'Death Begets Vengeance';
  const state = lethalFixture('Wrath of the Doomed', ['DEATH COMPANY']);
  const [victim, opponent] = state.models!;
  victim.wounds = 1;
  state.active = 2;
  state.armies![2]![0].models[0].weapons![0].strength = 8;
  const ally = { ...victim, id: '1-1-0-0', wounds: 2, position: { x: 20, y: 24 } };
  state.models!.push(ally);
  state.armies![1]!.push({ name: 'Death Company', models: [{ ...shooter, keywords: ['DEATH COMPANY'] }] });
  const fireEnemy = (state: Snapshot) => {
    const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: opponent.id, target: victim.id, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  };
  const partial = structuredClone(state);
  partial.models!.push({ ...victim, id: '1-0-0-1', position: { x: 20, y: 22 }, wounds: 2 });
  assert.equal(fireEnemy(partial).postShotChoice?.[0]?.rule, undefined);
  const defeated = fireEnemy(state);
  assert.equal(defeated.postShotChoice?.[0]?.rule, rule);
  const marked = applyAction(defeated, [], 1, { type: 'resolvePostShotImpact', id: victim.id, target: '2-0' }).state;
  assert.equal(marked.scores?.[1]?.cp, 0);
  const nextRound = { ...snapshot.parse(marked), round: 3, active: 1 as const };
  assert.equal(activePostShotEffects(nextRound, opponent.id).some(effect => effect.rule === rule), true);
  const reply = (fixture: Snapshot) => {
    const pending = applyAction(fixture, [], 1, { type: 'proposeShot', attacker: ally.id, target: opponent.id, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 6, 6], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  };
  assert.equal(reply(nextRound)?.wound.threshold, 4);
  const normal = structuredClone(nextRound);
  normal.models!.find(model => model.id === ally.id)!.keywords = ['INFANTRY'];
  normal.armies![1]![1].models[0].keywords = ['INFANTRY'];
  assert.equal(reply(normal)?.wound.threshold, 5);
});

test('Animus Curse marks the killer after a Cryptek is destroyed and carries the reroll across rounds', () => {
  const rule = 'Animus Curse';
  const state = lethalFixture('Cryptek Conclave', ['CRYPTEK', 'NECRONS']);
  const [cryptek, enemy] = state.models!;
  state.active = 2;
  cryptek.wounds = 1;
  state.armies![2]![0].models[0].weapons![0].strength = 8;
  const ally = { ...cryptek, id: '1-1-0-0', wounds: 2, keywords: ['NECRONS'], position: { x: 20, y: 24 } };
  state.models!.push(ally);
  state.armies![1]!.push({ name: 'Immortals', models: [{ ...shooter, keywords: ['NECRONS'] }] });
  const pending = applyAction(state, [], 2, { type: 'proposeShot', attacker: enemy.id, target: cryptek.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.deepEqual(result.lastShot?.destroyed, [cryptek.id]);
  assert.equal(result.postShotChoice?.[0]?.rule, rule);
  const marked = applyAction(result, [], 1, { type: 'resolvePostShotImpact', id: cryptek.id, target: '2-0' });
  assert.equal(marked.state.scores?.[1]?.cp, 0);
  const next = applyAction({ ...marked.state, round: 2, active: 1 }, [], 1, { type: 'proposeShot', attacker: ally.id, target: enemy.id, weapon: 0 }).state;
  const fire = withRecordedMatchRandom([2, 6, 6, 1], () => applyAction(next, [], 2, { type: 'approve' })).state;
  assert.deepEqual(fire.lastShot?.hitRerolls, [{ index: 0, value: 6, source: rule }]);
});

test('Conquerors Without Mercy tests enemy units within 6″ after destroying a unit', () => {
  const rule = 'Conquerors Without Mercy' as const;
  const state = lethalFixture('Traitoris Lance', ['CHAOS KNIGHTS']);
  const [source, target] = state.models!;
  state.phase = 4;
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  state.charges = { '1-0': { phase: '1:1:3', moved: true, successful: true, dice: [4, 4] } };
  state.armies![1]![0].models[0].weapons![0].range = null;
  target.position = { x: 21, y: 20 };
  target.wounds = 1;
  for (const [index, x] of [[1, 26], [2, 35]] as const) {
    state.models!.push({ ...target, id: `2-${index}-0-0`, wounds: 2, position: { x, y: 20 } });
    state.armies![2]!.push({ name: `Enemy ${index}`, models: [shooter] });
  }
  const active = applyAction(state, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const pending = applyAction(active, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: target.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([6, 6, 1, 1, 1], () => applyAction(pending, [], 2, { type: 'approve' }));
  assert.deepEqual(result.state.lastShot?.destroyed, [target.id]);
  assert.deepEqual(result.state.battleShockResults?.filter(check => check.rule === rule).map(check => check.unit), ['2-1']);
  assert.equal(result.state.models?.find(model => model.id === '2-1-0-0')?.battleShocked, true);
});

for (const rule of ['Fields of Fire', 'Binharic Offence', 'Symbiotic Destruction', 'Focused Fire'] as const) test(rule + ' requires a valid pair and one declared enemy', () => {
  const card = attackBoostStratagems[rule];
  const [first, second] = card.pairKeywords!;
  const state = lethalFixture(card.detachment, [first]);
  const [attacker, defender] = state.models!;
  state.scores![1]!.cp = card.cost;
  if (card.openingPhase) state.phaseOpening = '1:1:2';
  for (const [index, keyword] of [[1, second], [2, first]] as const) {
    state.models!.push({ ...attacker, id: `1-${index}-0-0`, keywords: [keyword] });
    state.armies![1]!.push({ name: 'Unit ' + index, models: [{ ...shooter, keywords: [keyword] }] });
  }
  const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0', '1-1'], enemyTarget: '2-0' };
  assert.throws(() => applyAction(state, [], 1, { ...use, units: ['1-0'] }), new RegExp(rule));
  assert.throws(() => applyAction(state, [], 1, { ...use, enemyTarget: undefined }), new RegExp(rule));
  if (rule === 'Fields of Fire') assert.throws(() => applyAction(state, [], 1, { ...use, units: ['1-0', '1-2'] }), new RegExp(rule));
  if (card.openingPhase) assert.throws(() => applyAction({ ...state, shootingSelection: { unit: '1-2', phase: '1:1:2' } }, [], 1, use), new RegExp(rule));
  if (card.pairEnemyInRange) {
    const distant = structuredClone(state);
    distant.models![2].position = { x: 5, y: 45 };
    assert.throws(() => applyAction(distant, [], 1, use), new RegExp(rule));
  }
  const active = applyAction(state, [], 1, use);
  assert.equal(active.state.scores?.[1]?.cp, 0);
  assert.match(active.label, new RegExp(rule));
  const other = { ...defender, id: '2-1-0-0', name: 'Alternative' };
  active.state.models!.push(other);
  active.state.armies![2]!.push({ name: 'Alternative', models: [enemy] });
  for (const source of [attacker, state.models![2]]) {
    const pending = applyAction(active.state, [], 1, { type: 'proposeShot', attacker: source.id, target: defender.id, weapon: 0 }).state;
    const roll = withRecordedMatchRandom(card.reroll ? [6, 1, 6, 1] : [6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
    if (card.reroll) assert.deepEqual(roll.lastShot?.woundRerolls, [{ index: 0, value: 6, source: rule }]);
    else assert.equal(roll.lastShot?.dicePools?.[0]?.saves[0].ap, -1);
    assert.equal(attackBoostRollEffects(active.state, source, [other], shooter.weapons![0])?.apBonus ?? false, false);
    if (card.onlyMarkedEnemy) {
      assert.throws(() => applyAction(active.state, [], 1,
        { type: 'proposeShot', attacker: source.id, target: other.id, weapon: 0 }), new RegExp(rule));
      assert.throws(() => applyAction(active.state, [], 1,
        { type: 'declareManualAttack', id: source.id, targets: ['2-0', '2-1'] }), new RegExp(rule));
    }
  }
});

for (const rule of ['Encroaching Darkness', 'Dark Harvest'] as const) test(rule + ' supports one unit or the approved pair', () => {
  const card = attackBoostStratagems[rule];
  const [first, second] = rule === 'Encroaching Darkness' ? [...card.pairKeywords!].reverse() : card.pairKeywords!;
  const state = lethalFixture(card.detachment, [...card.keywords, first]);
  const [attacker, target] = state.models!;
  if (card.openingPhase) {
    state.phase = 4;
    state.phaseOpening = '1:1:4';
  }
  for (const [index, tag] of [[1, second], [2, card.openingPhase ? 'DRUKHARI' : first]] as const) {
    const keywords = [...card.keywords, tag];
    state.models!.push({ ...attacker, id: `1-${index}-0-0`, keywords });
    state.armies![1]!.push({ name: 'Unit ' + index, models: [{ ...shooter, keywords }] });
  }
  if (card.reserveArrival) state.arrivals = Object.fromEntries(['1-0', '1-1', '1-2'].map(unit =>
    [unit, { round: 1, active: 1, method: 'reserve' as const }]));
  const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0', '1-1'] };
  assert.equal(applyAction(state, [], 1, { ...use, units: ['1-2'] }).state.scores?.[1]?.cp, 0);
  assert.throws(() => applyAction(state, [], 1, { ...use, units: ['1-0', '1-2'] }), new RegExp(rule));
  if (card.openingPhase) assert.throws(() => applyAction({ ...state, phaseOpening: undefined }, [], 1, use), new RegExp(rule));
  const active = applyAction(state, [], 1, use);
  assert.equal(active.state.scores?.[1]?.cp, 0);
  assert.equal(attackBoostWeaponGrant(active.state, active.state.models![2], state.phase === 4, [target])?.ignoresCover ?? false,
    !!card.grants?.ignoresCover);
  assert.equal(attackBoostWeaponGrant(active.state, active.state.models![2], state.phase === 4, [target])?.lethalHits ?? false,
    !!card.grants?.lethalHits);
});

test('Blades From Beyond gives Interceptor Squad Lance at Fight selection only after a Charge move', () => {
  const rule = 'Blades From Beyond' as const;
  const state = lethalFixture('Immaterial Interdiction', ['INTERCEPTOR SQUAD']);
  state.phase = 4;
  const [attacker, target] = state.models!;
  target.position = { x: 21, y: 20 };
  const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  state.charges = { '1-0': { phase: '1:1:3', moved: true, successful: true, dice: [4, 4] } };
  const active = applyAction(state, [], 1, use);
  assert.equal(active.state.fightActivation?.unit, '1-0');
  assert.deepEqual(attackBoostWeaponGrant(active.state, attacker, true, [target]), { lance: true, sustainedHits: undefined });
});

for (const rule of ['Courage and Honour!', 'Might of angels', 'Unbridled Feroicity'] as const) {
  const card = attackBoostStratagems[rule];
  for (const keywords of card.anyKeyword?.map(keyword => [keyword]) ?? [[...card.keywords]]) {
    test(rule + ' activates Fight selection and grants melee Lance to ' + keywords.join(', '), () => {
      const state = lethalFixture(card.detachment, keywords);
      const [attacker, defender] = state.models!;
      defender.position = { x: 21, y: 20 };
      const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
      assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
      state.phase = 4;
      const used = applyAction(state, [], 1, use).state;
      assert.equal(used.fightActivation?.unit, '1-0');
      assert.equal(used.scores?.[1]?.cp, 0);
      assert.equal(attackBoostWeaponGrant(used, attacker, true, [defender])?.lance, true);
      assert.equal(attackBoostWeaponGrant(used, attacker, false, [defender])?.lance, undefined);
      const wrongKeywords = lethalFixture(card.detachment, ['INFANTRY']);
      wrongKeywords.phase = 4;
      wrongKeywords.models![1].position = defender.position;
      assert.throws(() => applyAction(wrongKeywords, [], 1, use), new RegExp(rule));
    });
  }
}

test('Ordo Xenos Dragonfire Rounds lets Deathwatch Infantry shoot after Advancing while Stealth retains Cover', () => {
  const rule = 'Dragonfire Rounds';
  const opening = lethalFixture('Ordo Xenos, Alien Hunters', ['DEATHWATCH', 'INFANTRY']);
  opening.advances = { '1-0': { roll: 4, turn: 3 } };
  opening.armies![2]![0].models[0].rules = ['Stealth'];
  const [attacker, defender] = opening.models!;
  const shot = { type: 'proposeShot' as const, attacker: attacker.id, target: defender.id, weapon: 0 };
  assert.throws(() => applyAction(opening, [], 1, shot), /Advance/);
  const active = applyAction(opening, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  assert.equal(active.scores?.[1]?.cp, 0);
  assert.deepEqual(attackBoostWeaponGrant(active, attacker, false, [defender]), { assault: true, ignoresCover: true, sustainedHits: undefined });
  const pending = applyAction(active, [], 1, shot).state;
  const rolled = withRecordedMatchRandom([6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot;
  assert.equal(rolled?.dicePools?.[0]?.hit.threshold, 4);
  assert.equal(rolled?.woundRerolls?.length ?? 0, 0);
});

for (const rule of ['Emissaries of Ynnead', 'Prioritised Victim', 'Crucible of Battle'] as const) test(rule + ' opens after attack targeting, before approval', () => {
  const card = attackBoostStratagems[rule];
  const state = lethalFixture(card.detachment, [...card.keywords, ...(card.anyKeyword?.slice(0, 1) ?? [])]);
  const melee = !card.phases.includes(2);
  const [source, target] = state.models!;
  if (melee) {
    state.phase = 4;
    state.armies![1]![0].models[0].weapons![0].range = null;
    state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    target.position = { x: 21, y: 20 };
  }
  const use = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  const attack = { type: 'proposeShot' as const, attacker: source.id, target: target.id, mode: melee ? 'melee' as const : undefined, weapon: 0 };
  assert.throws(() => applyAction(state, [], 1, use), new RegExp(rule));
  if (card.targetKeywords) {
    const normal = applyAction(state, [], 1, attack).state;
    assert.throws(() => applyAction(normal, [], 1, use), new RegExp(rule));
    target.keywords = [...(target.keywords ?? []), card.targetKeywords[0]];
  }
  if (card.afterTargetWithin !== undefined) {
    const far = applyAction(state, [], 1, attack).state;
    assert.throws(() => applyAction(far, [], 1, use), new RegExp(rule));
    target.position = { x: 27, y: 20 };
  }
  if (card.upgradeRerollBelowStartingStrength) source.wounds = 1;
  const pending = applyAction(state, [], 1, attack).state;
  const manual = applyAction(state, [], 1, { type: 'declareManualAttack', id: source.id,
    targets: ['2-0'], melee: melee || undefined }).state;
  assert.ok(manual.manualAttack);
  assert.throws(() => applyAction(manual, [], 2, { type: 'declineAttackStratagem' }));
  const manualSkipped = applyAction(manual, [], 1, { type: 'declineAttackStratagem' }).state;
  assert.equal(manualSkipped.manualAttack?.attackStratagemDeclined, true);
  assert.throws(() => applyAction(manualSkipped, [], 1, use), new RegExp(rule));
  const manualActive = applyAction(manual, [], 1, use).state;
  assert.equal(manualActive.scores?.[1]?.cp, 0);
  assert.ok(manualActive.manualAttack);
  assert.throws(() => applyAction(pending, [], 2, { type: 'approve' }), /стратагему/);
  assert.throws(() => applyAction(pending, [], 2, { type: 'declineAttackStratagem' }));
  const skipped = applyAction(pending, [], 1, { type: 'declineAttackStratagem' }).state;
  assert.throws(() => applyAction(skipped, [], 1, use), new RegExp(rule));
  const active = applyAction(pending, [], 1, use);
  assert.equal(active.state.scores?.[1]?.cp, 0);
  const recorded = card.upgradeRerollBelowStartingStrength ? [2, 6, 6, 1] : [1, 6, 1, 6, 1];
  const result = withRecordedMatchRandom(recorded, () => applyAction(active.state, [], 2, { type: 'approve' })).state;
  assert.deepEqual(result.lastShot?.hitRerolls, [{ index: 0, value: 6, source: rule }]);
  if (card.targetKeywords || card.afterTargetWithin !== undefined) {
    assert.deepEqual(result.lastShot?.woundRerolls, [{ index: 0, value: 6, source: rule }]);
  }
});

for (const count of [2, 4]) test('bot assigns ' + count + ' automatic wounds for Lethal Hits at the roll window', () => {
  const state = lethalFixture('Test', ['INFANTRY']);
  const weapon = state.armies![1]![0].models[0].weapons![0];
  weapon.keywords = ['Lethal Hits'];
  weapon.attacks = count;
  state.scores = {};
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: state.models![0].id,
    target: state.models![1].id, weapon: 0 }).state;
  const decide = (s: Snapshot, seat: Seat, action: Command['action']) =>
    applyAction(s, [], seat, action, [], undefined, false, false, false, undefined, undefined, undefined, [1, 2]);
  const paused = withEvaluationSeed(1573, () => decide(pending, 2, { type: 'approve' })).state;
  assert.equal(paused.attackRollWindow?.stage, 'lethalHits');
  assert.equal(paused.attackRollWindow.lethalCriticalHits, count);
  const choices = (actor: Seat) => candidates({ state: paused, turnStart: state, actor, layouts: [] });
  assert.deepEqual(choices(2), []);
  assert.throws(() => decide(paused, 1, { type: 'resolveAttackRoll', choice: 'change' }), /Lethal Hits/);
  const [option] = choices(1);
  assert.deepEqual(option.action, { type: 'resolveAttackRoll', choice: { lethalAutoWounds: count } });
  const done = withEvaluationSeed(42, () => decide(paused, 1, option.action)).state;
  assert.equal(done.attackRollWindow, undefined);
  assert.equal(done.lastShot?.dicePools?.[0].automaticWounds, count);
  assert.equal(done.lastShot?.dicePools?.[0].wound.rolls.length, 0);
});

test('Rites of Reanimation protects the attached group and its surviving Technomancer, not a separate return', async () => {
  const { prepareRoster } = await import('../apps/server/roster.ts');
  const card = async (name: string, model: string, number: number, weapon: string) => (await prepareRoster({armyData:{card:{
    name,models:{models:{body:{name:model,number,weapons:[{name:weapon,number}]}}},
  }}}))[0];
  const [warriors,technomancer] = await Promise.all([
    card('Necron Warriors', 'Necron Warrior', 10, 'Gauss flayer'),
    card('Technomancer', 'Technomancer', 1, 'Staff of light'),
  ]);
  const state = applyAction(initial, [], 1, {type:'setRoster',roster:[warriors,{...technomancer,attachedTo:0},technomancer]}).state;
  state.models!.forEach((m,i)=>{m.position={x:20+i,y:20};});
  const [body,attached,solo] = [state.models![0],...state.models!.filter(m=>m.name==='Technomancer')];
  assert.equal(feelNoPainThreshold(state,body),5);
  assert.equal(feelNoPainThreshold(state,attached),5);
  assert.equal(feelNoPainThreshold(state,solo),undefined);
  const detachedLeader=structuredClone(state);
  detachedLeader.models!.filter(m=>m.name!=='Technomancer').forEach(m=>{m.wounds=0;m.position=null;});
  assert.equal(feelNoPainThreshold(detachedLeader,detachedLeader.models!.find(m=>m.id===attached.id)!),5);
  attached.wounds=0;
  attached.position=null;
  assert.equal(feelNoPainThreshold(state,body),undefined);
});

test('Master Chronomancer grants the attached group a 4++ only while its own Orikan lives', async () => {
  const { prepareRoster } = await import('../apps/server/roster.ts');
  const card = async (name: string, model: string, number: number, ...weapons: string[]) => (await prepareRoster({armyData:{card:{
    name,models:{models:{body:{name:model,number,weapons:weapons.map(name=>({name,number}))}}},
  }}}))[0];
  const [warriors,orikan,overlord]=await Promise.all([
    card('Necron Warriors','Necron Warrior',10,'Gauss flayer','Close combat weapon'),
    card('Orikan the Diviner','Orikan the Diviner',1,'Staff of Tomorrow'),
    card('Overlord','Overlord',1,'Overlord’s blade','tachyon arrow'),
  ]);
  const make=(joined:boolean)=>applyAction(initial, [], 1, {type:'setRoster',roster:[
    warriors,{...overlord,attachedTo:0},joined?{...orikan,attachedTo:0}:orikan,warriors,
  ]}).state;
  const place=(s:Snapshot)=>s.models!.forEach((m,i)=>{m.position={x:20+i,y:20};});
  const s=make(true);place(s);
  const [body,other]=s.models!.filter(m=>m.name==='Necron Warrior'&&m.id.split('-').at(-1)==='0');
  const support=s.models!.find(m=>m.name==='Orikan the Diviner')!;
  const leader=s.models!.find(m=>m.name==='Overlord')!;
  assert.equal(boardModelProfile(s,body)?.invulnerable,4);
  assert.equal(boardModelProfile(s,other)?.invulnerable,undefined);
  leader.wounds=0;leader.position=null;
  assert.equal(boardModelProfile(s,body)?.invulnerable,4);
  support.wounds=0;support.position=null;
  assert.equal(boardModelProfile(s,body)?.invulnerable,undefined);
  const control=make(false);place(control);
  assert.equal(boardModelProfile(control,control.models![0])?.invulnerable,undefined);
  const solo=control.models!.find(m=>m.name==='Orikan the Diviner')!;
  assert.equal(boardModelProfile(control,solo)?.invulnerable,4);
});

test('Long-range Scout is a Designation Force upgrade for Scout Sentinels only', async () => {
  const { prepareRoster } = await import('../apps/server/roster.ts');
  const upgrade='Long-range Scout (Upgrade)';
  const card=async(name:string,model:string,number:number,...weapons:string[])=>(await prepareRoster({armyData:{unit:{
    name,enhancements:[{name:upgrade}],models:{models:{body:{name:model,number,weapons:weapons.map(name=>({name,number}))}}},
  }}}))[0];
  const [scout,armoured,chimera]=await Promise.all([
    card('Scout Sentinels','Scout Sentinels',2,'Lascannon','Close combat weapon'),
    card('Armoured Sentinels','Armoured Sentinel',1,'Lascannon','Close combat weapon'),
    card('Chimera','Chimera',1,'Multi-laser','Armoured tracks'),
  ]);
  const add=(unit:typeof scout,detachment:string)=>applyAction(initial,[],1,{
    type:'setRoster',roster:[unit],armyFaction:'Astra Militarum',detachments:[detachment],
  }).state;
  for(const unit of [armoured,chimera]){
    assert.throws(()=>add(unit,'Designation Force'),/Long-range Scout.*только.*Scout Sentinels/);
    assert.doesNotThrow(()=>add({...unit,enhancements:[]},'Designation Force'));
  }
  assert.throws(()=>add(scout,'Combined Arms'),/Long-range Scout.*Designation Force/);
  const state=add(scout,'Designation Force');
  assert.equal(state.models?.length,2);
  assert.ok(state.models?.every(m=>boardModelProfile(state,m)?.rules?.includes('Infiltrators')));
  assert.throws(()=>applyAction(state,[],1,{type:'setRosterDetachments',detachments:['Combined Arms']}),/Long-range Scout.*Designation Force/);
  const control=add({...scout,enhancements:[]},'Combined Arms');
  assert.ok(control.models?.every(m=>!boardModelProfile(control,m)?.rules?.includes('Infiltrators')));
});

test('Recon Star is a Designation Force upgrade for Astra Militarum infantry platoons only', async () => {
  const { prepareRoster } = await import('../apps/server/roster.ts');
  const upgrade='Recon Star (Upgrade)';
  const card=async(name:string,model:string,number:number,...weapons:string[])=>(await prepareRoster({armyData:{unit:{
    name,enhancements:[{name:upgrade}],models:{models:{body:{name:model,number,weapons:weapons.map(name=>({name,number}))}}},
  }}}))[0];
  const [platoon,ratlings,scout,chimera]=await Promise.all([
    card('Cadian Shock Troops','Shock Trooper',10,'Lasgun','Close combat weapon'),
    card('Ratlings','Ratling Sniper',5,'Sniper rifle','Close combat weapon'),
    card('Scout Sentinels','Scout Sentinels',1,'Lascannon','Close combat weapon'),
    card('Chimera','Chimera',1,'Multi-laser','Armoured tracks'),
  ]);
  const add=(unit:typeof platoon,detachment:string)=>applyAction(initial,[],1,{
    type:'setRoster',roster:[unit],armyFaction:'Astra Militarum',detachments:[detachment],
  }).state;
  for(const unit of [ratlings,scout,chimera]){
    assert.throws(()=>add(unit,'Designation Force'),/Recon Star.*ASTRA MILITARUM INFANTRY PLATOON/);
    assert.doesNotThrow(()=>add({...unit,enhancements:[]},'Designation Force'));
  }
  assert.throws(()=>add(platoon,'Combined Arms'),/Recon Star.*Designation Force/);
  const legal=add(platoon,'Designation Force');
  assert.deepEqual(legal.armies?.[1]?.[0].enhancements,[upgrade]);
  assert.throws(()=>applyAction(legal,[],1,{type:'setRosterDetachments',detachments:['Combined Arms']}),/Recon Star.*Designation Force/);
});

test('Veteran Sharpshooters cannot boost the unit already declared in an external shooting attack', () => {
  const rule = 'Veteran Sharpshooters';
  const state = lethalFixture('Grizzled Company', ['ASTRA MILITARUM', 'VEHICLE'], 'Chimera');
  const [shooter] = state.models!;
  state.armies![1]!.push(structuredClone(state.armies![1]![0]));
  const alternate = { ...shooter, id: '1-1-0-0', position: { x: 20, y: 26 } };
  state.models!.push(alternate);
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } as const;
  const boost = (unit: string) => ({ ...use, units: [unit] });
  assert.ok(rosterStratagemTargets(state, 1, rule).some(entry => entry.unit === '1-0'));
  const declared = applyAction(state, [], 1, { type: 'declareManualAttack', id: shooter.id, targets: ['2-0'] }).state;
  assert.equal(declared.manualAttack?.unit, '1-0');
  assert.throws(() => applyAction(declared, [], 1, boost('1-0')), /Veteran Sharpshooters/);
  assert.equal(declared.scores?.[1]?.cp, 1);
  const paidOther = applyAction(declared, [], 1, boost('1-1')).state;
  assert.equal(paidOther.manualAttack?.unit, '1-0');
  assert.equal(paidOther.scores?.[1]?.cp, 0);
  assert.equal(attackBoostWeaponGrant(paidOther, alternate, false)?.ignoresCover, true);
  assert.notEqual(attackBoostWeaponGrant(paidOther, shooter, false)?.ignoresCover, true);
  const cancelled = applyAction(declared, [], 1, { type: 'cancelManualAttack' }).state;
  assert.equal(cancelled.manualAttack, undefined);
  const paidBefore = applyAction(cancelled, [], 1, boost('1-0')).state;
  assert.equal(attackBoostWeaponGrant(paidBefore, shooter, false)?.ignoresCover, true);
  assert.notEqual(attackBoostWeaponGrant({ ...paidBefore, phase: 3 }, shooter, false)?.ignoresCover, true);
});

test('Low Profile exempts the newest shot without discarding an attack in the previous turn', async () => {
  const { recordRangedAttackTurn, cpTurn } = await import('@techlab/protocol');
  const state = lethalFixture('Abhuman Auxiliaries', ['ASTRA MILITARUM', 'RATLINGS', 'INFANTRY']);
  state.round = 2;
  state.firstPlayer = 1;
  const rect = (x: number, y: number, right: number, bottom: number) => [
    { x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom },
  ];
  state.layout = { id: 'ruin', name: 'Ruin', objectives: [], terrainAreas: [rect(19, 18, 23, 22)],
    terrain: [{ name: 'Wall', category: 'dense', height: 4, polygon: rect(21.6, 21.5, 23, 22), platforms: [] }] };
  const [attacker] = state.models!;
  const last = { '1-0': 4 };
  state.lastRangedAttackTurn = last;
  assert.equal(isHidden(state, attacker), false);
  recordRangedAttackTurn(state, '1-0');
  recordRangedAttackTurn(state, '1-0');
  assert.deepEqual(last, { '1-0': 4 }); // A projected AI shot must not mutate its source.
  assert.equal(state.previousRangedAttackTurn?.['1-0'], 4);
  const onlyNewExempt = { ...state, rosterStratagemEffects: { 'Low Profile Hidden:1-0': String(cpTurn(state)) } };
  assert.equal(isHidden(onlyNewExempt, attacker), false);
  assert.equal(isHidden({ ...onlyNewExempt, active: 2 }, attacker), true);
  assert.equal(isHidden(snapshot.parse(onlyNewExempt), attacker), false);
  const firstWasExempt = { ...onlyNewExempt, tauHiddenShots: { '1-0': 4 } };
  assert.equal(isHidden(firstWasExempt, attacker), true);
});


test('Transcendent Celerity cannot boost the unit already declared in an external shooting attack', () => {
  const rule = 'Transcendent Celerity';
  const state = lethalFixture('Xenocreed Congregation', ['GENESTEALER CULTS', 'ACOLYTE HYBRIDS', 'INFANTRY'], 'Acolyte Hybrids');
  const [shooter] = state.models!;
  state.armies![1]!.push(structuredClone(state.armies![1]![0]));
  const alternate = { ...shooter, id: '1-1-0-0', position: { x: 20, y: 26 } };
  state.models!.push(alternate);
  const use = { type: 'useRosterStratagem', rule, units: ['1-0'] } as const;
  const boost = (unit: string) => ({ ...use, units: [unit] });
  assert.ok(rosterStratagemTargets(state, 1, rule).some(entry => entry.unit === '1-0'));
  const declared = applyAction(state, [], 1, { type: 'declareManualAttack', id: shooter.id, targets: ['2-0'] }).state;
  assert.equal(declared.manualAttack?.unit, '1-0');
  assert.throws(() => applyAction(declared, [], 1, boost('1-0')), /Transcendent Celerity/);
  assert.equal(declared.scores?.[1]?.cp, 1);
  const paidOther = applyAction(declared, [], 1, boost('1-1')).state;
  assert.equal(paidOther.manualAttack?.unit, '1-0');
  assert.equal(paidOther.scores?.[1]?.cp, 0);
  assert.equal(attackBoostWeaponGrant(paidOther, alternate, false)?.assault, true);
  assert.notEqual(attackBoostWeaponGrant(paidOther, shooter, false)?.assault, true);
  const cancelled = applyAction(declared, [], 1, { type: 'cancelManualAttack' }).state;
  assert.equal(cancelled.manualAttack, undefined);
  const paidBefore = applyAction(cancelled, [], 1, boost('1-0')).state;
  assert.equal(attackBoostWeaponGrant(paidBefore, shooter, false)?.assault, true);
  assert.notEqual(attackBoostWeaponGrant({ ...paidBefore, phase: 3 }, shooter, false)?.assault, true);
});

test('Frenzied Devotion cannot boost the unit selected for an external melee attack', () => {
  const rule = 'Frenzied Devotion';
  const state = lethalFixture('Xenocreed Congregation', ['GENESTEALER CULTS','ACOLYTE HYBRIDS','INFANTRY'], 'Acolyte Hybrids');
  state.phase = 4;
  const [source, target] = state.models!;
  source.position = { x: 20, y: 20 };
  target.position = { x: 22, y: 20 };
  state.armies![1]![0].models[0].weapons![0].range = null;
  const alternate = { ...source, id:'1-1-0-0', position:{ x:20, y:21.5 } };
  state.armies![1]!.push(structuredClone(state.armies![1]![0]));
  state.models!.push(alternate);
  state.fightMovement = { phase:'1:1:4', pileIn:{passes:[1,2],moved:[]},consolidate:{passes:[],moved:[]} };
  const boost = (unit:string) => ({type:'useRosterStratagem' as const,rule: rule as 'Frenzied Devotion',units:[unit]});
  const declared = applyAction(state,[],1,{type:'declareManualAttack',id:source.id,melee:true,targets:['2-0']}).state;
  assert.equal(declared.manualAttack?.unit,'1-0');
  assert.throws(()=>applyAction(declared,[],1,boost('1-0')),/Frenzied Devotion/);
  assert.equal(declared.scores?.[1]?.cp,1);
  const other=applyAction(declared,[],1,boost('1-1')).state;
  assert.equal(attackBoostWeaponGrant(other,alternate,true)?.hazardous,true);
  assert.notEqual(attackBoostWeaponGrant(other,source,true)?.hazardous,true);
  const cancelled=applyAction(declared,[],1,{type:'cancelManualAttack'}).state;
  const paid=applyAction(cancelled,[],1,boost('1-0')).state;
  assert.equal(attackBoostWeaponGrant(paid,source,true)?.hazardous,true);
  assert.notEqual(attackBoostWeaponGrant({...paid,phase:0},source,true)?.hazardous,true);
});

test('Symbiotic Destruction cannot select either partner after an external shooting declaration', () => {
  const rule = 'Symbiotic Destruction';
  const state = lethalFixture('Brood Brothers Auxilia', ['GENESTEALER CULTS']);
  const [cult] = state.models!;
  const guard = { ...cult, id: '1-1-0-0', keywords: ['ASTRA MILITARUM'], position: { x:20, y:22 } };
  const other = { ...cult, id: '1-2-0-0', position: { x:20, y:24 } };
  state.models!.push(guard, other);
  state.armies![1]!.push({ name:'Guard', models:[{...shooter, keywords:['ASTRA MILITARUM']}] },
    { name:'Other Cult', models:[{...shooter, keywords:['GENESTEALER CULTS']}] });
  const buy = (units: string[]) => ({type:'useRosterStratagem' as const,rule: rule as 'Symbiotic Destruction',units,enemyTarget:'2-0'});
  for (const unit of [cult,guard]) {
    const declared = applyAction(state,[],1,{type:'declareManualAttack',id:unit.id,targets:['2-0']}).state;
    assert.equal(declared.manualAttack?.unit,unit.id.split('-').slice(0,2).join('-'));
    for (const units of [['1-0','1-1'],['1-1','1-0']]) {
      assert.throws(()=>applyAction(declared,[],1,buy(units)), /Symbiotic Destruction/);
      assert.equal(declared.scores?.[1]?.cp,1);
      const cancelled=applyAction(declared,[],1,{type:'cancelManualAttack'}).state;
      assert.equal(applyAction(cancelled,[],1,buy(units)).state.scores?.[1]?.cp,0);
    }
    if (unit === cult) assert.equal(applyAction(declared,[],1,buy(['1-1','1-2'])).state.scores?.[1]?.cp,0);
  }
});

test('Primed and Readied December: 1 CP, selected shooting unit only, strength not critical threshold', () => {
  const rule = 'Primed and Readied' as const;
  const state = lethalFixture('Host of Ascension', ['GENESTEALER CULTS', 'INFANTRY']);
  const [source, target] = state.models!;
  const buy = { type: 'useRosterStratagem' as const, rule, units: ['1-0'] };
  state.armies![1]![0].models[0].weapons![0].strength = 3;
  state.armies![2]![0].models[0].toughness = 4;
  assert.throws(() => applyAction(state, [], 1, buy), /Primed and Readied/);
  const selected = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  const declared = applyAction(selected, [], 1, { type: 'declareManualAttack', id: source.id, targets: ['2-0'] }).state;
  assert.throws(() => applyAction(declared, [], 1, buy), /Primed and Readied/);
  const cancelled = applyAction(declared, [], 1, { type: 'cancelManualAttack' }).state;
  const paid = applyAction(cancelled, [], 1, buy).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  const effects = attackBoostRollEffects(paid, source, [target], state.armies![1]![0].models[0].weapons![0]);
  assert.equal(effects?.strengthBonus, 1);
  assert.equal(effects?.criticalHit, undefined);
  assert.throws(() => applyAction(paid, [], 1, buy), /Primed and Readied/);
});

test('Primed and Readied December: Fight selection cannot be reopened after external targeting', () => {
  const rule = 'Primed and Readied' as const;
  const state = lethalFixture('Host of Ascension', ['GENESTEALER CULTS', 'INFANTRY']);
  state.phase = 4;
  const [source,target] = state.models!;
  target.position = {x:21,y:20};
  state.armies![1]![0].models[0].weapons![0].range = null;
  state.fightMovement = {phase:'1:1:4',pileIn:{passes:[1,2],moved:[]},consolidate:{passes:[],moved:[]}};
  const buy = {type:'useRosterStratagem' as const,rule,units:['1-0']};
  const declared = applyAction(state, [], 1, {type:'declareManualAttack',id:source.id,melee:true,targets:['2-0']}).state;
  assert.throws(() => applyAction(declared, [], 1, buy), /Primed and Readied/);
  const cancelled = applyAction(declared, [], 1, {type:'cancelManualAttack'}).state;
  const paid = applyAction(cancelled, [], 1, buy).state;
  assert.equal(paid.fightActivation?.unit, '1-0');
  assert.equal(paid.scores?.[1]?.cp, 0);
});

test('Coordinated Trap permits army-unit selection in Shooting, not off-board attacks or Fight engagement', () => {
  const rule = 'Coordinated Trap';
  const state = lethalFixture('Host of Ascension', ['GENESTEALER CULTS']);
  state.phaseOpening = movementPhaseKey(state);
  state.scores![1]!.cp = 2;
  const [source, victim] = state.models!;
  state.armies![1]!.push(structuredClone(state.armies![1]![0]));
  const reserve = { ...source, id: '1-1-0-0', position: null };
  state.models!.push(reserve);
  state.setup = { defender: 2, sideWinner: 1, ready: [1, 2],
    formations: { 1: { reserves: [1], deepStrike: [], passengers: [] },
      2: { reserves: [], deepStrike: [], passengers: [] } } };
  const buy = { type: 'useRosterStratagem' as const, rule, units: ['1-0', '1-1'], enemyTarget: '2-0' };
  const paid = applyAction(state, [], 1, buy).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(rosterStratagemActive(paid, rule, '1-1'), true);
  assert.equal(attackBoostRollEffects(paid, source, [victim], shooter.weapons![0])?.woundBonus, true);
  assert.throws(() => applyAction(paid, [], 1, { type: 'proposeShot', attacker: reserve.id, target: victim.id, weapon: 0 }));
  const fight = { ...state, phase: 4, phaseOpening: '1:1:4' };
  assert.throws(() => applyAction(fight, [], 1, buy), /Coordinated Trap/);
  const enemyReserve = structuredClone(state);
  enemyReserve.models!.find(model => model.id === victim.id)!.position = null;
  enemyReserve.setup!.formations![2]!.reserves = [0];
  assert.equal(applyAction(enemyReserve, [], 1, buy).state.scores?.[1]?.cp, 0);
});

test('Surging Broodworship: selection window closes when external targets are declared in Shooting or Fight', () => {
  const rule = 'Surging Broodworship';
  for (const melee of [false,true]) {
    const state = lethalFixture('Heroes of the Uprising', ['GENESTEALER CULTS','KILLER']);
    const [source,target] = state.models!;
    const buy = {type:'useRosterStratagem' as const,rule,units:['1-0']};
    if (melee) {
      state.phase = 4;
      target.position = {x:21,y:20};
      state.armies![1]![0].models[0].weapons![0].range = null;
      state.fightMovement = {phase:'1:1:4',pileIn:{passes:[1,2],moved:[]},consolidate:{passes:[],moved:[]}};
    }
    const selected = melee ? state : applyAction(state,[],1,{type:'selectShootingUnit',id:source.id}).state;
    const declared = applyAction(selected,[],1,{type:'declareManualAttack',id:source.id,targets:['2-0'],...(melee?{melee:true}:{})}).state;
    assert.throws(()=>applyAction(declared,[],1,buy),/Surging Broodworship/);
    assert.equal(declared.scores?.[1]?.cp,1);
    const cancelled = applyAction(declared,[],1,{type:'cancelManualAttack'}).state;
    const paid = applyAction(cancelled,[],1,buy).state;
    assert.equal(paid.scores?.[1]?.cp,0);
    assert.equal(attackBoostWeaponGrant(paid,source,melee,[target])?.devastatingWounds,true);
  }
});

test('Loyal to the End offers only a targeted KILLER after an external Fight declaration and before results', () => {
  const rule = 'Loyal to the End';
  const state = lethalFixture('Heroes of the Uprising', ['GENESTEALER CULTS', 'KILLER']);
  const [target, attacker] = state.models!;
  state.active = 2;
  state.phase = 4;
  attacker.position = { x: 21, y: 20 };
  state.armies![2]![0].models[0].weapons![0].range = null;
  state.fightMovement = { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const buy = {type:'useRosterStratagem' as const, rule, units:['1-0']};
  assert.throws(() => applyAction(state, [], 1, buy), /Loyal to the End/);
  const declared = applyAction(state, [], 2, {type:'declareManualAttack', id:attacker.id, targets:['1-0'], melee:true}).state;
  assert.deepEqual(rosterStratagemTargets(declared,1,rule).map(t=>t.unit), ['1-0']);
  assert.deepEqual(rosterStratagemTargets(declared,2,rule), []);
  assert.deepEqual(rosterStratagemTargets({...declared, manualAttack:{...declared.manualAttack!,targets:['1-9']}},1,rule), []);
  assert.deepEqual(rosterStratagemTargets({...declared, manualAttack:{...declared.manualAttack!,melee:undefined}},1,rule), []);
  const paid = applyAction(declared, [], 1, buy).state;
  assert.equal(paid.scores?.[1]?.cp,0);
  assert.equal(rosterStratagemActive(paid,rule,target.id),true);
  assert.throws(()=>applyAction(paid,[],1,buy),/Loyal to the End/);
  const proposed=applyAction(declared,[],2,{type:'proposeManualFight',attacker:attacker.id,targets:[{unit:'1-0',hit:false}],remaining:[]}).state;
  assert.throws(()=>applyAction(proposed,[],1,buy),/Loyal to the End/);
});

test('Fanatical Hail closes at external declaration, then offers optional scoped hit dice after spending the last CP', () => {
  const rule='Fanatical Hail';
  const state=lethalFixture('Xenocult Masses',['GENESTEALER CULTS','NEOPHYTE HYBRIDS'],'Neophyte Hybrids');
  state.armies![1]![0].models[0].weapons![0].attacks=2;
  const [source,target]=state.models!;
  const buy={type:'useRosterStratagem' as const,rule,units:['1-0'],enemyTarget:'2-0'};
  assert.throws(()=>applyAction(state,[],1,buy),/Fanatical Hail/);
  const selected=applyAction(state,[],1,{type:'selectShootingUnit',id:source.id}).state;
  const declared=applyAction(selected,[],1,{type:'declareManualAttack',id:source.id,targets:['2-0']}).state;
  assert.throws(()=>applyAction(declared,[],1,buy),/Fanatical Hail/);
  assert.equal(declared.scores?.[1]?.cp,1);
  const cancelled=applyAction(declared,[],1,{type:'cancelManualAttack'}).state;
  const paid=applyAction(cancelled,[],1,buy).state;
  assert.equal(paid.scores?.[1]?.cp,0);
  assert.equal(attackBoostRollEffects(paid,source,[target],state.armies![1]![0].models[0].weapons![0])?.hit,rule);
  assert.equal(attackBoostRollEffects(paid,source,[{...target,id:'2-1-0-0'}],state.armies![1]![0].models[0].weapons![0]),undefined);
  const proposal=applyAction(paid,[],1,{type:'proposeShot',attacker:source.id,target:target.id,weapon:0}).state;
  const pause=withEvaluationSeed(290,()=>applyAction(proposal,[],2,{type:'approve'})).state;
  assert.equal(pause.attackRollWindow?.rule,rule);
  assert.equal(pause.attackRollWindow?.stage,'hit');
  assert.equal(pause.attackRollWindow?.rerollDice?.length,2);
  assert.throws(()=>applyAction(pause,[],2,{type:'resolveAttackRoll',choice:{rerollIndices:[0]}}));
  const keep=withEvaluationSeed(290,()=>applyAction(pause,[],1,{type:'resolveAttackRoll',choice:'keep'})).state;
  assert.deepEqual(keep.lastShot?.dicePools?.[0].hitRerolls,[]);
  const changed=withEvaluationSeed(290,()=>applyAction(pause,[],1,{type:'resolveAttackRoll',choice:{rerollIndices:[0]}})).state;
  assert.equal(changed.attackRollWindow,undefined);
  assert.deepEqual(changed.lastShot?.dicePools?.[0].hitRerolls?.map(d=>[d.index,d.source]),[[0,rule]]);
  assert.deepEqual(changed.lastShot?.dicePools?.[0].woundRerolls,[]);
});

test('Fanatical Hail allows selecting an enemy in reserves, but not shooting it or choosing destroyed units', () => {
  const rule='Fanatical Hail';
  const state=lethalFixture('Xenocult Masses',['GENESTEALER CULTS','NEOPHYTE HYBRIDS'],'Neophyte Hybrids');
  const [source,target]=state.models!;
  state.armies![2]!.push(structuredClone(state.armies![2]![0]));
  state.models!.push({...target,id:'2-1-0-0',position:{x:32,y:24}});
  state.setup={sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[0],passengers:[]}}};
  target.position=null;
  const selected=applyAction(state,[],1,{type:'selectShootingUnit',id:source.id}).state;
  const buy={type:'useRosterStratagem' as const,rule,units:['1-0'],enemyTarget:'2-0'};
  const paid=applyAction(selected,[],1,buy).state;
  assert.equal(paid.scores?.[1]?.cp,0);
  assert.throws(()=>applyAction(paid,[],1,{type:'proposeShot',attacker:source.id,target:target.id,weapon:0}));
  const dead=structuredClone(selected);dead.models!.find(m=>m.id===target.id)!.wounds=0;
  assert.throws(()=>applyAction(dead,[],1,buy),/Fanatical Hail/);
});

test('Harmonised Exorcism closes at external target declaration and is scoped to the marked enemy', () => {
  const rule='Harmonised Exorcism';
  const state=lethalFixture('Chorus of Condemnation',['ADEPTA SORORITAS','EXORCIST','VEHICLE'],'Exorcist');
  const [source,target]=state.models!;
  const flyer={...source,id:'1-1-0-0',unit:'Seraphim Squad',keywords:['ADEPTA SORORITAS','INFANTRY','FLY'],position:{x:28,y:22}};
  state.models!.push(flyer);
  state.armies![1]!.push({name:'Seraphim Squad',models:[{...structuredClone(shooter),keywords:flyer.keywords}]});
  const buy={type:'useRosterStratagem' as const,rule,units:['1-0'],enemyTarget:'2-0'};
  assert.throws(()=>applyAction(state,[],1,buy),/Harmonised Exorcism/);
  const selected=applyAction(state,[],1,{type:'selectShootingUnit',id:source.id}).state;
  const declared=applyAction(selected,[],1,{type:'declareManualAttack',id:source.id,targets:['2-0']}).state;
  assert.throws(()=>applyAction(declared,[],1,buy),/Harmonised Exorcism/);
  assert.equal(declared.scores?.[1]?.cp,1);
  const cancelled=applyAction(declared,[],1,{type:'cancelManualAttack'}).state;
  const paid=applyAction(cancelled,[],1,buy).state;
  assert.equal(paid.scores?.[1]?.cp,0);
  const weapon=state.armies![1]![0].models[0].weapons![0];
  assert.equal(attackBoostRollEffects(paid,source,[target],weapon)?.hitBonus,true);
  assert.equal(attackBoostRollEffects(paid,source,[{...target,id:'2-1-0-0'}],weapon)?.hitBonus,undefined);
});

test('Harmonised Exorcism uses unit-level visibility and range independently, not across units', () => {
  const rule='Harmonised Exorcism';
  const state=lethalFixture('Chorus of Condemnation',['ADEPTA SORORITAS','EXORCIST','VEHICLE'],'Exorcist');
  const [source,target]=state.models!;
  source.position={x:10,y:20}; target.position={x:34.25,y:20};
  target.diameter=40;target.width=40;target.length=40;target.shape='round';
  const keywords=['ADEPTA SORORITAS','INFANTRY','FLY'];
  const near={...source,id:'1-1-0-0',unit:'Seraphim Squad',diameter:32,width:32,length:32,shape:'round' as const,keywords,position:{x:24,y:20}};
  const far={...near,id:'1-1-0-1',position:{x:22.7,y:22.25}};
  state.models!.push(near,far);
  state.armies![1]!.push({name:'Seraphim Squad',models:[{...structuredClone(shooter),count:2,keywords}]});
  const polygon=[{x:29,y:19.15},{x:29.3,y:19.15},{x:29.3,y:20.85},{x:29,y:20.85}];
  state.layout={id:'chorus-geometry',name:'Opaque wall',objectives:[],terrain:[{name:'Opaque wall',category:'light',height:12,polygon,platforms:[]}]};
  assert.ok(baseDistance(near,target)<=9);
  assert.ok(baseDistance(far,target)>9);
  assert.equal(visibleToShooter(state,near,target),false);
  assert.equal(visibleToShooter(state,far,target),true);
  const buy={type:'useRosterStratagem' as const,rule,units:['1-0'],enemyTarget:'2-0'};
  const selected=applyAction(state,[],1,{type:'selectShootingUnit',id:source.id}).state;
  assert.equal(applyAction(selected,[],1,buy).state.scores?.[1]?.cp,0);
  const separate=structuredClone(state);separate.models!.find(m=>m.id===far.id)!.id='1-2-0-0';
  separate.armies![1]!.push(structuredClone(separate.armies![1]![1]));
  assert.throws(()=>applyAction(separate,[],1,{type:'selectShootingUnit',id:source.id}),/стрельб/);
});

test('Condemnatory Psalms uses independently visible and in-range members of the same flying unit', () => {
  const rule='Condemnatory Psalms';
  const state=lethalFixture('Chorus of Condemnation',['ADEPTA SORORITAS','INFANTRY','FLY'],'Seraphim Squad');
  const [source,target]=state.models!;
  source.position={x:24,y:20};source.diameter=32;source.width=32;source.length=32;source.shape='round';
  target.position={x:37.25,y:20};target.diameter=40;target.width=40;target.length=40;target.shape='round';
  const far={...source,id:'1-0-0-1',position:{x:22.7,y:22.25}};
  state.models!.push(far);state.armies![1]![0].models[0].count=2;
  const polygon=[{x:30,y:19.15},{x:30.3,y:19.15},{x:30.3,y:20.85},{x:30,y:20.85}];
  state.layout={id:'psalms-geometry',name:'Opaque wall',objectives:[],terrain:[{name:'Opaque wall',category:'light',height:12,polygon,platforms:[]}]};
  assert.ok(baseDistance(source,target)<=12);assert.ok(baseDistance(far,target)>12);
  assert.equal(visibleToShooter(state,source,target),false);assert.equal(visibleToShooter(state,far,target),true);
  const mark={type:'markForTimedEffect' as const,id:source.id,rule,target:'2-0',visible:true as const};
  const applied=applyAction(state,[],1,mark).state;
  assert.equal(increasedDetectionRange(applied,1,target),3);
  const separate=structuredClone(state);separate.models!.find(m=>m.id===far.id)!.id='1-1-0-0';
  separate.armies![1]!.push(structuredClone(separate.armies![1]![0]));
  assert.throws(()=>applyAction(separate,[],1,mark),/Condemnatory Psalms/);
});
