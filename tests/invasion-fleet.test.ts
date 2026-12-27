import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adrenalSurgeActive, canRerollAdvance, canShootAfterRetreat, cpTurn, declareChargeIssue, feelNoPainThreshold, fightMoveDistance, hyperAdaptationEffects, initial, resolveOrderedAttackPool,
  imperativeDominanceActive, increasedDetectionRange, isHidden, postShotMovementPenalty, rosterStratagemActive, unitInSynapseRange,
  type Command, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { candidates } from '../apps/server/ai-policy.ts';
import { casualtyOrder } from '../apps/server/ai-casualties.ts';
import { evaluateMovementWeights, fitMovementWeights, scoreMovement, tacticalPolicySchema } from '../apps/server/ai-tactical-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { setRosterForSyntheticEnhancementFixture } from './synthetic-enhancement-fixture.ts';
import { withEvaluationSeed, withRecordedMatchRandom } from '../apps/server/match-random.ts';
import { boardModelProfile, destructionRevivalWounds, detachmentChargeRollBonus, hasDeepStrike, hasModelRule, objectiveControlForState,
  layout, movementCharacteristic, overwatchTargetProtection, datasheetRedeployOptions, fallBackOptions, freeChargeRerollRule,
  leaderAdvanceReroll, normalMoveCrossesEnemy, reserveIngressRound, daemonicEmpowerment, fixedAdvance,
  phaseDefenceSave, possessedBladeOptions, stratagemDiscounts, moraleAbilityOptions, rosterStratagemPayments } from '@techlab/protocol';
import { advanceFor, commanderLeadershipReroll, currentFightMovement, favouredChampions, riseToChallengeOptions } from '@techlab/protocol';

const fighter: ModelProfile = {
  name: 'Fighter', count: 1, wounds: 2, movement: 10, leadership: 7, oc: 1, toughness: 3, save: 5,
  keywords: ['Tyranids', 'Infantry'], footprint: { shape: 'round', diameter: 25.4 },
  weapons: [{ name: 'Talons', range: null, attacks: 1, hit: 3, strength: 3, ap: 0, damage: 1, count: 1, keywords: [] }],
};
const vehicle: ModelProfile = {
  ...fighter, name: 'Vehicle', wounds: 12, toughness: 10, save: 3, keywords: ['Vehicle'], weapons: [],
};

function commandState(): Snapshot {
  const army = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [
    { name: 'Brood', models: [fighter, { ...fighter, name: 'Leader', sourceUnit: 'Leader', rules: ['Alpha Warrior'], keywords: ['Tyranids', 'Synapse'] }] },
    { name: 'Second brood', models: [fighter] },
  ] }).state;
  const state = applyAction(army, [], 2, { type: 'setRoster', roster: [{ name: 'Vehicle', points: 330, models: [vehicle] }] }).state;
  const [front, leader, second, target] = state.models!;
  front.position = { x: 20, y: 20 };
  leader.position = { x: 20, y: 21.5 };
  second.position = { x: 22, y: 20 };
  target.position = { x: 21, y: 20 };
  return { ...state, firstPlayer: 1, active: 1, round: 1, phase: 0,
    scores: { 1: { primary: 0, secondary: 0, cp: 2 } } };
}

function adaptedBattle() {
  const rifle = { name: 'Spinefists', range: 18, attacks: 8, hit: 2, strength: 9, ap: -5, damage: '2D6' as const, count: 1, keywords: [] };
  const bearer = { ...fighter, name: 'Tyranid Prime', wounds: 40, toughness: 4, keywords: ['Tyranids', 'Character'], weapons: [rifle] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [
    { name: bearer.name, enhancements: ['Perfectly Adapted'], models: [bearer] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Rival', models: [{ ...vehicle, wounds: 50, toughness: 4, weapons: [rifle] }] },
  ] }).state;
  const [prime, rival] = roster.models!;
  prime.position = { x: 20, y: 20 };
  rival.position = { x: 26, y: 20 };
  return { state: { ...roster, firstPlayer: 1 as const }, prime, rival };
}

test('Perfectly Adapted rerolls one chosen combat roll for the bearer without spending CP', () => {
  const { state, prime, rival } = adaptedBattle();
  for (const stage of ['hit', 'wound', 'damage', 'save'] as const) {
    const defending = stage === 'save';
    const actor = defending ? 2 : 1;
    const defender = defending ? 1 : 2;
    const proposed = applyAction({ ...state, active: actor, phase: 2 }, [], actor, { type: 'proposeShot',
      attacker: (defending ? rival : prime).id, target: (defending ? prime : rival).id, weapon: 0 }).state;
    const roll = (current: Snapshot, seat: 1 | 2, action: Command['action']) =>
      withEvaluationSeed(290, () => applyAction(current, [], seat, action)).state;
    let result = roll(proposed, defender, { type: 'approve' });
    for (const earlier of ['hit', 'wound'] as const) {
      if (result.attackRollWindow?.stage === earlier && earlier !== stage) {
        result = roll(result, 1, { type: 'resolveAttackRoll', choice: 'pass' });
      }
    }
    assert.equal(result.attackRollWindow?.stage, stage);
    assert.equal(result.attackRollWindow?.owner, 1);
    assert.equal(result.attackRollWindow?.rule, 'Perfectly Adapted');
    const index = result.attackRollWindow!.rerollDice![0].index;
    const choice = stage === 'damage' ? { rerollIndex: index } : { rerollIndex: index, commandReroll: 'Perfectly Adapted' };
    const resolved = roll(result, 1, { type: 'resolveAttackRoll', choice });
    assert.equal(resolved.attackAbilityUses?.[prime.id + ':Perfectly Adapted'], String(cpTurn({ ...state, active: actor })));
    assert.equal(resolved.chargeRerollUsed?.[1], undefined);
    assert.equal(resolved.attackRollWindow, undefined);
    const pool = resolved.lastShot?.dicePools?.[0];
    if (stage === 'hit') assert.equal(pool?.hitRerolls[0]?.source, 'Perfectly Adapted');
    if (stage === 'wound') assert.equal(pool?.woundRerolls[0]?.source, 'Perfectly Adapted');
    if (stage === 'damage') assert.equal(pool?.damageDice[0]?.rerolls.filter(die => die.source === 'Perfectly Adapted').length, 2);
    if (stage === 'save') assert.equal(pool?.saves[0]?.rerollSource, 'Perfectly Adapted');
  }
});

test('Perfectly Adapted shares its allowance between Advance and Charge and resets next turn', () => {
  const { state, prime, rival } = adaptedBattle();
  const advance = applyAction({ ...state, phase: 1, advanceRerollWindow: '1-0', advances: { '1-0': { turn: cpTurn(state), roll: 1 } } }, [], 1,
    { type: 'rerollAdvance', id: prime.id, perfectlyAdapted: true }).state;
  assert.equal(advance.attackAbilityUses?.[prime.id + ':Perfectly Adapted'], String(cpTurn(state)));
  const charge: Snapshot = { ...advance, phase: 3, chargeRerollWindow: '1-0', charges: {
    '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [1, 1], moved: true, failed: true },
  } };
  const action = { type: 'rerollCharge', id: prime.id, perfectlyAdapted: true } as const;
  assert.throws(() => applyAction(charge, [], 1, action));
  const next = { ...charge, round: 2, charges: { '1-0': { ...charge.charges!['1-0'], phase: '2:1:3', targets: [rival.id] } } };
  const result = withRecordedMatchRandom([4, 4], () => applyAction(next, [], 1, action)).state;
  assert.deepEqual(result.charges?.['1-0']?.dice, [4, 4]);
  assert.equal(result.attackAbilityUses?.[prime.id + ':Perfectly Adapted'], String(cpTurn(next)));
});

test('Learned movement weights rerank viable options and default to the original score', () => {
  const a = { mission: 5, concealment: 0, safety: -2, territory: 0, role: 0, nextTurn: 0 };
  const b = { ...a, mission: 2, concealment: 2 };
  assert.ok(scoreMovement(1, a) > scoreMovement(1, b));
  assert.ok(scoreMovement(1, b, { concealment: 2 }) > scoreMovement(1, a, { concealment: 2 }));
  const examples = [[{ reward: 0, movement: { fixed: 1, features: a } },
    { reward: 4, movement: { fixed: 1, features: b } }]];
  assert.equal(evaluateMovementWeights(examples, {}), 0);
  assert.equal(evaluateMovementWeights(examples, fitMovementWeights(examples, {})), 4);
  assert.equal(tacticalPolicySchema.safeParse({
    version: 'invalid', rules: { freeMinePoints: false, lastTurnShots: false, requireChargeDisruption: false },
    instructions: [], movementWeights: { concealment: 50 },
  }).success, false);
});

test('movement training finds improvements that require changing two weights together', () => {
  const empty = { mission: 0, concealment: 0, safety: 0, territory: 0, role: 0, nextTurn: 0 };
  const examples = [[{ reward: 0, movement: { fixed: 3.1, features: empty } },
    { reward: 5, movement: { fixed: 0, features: { ...empty, mission: 1, safety: 1 } } }]];
  assert.equal(evaluateMovementWeights(examples, { mission: 2 }), 0);
  assert.equal(evaluateMovementWeights(examples, { safety: 2 }), 0);
  assert.equal(evaluateMovementWeights(examples, fitMovementWeights(examples, {})), 5);
});

test('Removing a disconnected casualty can preserve both the leader and the coherent bodyguard', () => {
  const state = commandState();
  const [bodyguard, originalLeader] = state.models!;
  const leader = { ...originalLeader, keywords: [...(originalLeader.keywords ?? []), 'Character'] };
  const straggler = { ...bodyguard, id: '1-0-0-5', position: { x: 28, y: 20 } };
  const ordered = casualtyOrder(state, [bodyguard, leader, straggler]);
  assert.equal(ordered[0].id, straggler.id);
  assert.equal(ordered.at(-1)?.id, leader.id);
});

test('AI selects Hyper-aggression before the first phase can end', () => {
  const state = commandState();
  assert.throws(() => applyAction(state, [], 1, { type: 'request' }), /Hyper-adaptation/);
  const choice = candidates({ state, turnStart: state, actor: 1, layouts: [] })[0];
  assert.deepEqual(choice.action, { type: 'selectHyperAdaptation', mode: 'Hyper-aggression' });
  const selected = applyAction(state, [], 1, choice.action).state;
  assert.equal(selected.hyperAdaptations?.[1], 'Hyper-aggression');
  assert.throws(() => applyAction(selected, [], 1, choice.action), /Hyper-adaptations/);
});

test('Hyper-adaptations apply target-specific Sustained and Lethal Hits in the match engine', () => {
  for (const [mode, matched] of [['Swarming Instincts', 'Infantry'], ['Hyper-aggression', 'Vehicle']] as const) {
    for (const keyword of [matched, 'Character']) {
      const chosen = applyAction(commandState(), [], 1, { type: 'selectHyperAdaptation', mode }).state;
      const state: Snapshot = { ...chosen, phase: 4, scores: undefined,
        fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
      const [, , attacker, target] = state.models!;
      target.keywords = [keyword];
      const shot = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: attacker.id, target: target.id, weapon: 0 }).state;
      const result = withRecordedMatchRandom([6, 1, 1, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
      assert.equal(result?.extraHits, Number(mode === 'Swarming Instincts' && keyword === matched));
      assert.equal(result?.automaticWounds, Number(mode === 'Hyper-aggression' && keyword === matched));
    }
  }
});

test('Adrenal Surge spends 2 CP for two Synapse units and a five triggers both hit effects', () => {
  const opening = commandState();
  const picked = applyAction(opening, [], 1, { type: 'selectHyperAdaptation', mode: 'Hyper-aggression' }).state;
  const state: Snapshot = { ...picked, phase: 4,
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  const [front, , second, target] = state.models!;
  const command = { type: 'useAdrenalSurge' as const, units: ['1-0', '1-1'] };
  assert.throws(() => applyAction(state, [], 1, { ...command, units: ['1-0', '1-0'] }), /Adrenal Surge/);
  assert.throws(() => applyAction({ ...state, scores: { 1: { primary: 0, secondary: 0, cp: 1 } } }, [], 1, command), /Adrenal Surge/);
  const isolated = structuredClone(state);
  isolated.models![1].position = { x: 32, y: 20 };
  assert.throws(() => applyAction(isolated, [], 1, command), /Synapse Range/);
  assert.doesNotThrow(() => applyAction(isolated, [], 1, { ...command, units: ['1-1'] }));
  const surged = applyAction(state, [], 1, command).state;
  assert.equal(surged.scores?.[1]?.cp, 0);
  assert.equal(adrenalSurgeActive(surged, second), true);
  assert.equal(adrenalSurgeActive({ ...surged, active: 2 }, second), false);
  const proposed = applyAction(surged, [], 1, { type: 'proposeShot', mode: 'melee',
    attacker: front.id, target: target.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([5, 6, 1, 1], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  assert.deepEqual(result.lastShot?.hitRolls, [5]);
  assert.equal(result.lastShot?.automaticWounds, 1);
  assert.equal(result.lastShot?.extraHits, 1);
});

test('Secure Biomass grants Lethal Hits and treats a successful five as critical for a Harvester', () => {
  const action = { type: 'useRosterStratagem', rule: 'Secure Biomass', units: ['1-0'] } as const;
  const command = { ...action, units: [...action.units] };
  for (const harvester of [false, true]) {
    const state: Snapshot = { ...commandState(), phase: 4, rosterDetachments: { 1: ['Assimilation Swarm'] },
      scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
      fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
    const [front, , , target] = state.models!;
    if (harvester) front.keywords = [...(front.keywords ?? []), 'Harvester'];
    assert.throws(() => applyAction({ ...state, phase: 3 }, [], 1, command), /Недопустимые цели/);
    const powered = applyAction(state, [], 1, command).state;
    assert.equal(powered.scores?.[1]?.cp, 0);
    assert.throws(() => applyAction(powered, [], 1, command), /Недопустимые цели/);
    const proposed = applyAction(powered, [], 1, { type: 'proposeShot', mode: 'melee',
      attacker: front.id, target: target.id, weapon: 0 }).state;
    const result = withRecordedMatchRandom([5, 5, 5, 5, 5, 5], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
    assert.deepEqual(result.lastShot?.hitRolls, [5]);
    assert.equal(result.lastShot?.automaticWounds ?? 0, Number(harvester));
  }
});

test('Hive Predators allocates only the wound from a critical hit to the selected Character', () => {
  const rolls = [5, 6, 6, 6, 1, 1];
  const result = resolveOrderedAttackPool({ weapons: 1, attacks: 2, hit: 3, strength: 4, ap: 0, damage: 1 }, 4,
    [{ save: 3, remainingWounds: 3 }, { save: 3, remainingWounds: 3, character: true }],
    () => rolls.shift()!, { precisionOnCritical: true }, { criticalPrecisionModel: 1 });
  assert.deepEqual(result.remainingWounds, [2, 2]);
});

test('Hive Predators grants critical-hit Precision to a Tyranid attacking an attached Character', () => {
  const rifle = { name: 'Spinefists', range: 18, attacks: 2, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [
    { name: 'Brood', models: [{ ...fighter, weapons: [rifle] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Guard', models: [{ ...fighter, name: 'Guard', toughness: 4, keywords: ['Infantry'] }] },
    { name: 'Officer', attachedTo: 0, models: [{ ...fighter, name: 'Officer', toughness: 4, keywords: ['Character'] }] },
  ] }).state;
  const [source, guard, officer] = roster.models!;
  source.position = { x: 10, y: 12 };
  guard.position = { x: 17, y: 12 };
  officer.position = { x: 17, y: 14 };
  const battle: Snapshot = { ...roster, firstPlayer: 1, layout: { id: 'predators', name: 'Predators', objectives: [], terrain: [] } };
  const chosen = applyAction(battle, [], 1, { type: 'selectHyperAdaptation', mode: 'Hive Predators' }).state;
  const request = { type: 'proposeShot', attacker: source.id, target: guard.id, precisionTarget: officer.id, weapon: 0 } as const;
  const pending = applyAction({ ...chosen, phase: 2 }, [], 1, request).state;
  const attack = withRecordedMatchRandom([5, 6, 6, 6, 1, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(attack.models?.find(model => model.id === guard.id)?.wounds, 1);
  assert.equal(attack.models?.find(model => model.id === officer.id)?.wounds, 1);
  assert.throws(() => applyAction({ ...battle, phase: 2 }, [], 1, request), /Precision/);
});

test('AI spends CP on Adrenal Surge when a full brood can profit from the extra critical hits', () => {
  const chosen = applyAction(commandState(), [], 1, { type: 'selectHyperAdaptation', mode: 'Hyper-aggression' }).state;
  const state: Snapshot = { ...chosen, phase: 4,
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  state.armies![1]![0].models[0].weapons![0].attacks = 60;
  state.models![2].position = { x: 26, y: 20 };
  state.models![3].wounds = 25;
  const action = candidates({ state, turnStart: state, actor: 1, layouts: [] })[0]?.action;
  assert.deepEqual(action, { type: 'useAdrenalSurge', units: ['1-0'] });
  assert.equal(applyAction(state, [], 1, action).state.scores?.[1]?.cp, 0);
});

test('Predatory Imperative adds a second adaptation through the enemy turn', () => {
  const chosen = applyAction(commandState(), [], 1, { type: 'selectHyperAdaptation', mode: 'Hyper-aggression' }).state;
  const [front, , , target] = chosen.models!;
  target.keywords = [...(target.keywords ?? []), 'Infantry'];
  const action: Command['action'] = { type: 'useRosterStratagem', rule: 'Predatory Imperative',
    units: ['1-0', '1-1'], mode: 'Swarming Instincts' };
  const result = applyAction(chosen, [], 1, action).state;
  assert.equal(result.scores?.[1]?.cp, 1);
  assert.deepEqual([...hyperAdaptationEffects({ ...result, active: 2 }, front, [target])], ['lethal', 'sustained']);
  assert.deepEqual([...hyperAdaptationEffects({ ...result, round: 2 }, front, [target])], ['lethal']);
  assert.throws(() => applyAction(chosen, [], 1, { ...action, mode: 'Hyper-aggression' }), /дополнительную/);
});

test('Endless Swarm queues only destroyed Bodyguard models for placement', () => {
  const state = commandState();
  const [front, leader] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Endless Multitude'];
  const fallen = { ...front, id: '1-0-0-1', position: null, wounds: 0 };
  state.models!.push(fallen);
  leader.position = null;
  leader.wounds = 0;
  const stratagem = { type: 'useRosterStratagem', rule: 'Endless Swarm', units: ['1-0'] } as const;
  assert.throws(() => applyAction(state, [], 1, { ...stratagem, units: ['1-0'] }), /Endless Swarm/);
  const adapted = applyAction(state, [], 1, { type: 'selectHyperAdaptation', mode: 'Swarming Instincts' }).state;
  const command = applyAction(adapted, [], 1, { type: 'request' }).state;
  const tested = applyAction(command, [], 1, { type: 'rollBattleShock', id: front.id, dice: [6, 6] }).state;
  const result = withRecordedMatchRandom([3], () => applyAction(tested, [], 1, { ...stratagem, units: ['1-0'] })).state;
  assert.deepEqual(result.reanimation?.queue[0]?.eligibleModels, [fallen.id]);
  assert.equal(result.reanimation?.queue[0]?.remaining, 5);
  const [decision] = candidates({ state: result, turnStart: state, actor: 1, layouts: [] });
  assert.equal(decision.action.type, 'resolveReanimation');
  const restored = applyAction(result, [], 1, decision.action).state;
  assert.equal(restored.models?.find(model => model.id === fallen.id)?.wounds, fallen.maxWounds);
});

test('Rapid Regeneration grants Feel No Pain while a targeted brood is in Synapse', () => {
  const state = commandState();
  const [front, , , target] = state.models!;
  state.phase = 2;
  state.active = 2;
  state.pending = { type: 'shot', approvals: [2], player: 2, attacker: target.id, target: front.id, weapon: 0 };
  const result = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Rapid Regeneration', units: ['1-0'] }).state;
  assert.equal(feelNoPainThreshold(result, front), 5);
  assert.equal(feelNoPainThreshold({ ...result, phase: 3 }, front), undefined);
  assert.equal(result.scores?.[1]?.cp, 1);
});

test('Ablative Carapace costs 2 CP and snapshots the 4+ bonus for a Harvester on a controlled marker', () => {
  const state = commandState();
  const [front, , , target] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Harvester'];
  target.position = { x: 35, y: 20 };
  state.rosterDetachments = { 1: ['Assimilation Swarm'] };
  state.layout = { id: 'marker', name: 'Marker test', terrain: [], objectives: [{ name: 'Marker', marker: { x: 20, y: 20 } }] };
  state.phase = 2;
  state.active = 2;
  state.pending = { type: 'shot', approvals: [2], player: 2, attacker: target.id, target: front.id, weapon: 0 };
  const use: Command['action'] = { type: 'useRosterStratagem', rule: 'Ablative Carapace', units: ['1-0'] };
  assert.throws(() => applyAction({ ...state, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } }, [], 1, use), /Недопустимые цели/);
  assert.throws(() => applyAction(state, [], 1, { ...use, units: ['1-1'] }), /Недопустимые цели/);
  const withObjective = applyAction(state, [], 1, use).state;
  assert.equal(withObjective.scores?.[1]?.cp, 0);
  assert.equal(feelNoPainThreshold({ ...withObjective, layout: undefined }, front), 4);
  assert.equal(feelNoPainThreshold({ ...withObjective, phase: 3 }, front), undefined);
  assert.equal(feelNoPainThreshold(applyAction({ ...state, layout: undefined }, [], 1, use).state, front), 5);
});

test('Tyrannoformed spends CP on a controlled objective in range of a friendly Harvester', () => {
  const state = commandState();
  const [front, , , target] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Harvester'];
  target.position = { x: 35, y: 20 };
  state.active = 2;
  state.rosterDetachments = { 1: ['Assimilation Swarm'] };
  state.layout = { id: 'markers', name: 'Marker test', terrain: [], objectives: [
    { name: 'Friendly', marker: { x: 20, y: 20 } }, { name: 'Enemy', marker: { x: 35, y: 20 } },
  ] };
  const use = { type: 'useTyrannoformed', unit: '1-0', objective: 0 } as const;
  assert.throws(() => applyAction(state, [], 1, { ...use, objective: 1 }), /Harvester/);
  assert.throws(() => applyAction(state, [], 1, { ...use, unit: '1-1' }), /Harvester/);
  assert.throws(() => applyAction({ ...state, phase: 1 }, [], 1, use), /Harvester/);
  const secured = applyAction(state, [], 1, use);
  assert.equal(secured.state.scores?.[1]?.cp, 1);
  assert.equal(secured.state.objectiveState?.[0]?.secured, 1);
  assert.match(secured.label, /закреплена цель Friendly/);
  assert.throws(() => applyAction(secured.state, [], 1, use), /Harvester/);
});

function coterieState() {
  const state = commandState();
  state.rosterDetachments = { 1: ['Coterie of the Conceited'] };
  for (const model of state.models!.filter(model => model.owner === 1)) {
    model.keywords = [...(model.keywords ?? []), 'Emperor’s Children'];
  }
  const leader = state.models![1];
  leader.keywords = [...(leader.keywords ?? []), 'Character', 'Warlord'];
  return { state, leader };
}

test('Coterie accepts a zero pledge on the battlefield without awarding Pact Points', () => {
  const { state, leader } = coterieState();
  const pledged = applyAction(state, [], 1, { type: 'pledgeToDarkPrince', warlord: leader.id, pledge: 0 }).state;
  assert.equal(pledged.coterie?.[1]?.pledge, 0);
  assert.equal(pledged.coterie?.[1]?.declared, true);
  pledged.models![3].wounds = 0;
  pledged.active = 2;
  pledged.phase = 4;
  pledged.pending = { type: 'transition', approvals: [2], reaction: null };
  const after = applyAction(pledged, [], 1, { type: 'approve' }).state;
  assert.equal(after.round, 2);
  assert.equal(after.coterie?.[1]?.points, 0);
});

test('Coterie settles a fulfilled pledge once at the end of the battle round', () => {
  const { state, leader } = coterieState();
  const pledged = applyAction(state, [], 1, { type: 'pledgeToDarkPrince', warlord: leader.id, pledge: 1 }).state;
  pledged.models![3].wounds = 0;
  pledged.active = 2;
  pledged.phase = 4;
  pledged.pending = { type: 'transition', approvals: [2], reaction: null };
  const after = applyAction(pledged, [], 1, { type: 'approve' }).state;
  assert.equal(after.round, 2);
  assert.equal(after.coterie?.[1]?.points, 1);
  assert.equal(after.coterie?.[1]?.declared, false);
});

test('Coterie Pledges apply living leadership, Mortal Pain’s Battle-shock penalty and Eternal Servitude’s Leadership and D6', () => {
  const bodyguard = { ...fighter, keywords: ["Emperor's Children", 'Infantry'] };
  const leader = { ...bodyguard, name: 'Lord Exultant', sourceUnit: 'Lord Exultant', wounds: 5,
    keywords: [...bodyguard.keywords, 'Character', 'Warlord'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Coterie of the Conceited'], roster: [
    { name: 'Infractors', models: [bodyguard, leader], enhancements: [
      'Pledge of Dark Glory', 'Pledge of Mortal Pain', 'Pledge of Eternal Servitude',
    ] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...vehicle, leadership: 7 }] }] }).state;
  const [front, bearer, target] = both.models!;
  front.position = { x: 10, y: 10 }; bearer.position = { x: 12, y: 10 }; target.position = { x: 18, y: 10 };
  target.battleShocked = true;
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 1, phaseOpening: '1:1:2',
    layout: layout.parse({ id: 'coterie-pledges', name: 'Clear', objectives: [{ name: 'Control', marker: front.position }], terrain: [] }) };
  assert.equal(boardModelProfile(state, front)?.leadership, 6);
  assert.equal(objectiveControlForState(state)[0].oc[1], 4);
  const damaged = withRecordedMatchRandom([4, 4], () => applyAction(state, [], 1, {
    type: 'markForTimedEffect', id: bearer.id, target: '2-0', visible: true, rule: 'Pledge of Mortal Pain',
  })).state;
  assert.equal(damaged.models?.[2].wounds, 9);
  const removed = applyAction(damaged, [], 1, { type: 'setWounds', id: bearer.id, wounds: 0 }).state;
  assert.equal(removed.willOfIron?.[0]?.rule, 'Pledge of Eternal Servitude');
  assert.equal(boardModelProfile(removed, front)?.leadership, 7);
  const transition: Snapshot = { ...removed, pending: { type: 'transition', approvals: [1], reaction: null } };
  const revived = withRecordedMatchRandom([4, 4, 4], () => applyAction(transition, [], 2, { type: 'approve' })).state;
  assert.ok(revived.willOfIron?.[0]?.nearest);
  assert.equal(destructionRevivalWounds(revived, revived.models![1]), 4);
  const placed = applyAction(revived, [], 1, { type: 'placeWillOfIron', id: bearer.id, position: revived.willOfIron[0].nearest }).state;
  assert.equal(placed.models?.[1].wounds, 4);
});

test('Spectacle of Slaughter equips Blades with Fights First and applies both upgrades through the normal board checks', () => {
  const roster = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Spectacle of Slaughter'], roster: [
    { name: 'Flawless Blades', models: [{ ...fighter, keywords: ["Emperor's Children", 'Flawless Blades', 'Infantry'] }],
      enhancements: ['Eager Patrons (Upgrade)', 'Beguiling Grotesquerie (Upgrade)'] },
  ] }).state;
  const model = roster.models![0];
  const profile = boardModelProfile(roster, model);
  assert.ok(profile && hasModelRule(profile, 'Fights First'));
  assert.equal(movementCharacteristic(roster, model), fighter.movement! + 2);
  assert.equal(overwatchTargetProtection(roster, model.id), 'Beguiling Grotesquerie');
});

test('Frenzied Host and Elegant Brutes distinguish weapon bearers, unit buffs and turn-specific triggers', () => {
  const gun = { ...fighter.weapons![0], name: 'Bolt pistol', range: 12 };
  const battleline: ModelProfile = { ...fighter, keywords: ["Emperor's Children", 'Infantry', 'Battleline'], weapons: [fighter.weapons![0], gun] };
  const leader: ModelProfile = { ...battleline, name: 'Lord Exultant', sourceUnit: 'Lord Exultant',
    keywords: ["Emperor's Children", 'Infantry', 'Character', 'Lord Exultant'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Frenzied Host'], roster: [
    { name: 'Infractors', models: [battleline, leader], enhancements: ['Euphoric Crown', 'Howling Plate'] },
  ] }).state;
  const [source, exultant] = own.models!;
  const active: Snapshot = { ...own, firstPlayer: 1, phase: 2, active: 1, advances: { '1-0': { turn: cpTurn(own), roll: 2 } } };
  assert.ok(boardModelProfile(active, source)?.weapons?.[0].keywords.includes('Sustained Hits 1'));
  assert.ok(!boardModelProfile(active, exultant)?.weapons?.[0].keywords.includes('Sustained Hits 1'));
  assert.equal(boardModelProfile(active, exultant)?.weapons?.[0].strength, fighter.weapons![0].strength + 1);
  assert.equal(boardModelProfile(active, source)?.weapons?.[1].ap, gun.ap - 1);
  assert.equal(boardModelProfile({ ...active, active: 2 }, source)?.weapons?.[0].keywords.includes('Sustained Hits 1'), false);
  const terminator = { ...battleline, keywords: ["Emperor's Children", 'Infantry', 'Terminator'] };
  const kakophonist = { ...leader, name: 'Lord Kakophonist', keywords: ["Emperor's Children", 'Character', 'Lord Kakophonist'],
    sourceUnit: undefined };
  const elegant = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Elegant Brutes'], roster: [
    { name: 'Terminator Squad', models: [terminator], enhancements: ['Frenzied Ferocity (Upgrade)'] },
    { name: 'Lord Kakophonist', models: [kakophonist], enhancements: ['Cacophonic Accompaniment'] },
  ] }).state;
  const [first, second] = elegant.models!;
  const arrived: Snapshot = { ...elegant, firstPlayer: 1, phase: 3, round: 2, arrivals: { '1-0': { method: 'reserve', round: 2, active: 1 } } };
  assert.equal(detachmentChargeRollBonus(arrived, first), 1);
  assert.equal(detachmentChargeRollBonus({ ...arrived, active: 2 }, first), 0);
  assert.ok(boardModelProfile(arrived, first)?.weapons?.[0].keywords.includes('Sustained Hits 1'));
  assert.ok(boardModelProfile(arrived, second)?.weapons?.[1].keywords.includes('Ignores Cover'));
  assert.ok(hasDeepStrike(elegant.armies![1]![1], ['Elegant Brutes']));
});

test('Mercurial Host can cross and escape through enemies, reroll Advance and redeploy, and uses the correct combat thresholds', () => {
  const gun = { ...fighter.weapons![0], name: 'Boltgun', range: 18, strength: 6 };
  const chaos: ModelProfile = { ...fighter, name: 'Exultant', keywords: ["Emperor's Children", 'Character', 'Infantry'], weapons: [gun] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Mercurial Host'], roster: [
    { name: 'Exultant', models: [chaos], enhancements: ['Tactical Perfection', 'Loathsome Dexterity', 'Steeped in Suffering', 'Intoxicating Musk'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [
    { ...fighter, wounds: 5, weapons: [{ ...fighter.weapons![0], strength: 6 }] },
  ] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 13, y: 10 }; enemy.wounds = 2;
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 1, active: 1 };
  assert.equal(leaderAdvanceReroll(state, source.id), 'Quicksilver Grace');
  assert.equal(normalMoveCrossesEnemy(state, source, { x: 18, y: 10 }, 0), false);
  assert.equal(fallBackOptions(state, 1, source.id)?.passHazards, 'Loathsome Dexterity');
  const setup: NonNullable<Snapshot['setup']> = { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  }, redeployment: { next: 1, passes: 0 } };
  assert.equal(datasheetRedeployOptions({ ...both, setup }, 1).find(option => option.rule.name === 'Tactical Perfection')?.rule.limit, 2);
  enemy.position = { x: 18, y: 10 };
  const shot = applyAction({ ...state, phase: 2 }, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([4, 4, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.hit.threshold, 2);
  enemy.position = { x: 12, y: 10 };
  const fighting: Snapshot = { ...state, phase: 4, active: 2,
    fightMovement: { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  const swing = applyAction(fighting, [], 2, { type: 'proposeShot', attacker: enemy.id, target: source.id, weapon: 0, mode: 'melee' }).state;
  const defended = withRecordedMatchRandom([4, 4, 6], () => applyAction(swing, [], 1, { type: 'approve' })).state;
  assert.equal(defended.lastShot?.dicePools?.[0]?.wound.threshold, 3);
});

test('Rapid Evisceration grants Mechanised Murder and Spearhead Striker to the disembarking unit this turn', () => {
  const gun = { ...fighter.weapons![0], name: 'Boltgun', range: 18 };
  const chaos: ModelProfile = { ...fighter, name: 'Exultant', keywords: ["Emperor's Children", 'Character', 'Infantry'], weapons: [gun] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Rapid Evisceration'], roster: [
    { name: 'Exultant', models: [chaos], enhancements: ['Spearhead Striker'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [fighter] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 18, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 1,
    arrivals: { '1-0': { method: 'transport', round: 1, active: 1 } } };
  assert.equal(freeChargeRerollRule(state, 1, source.id), 'Spearhead Striker');
  assert.equal(overwatchTargetProtection(state, source.id), 'Spearhead Striker');
  assert.equal(overwatchTargetProtection({ ...state, active: 2 }, source.id), undefined);
  const shot = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([1, 4, 1, 4, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Mechanised Murder');
  assert.equal(result.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Mechanised Murder');
});

test('Rapid Evisceration provides earlier transport arrival, a save reaction and transport extraction after a hit', () => {
  const gun = { ...fighter.weapons![0], name: 'Boltgun', range: 24, strength: 12, ap: -2, damage: 2 };
  const chaos: ModelProfile = { ...fighter, name: 'Exultant', wounds: 5, keywords: ["Emperor's Children", 'Character', 'Infantry'] };
  const carrier: ModelProfile = { ...vehicle, name: 'Rhino', keywords: ["Emperor's Children", 'Transport', 'Vehicle'],
    transport: { capacity: 6, accepts: ['INFANTRY'] } };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Rapid Evisceration'], roster: [
    { name: 'Exultant', models: [chaos], enhancements: ['Sublime Prescience', 'Heretek Adept', 'Accomplished Tactician'] },
    { name: 'Rhino', models: [carrier] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...fighter, weapons: [gun] }] }] }).state;
  const [bearer, rhino, enemy] = both.models!;
  bearer.position = { x: 12, y: 12 }; enemy.position = { x: 23, y: 12 };
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 1, active: 1, setup: { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [1], passengers: [] }, 2: { reserves: [], passengers: [] },
  } } };
  const prescience = applyAction(state, [], 1, { type: 'selectSublimePrescience', id: bearer.id, target: '1-1' }).state;
  assert.equal(reserveIngressRound(prescience, rhino.id), 2);
  assert.equal(reserveIngressRound({ ...prescience, phase: 2 }, rhino.id), 1);
  rhino.position = { x: 15, y: 12 };
  const shooting: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 2,
    setup: { ...state.setup!, formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } } };
  const aim = applyAction(shooting, [], 2, { type: 'proposeShot', attacker: enemy.id, target: rhino.id, weapon: 0 }).state;
  const reaction = withEvaluationSeed(290, () => applyAction(aim, [], 1, { type: 'approve' })).state;
  assert.equal(reaction.attackRollWindow?.rule, 'Heretek Adept', JSON.stringify(reaction.lastShot?.dicePools?.[0]));
  const saved = applyAction(reaction, [], 1, { type: 'resolveAttackRoll', choice: 'change' }).state;
  assert.equal(saved.models?.[1].wounds, rhino.wounds);
  assert.equal(saved.attackAbilityUses?.[bearer.id + ':Heretek Adept'], '1');
  const aimAtBearer = applyAction(shooting, [], 2, { type: 'proposeShot', attacker: enemy.id, target: bearer.id, weapon: 0 }).state;
  const protectedBearer = withEvaluationSeed(290, () => applyAction(aimAtBearer, [], 1, { type: 'approve' })).state;
  assert.ok(protectedBearer.accomplishedTactician?.hits.includes('1-0'));
  const boarded = applyAction(protectedBearer, [], 1, { type: 'resolveAccomplishedTactician', id: bearer.id, unit: '1-0', transport: rhino.id }).state;
  assert.equal(boarded.models?.[0].position, null);
  assert.deepEqual(boarded.setup?.formations?.[1]?.passengers, [{ unit: 0, transport: rhino.id }]);
});

test('Peerless Bladesmen choose the charge weapon effect and apply distinct enhancements', () => {
  const chaos: ModelProfile = { ...fighter, name: 'Exultant', keywords: ["Emperor's Children", 'Character', 'Infantry'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Peerless Bladesmen'], roster: [
    { name: 'Exultant', models: [chaos], enhancements: ['Blinding Speed', 'Distortion', 'Faultless Opportunist'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...fighter, wounds: 8 }] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 12, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 4, active: 1, phaseOpening: '1:1:4',
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  const opened = applyAction(state, [], 1, { type: 'useBlindingSpeed', id: source.id }).state;
  const profile = boardModelProfile(opened, source);
  assert.ok(profile && hasModelRule(profile, 'Fights First'));
  assert.equal(profile.weapons?.[0].attacks, 2);
  assert.equal(profile.weapons?.[0].damage, 2);
  assert.equal(stratagemDiscounts(opened, 1, source.id, 'heroicIntervention').get('faultless:' + source.id)?.independent, true);
  const declare = { type: 'chooseExquisiteSwordsmanship', id: source.id, mode: 'sustained' } as const;
  assert.throws(() => applyAction(opened, [], 1, declare));
  const charged: Snapshot = { ...opened, charges: { '1-0': { phase: '1:1:3', dice: [3, 3], targets: ['2-0'],
    moved: true, movedModels: [source.id], successful: true } } };
  const selected = applyAction(charged, [], 1, declare).state;
  const swing = applyAction(selected, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0, mode: 'melee' }).state;
  const resolved = withRecordedMatchRandom([6, 1, 1, 1], () => applyAction(swing, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.extraHits, 1);
});

test('Rise to the Challenge grants a separate bearer-only Pile In, attack and Consolidation once per battle', () => {
  const chaos: ModelProfile = { ...fighter, name: 'Exultant', keywords: ["Emperor's Children", 'Character', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Peerless Bladesmen'], roster: [
    { name: 'Exultant', models: [chaos], enhancements: ['Rise to the Challenge'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...fighter, count: 3 }] }] }).state;
  const [source, a, b, c] = both.models!;
  source.position = { x: 10, y: 10 }; a.position = { x: 12, y: 10 }; b.position = { x: 10, y: 12 }; c.position = { x: 8, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 4, active: 1,
    pending: { type: 'transition', approvals: [1], reaction: null },
    fighting: { phase: '1:1:4', eligible: ['1-0', '2-0'], used: ['1-0', '2-0'] },
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [1, 2], moved: [] } } };
  assert.equal(riseToChallengeOptions(state)[0]?.id, source.id);
  const restart = applyAction(state, [], 1, { type: 'useRiseToChallenge', id: source.id, mode: 'sustained' }).state;
  assert.equal(currentFightMovement(restart)?.step, 'pileIn');
  const pile = applyAction(restart, [], 1, { type: 'reformUnit', id: source.id, fightMove: 'pileIn',
    moves: [{ id: source.id, position: { x: 11, y: 10 } }] }).state;
  assert.equal(pile.models?.[0].position?.x, 11);
  const advanced = applyAction(pile, [], 1, { type: 'passFightMovement', step: 'pileIn' }).state;
  const attack = applyAction(advanced, [], 1, { type: 'proposeShot', attacker: source.id, target: a.id, weapon: 0, mode: 'melee' }).state;
  const resolved = withRecordedMatchRandom([6, 1, 1], () => applyAction(attack, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.extraHits, 1);
  assert.equal(resolved.models?.[0].wounds, source.wounds);
  assert.deepEqual(resolved.models?.[0].position, pile.models?.[0].position);
  assert.equal(currentFightMovement(resolved)?.step, 'consolidate');
  const finished = applyAction(resolved, [], 1, { type: 'passFightMovement', step: 'consolidate' }).state;
  assert.equal(finished.riseToChallenge, undefined);
  assert.equal(riseToChallengeOptions({ ...finished, pending: state.pending }).length, 0);
});

test('Carnival of Excess empowers nearby allies and applies Dark Blessings, Warp Walker and the selected Possessed Blade', () => {
  const gun = { ...fighter.weapons![0], name: 'Boltgun', range: 18, keywords: ['Sustained Hits 1'] };
  const chaos: ModelProfile = { ...fighter, name: 'Exultant', keywords: ["Emperor's Children", 'Character', 'Infantry'],
    weapons: [fighter.weapons![0], gun, { ...fighter.weapons![0], name: 'Lash' }] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Carnival of Excess'], roster: [
    { name: 'Exultant', models: [chaos], enhancements: ['Possessed Blade', 'Warp Walker', 'Dark Blessings', 'Empyric Suffusion'] },
    { name: 'Daemons', models: [{ ...fighter, keywords: ['Legions of Excess', 'Daemon', 'Infantry'] }] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...fighter, weapons: [gun] }] }] }).state;
  const [source, daemon, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; daemon.position = { x: 14, y: 12 }; enemy.position = { x: 20, y: 10 };
  assert.deepEqual(possessedBladeOptions(both, 1)[0]?.weapons.map(weapon => weapon.index), [0, 2]);
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 1, setup: { sideWinner: 1, ready: [], formations: {
    1: { reserves: [], passengers: [], possessedBlades: { [source.id]: 2 } }, 2: { reserves: [], passengers: [] },
  } } };
  assert.ok(daemonicEmpowerment(state, source));
  assert.ok(daemonicEmpowerment(state, daemon));
  assert.equal(fixedAdvance(state, source.id)?.distance, 6);
  assert.equal(stratagemDiscounts(state, 1, source.id, 'heroicIntervention').get('empyric:' + source.id)?.name, 'Empyric Suffusion');
  assert.equal(boardModelProfile(state, source)?.weapons?.[2].attacks, 2);
  assert.equal(boardModelProfile(state, source)?.weapons?.[0].attacks, 1);
  const shot = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 1 }).state;
  const fired = withRecordedMatchRandom([5, 1, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.extraHits, 1);
  const incoming = applyAction({ ...state, active: 2 }, [], 2, { type: 'proposeShot', attacker: enemy.id, target: source.id, weapon: 0 }).state;
  const ward = applyAction(incoming, [], 1, { type: 'resolvePhaseDefence', id: source.id, use: true }).state;
  assert.equal(phaseDefenceSave(ward, source.id), 3);
  assert.equal(phaseDefenceSave(ward, daemon.id), undefined);
  enemy.position = { x: 12, y: 10 };
  const fighting: Snapshot = { ...state, phase: 4,
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  const swing = applyAction(fighting, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 2, mode: 'melee',
    attackAbilities: [{ source: source.id, rule: 'Possessed Blade' }] }).state;
  const resolved = withRecordedMatchRandom([4, 1, 6, 4], () => applyAction(swing, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.models?.[2].wounds, 0);
  assert.match(resolved.lastShot?.dicePools?.[0]?.weapon ?? '', /Lash/);
});

test('Court of the Phoenician restricts enhanced melee targets and applies its bearer upgrades and Fulgrim discount', () => {
  const exultant: ModelProfile = { ...fighter, name: 'Lord Exultant', keywords: ["Emperor's Children", 'Lord Exultant', 'Character', 'Infantry'] };
  const prince: ModelProfile = { ...exultant, name: 'Daemon Prince', keywords: ["Emperor's Children", 'Daemon Prince', 'Character'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Court of the Phoenician'], roster: [
    { name: exultant.name, models: [exultant], enhancements: ['Exalted Patron', 'Soulstain Made Manifest', 'Tears of the Phoenix'] },
    { name: prince.name, models: [prince], enhancements: ['Spiritsliver'] },
    { name: 'Fulgrim', models: [{ ...prince, name: 'Fulgrim', keywords: ["Emperor's Children", 'Fulgrim', 'Daemon', 'Character'] }] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Already engaged', models: [fighter] }, { name: 'New target', models: [{ ...fighter, wounds: 7 }] },
  ] }).state;
  const [source, daemon, fulgrim, old, target] = both.models!;
  source.position = { x: 10, y: 10 }; daemon.position = { x: 15, y: 15 }; fulgrim.position = { x: 10, y: 20 };
  old.position = { x: 12, y: 10 }; target.position = { x: 10, y: 12 };
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 4, active: 1, phaseOpening: '1:1:4',
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } },
    charges: { '1-0': { phase: '1:1:3', dice: [3, 3], moved: true, movedModels: [source.id], successful: true } },
    courtEngagements: { '1-0': ['2-0'] } };
  assert.equal(movementCharacteristic(state, source), exultant.movement! + 1);
  assert.equal(boardModelProfile(state, daemon)?.weapons?.[0].attacks, fighter.weapons![0].attacks as number + 1);
  assert.equal(boardModelProfile(state, daemon)?.weapons?.[0].strength, fighter.weapons![0].strength + 1);
  assert.equal(rosterStratagemPayments({ ...state, phase: 1 }, 1, ['1-2'], 'Sinuous Breach')[0]?.label, '0 CP · Master of the Pageant');
  assert.equal(moraleAbilityOptions(state, 1, source.id).find(option => option.rule === 'Soulstain Made Manifest')?.targets[0].penalties?.['2-0'], 1);
  const ready = applyAction(state, [], 1, { type: 'useMoraleAbility', rule: 'Soulstain Made Manifest', id: source.id, target: 'skip' }).state;
  const performed = applyAction(ready, [], 1, { type: 'useSensationalPerformance', id: source.id }).state;
  assert.throws(() => applyAction(performed, [], 1, { type: 'proposeShot', attacker: source.id, target: old.id, weapon: 0, mode: 'melee' }), /Sensational Performance/);
  const shot = applyAction(performed, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0, mode: 'melee' }).state;
  const resolved = withRecordedMatchRandom([4, 4, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.wound.threshold, 3);
  assert.equal(resolved.lastShot?.dicePools?.[0]?.saves[0].ap, -1);
});

test('Internal Rivalries starts with the Warlord, transfers after a Character kill and applies Favoured Champion benefits', () => {
  const exultant: ModelProfile = { ...fighter, name: 'Lord Exultant', keywords: ["Emperor's Children", 'Lord Exultant', 'Character', 'Infantry'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Slaanesh’s Chosen'], roster: [
    { name: 'Warlord', models: [{ ...exultant, keywords: [...exultant.keywords, 'Warlord'] }], enhancements: ['Repulsed by Weakness', 'Eager to Prove'] },
    { name: 'Challenger', models: [exultant], enhancements: ['Slayer of Champions', 'Proud and Vainglorious'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...fighter, wounds: 1, save: 7, keywords: ['Infantry', 'Character'] }] },
    { name: 'Retreat', models: [fighter] },
  ] }).state;
  const [warlord, contender, enemy, possibleRetreat] = both.models!;
  warlord.position = { x: 10, y: 10 }; contender.position = { x: 20, y: 10 };
  enemy.position = { x: 22, y: 10 }; possibleRetreat.position = { x: 12, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 4, active: 1,
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  const retreat = fallBackOptions({ ...state, phase: 1, active: 2 }, 2, possibleRetreat.id);
  assert.equal(retreat?.hazardPenalty, 1);
  assert.equal(retreat?.ordered, false);
  assert.equal(favouredChampions(state, 1), '1-0');
  assert.equal(movementCharacteristic(state, warlord), exultant.movement! + 2);
  assert.equal(freeChargeRerollRule(state, 1, warlord.id), 'Eager to Prove');
  assert.equal(commanderLeadershipReroll(state, contender), 'Proud and Vainglorious');
  assert.equal(advanceFor({ ...state, advances: { '1-1': { roll: 5, penalty: 2, turn: cpTurn(state) } } }, contender.id), 5);
  assert.ok(boardModelProfile(state, contender)?.weapons?.[0].keywords.includes('Precision'));
  const aim = applyAction(state, [], 1, { type: 'proposeShot', attacker: contender.id, target: enemy.id, weapon: 0, mode: 'melee' }).state;
  const resolved = withRecordedMatchRandom([4, 3, 1], () => applyAction(aim, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.wound.threshold, 3);
  assert.equal(resolved.lastShot?.dicePools?.[0]?.saves[0]?.ap, -1);
  assert.equal(favouredChampions(resolved, 1), '1-1');
  assert.equal(boardModelProfile(resolved, contender)?.oc, 2);
});

test('Coterie validates Embrace the Pain and Unshakeable Opponents at their own timing', () => {
  const { state } = coterieState();
  assert.throws(() => applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Embrace the Pain', units: ['1-0'] }), /цели/);
  const ready = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Unshakeable Opponents', units: ['1-0'] }).state;
  assert.equal(rosterStratagemActive(ready, 'Unshakeable Opponents', '1-0', true), true);
  const fight = { ...state, phase: 4, phaseOpening: '1:1:4' };
  assert.equal(rosterStratagemActive(applyAction(fight, [], 1, {
    type: 'useRosterStratagem', rule: 'Embrace the Pain', units: ['1-0'],
  }).state, 'Embrace the Pain', '1-0'), true);
});

function incomingFight(state: Snapshot, cp = 1) {
  state.phase = 4;
  state.active = 2;
  state.scores![1]!.cp = cp;
  state.fightMovement = { phase: '1:2:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const [front, , , enemy] = state.models!;
  state.armies![2]![0].models[0].weapons = [{ name: 'Test weapon', range: null, attacks: 1, hit: 3,
    strength: 10, ap: -2, damage: 3, count: 1, keywords: [] }];
  return applyAction(state, [], 2, { type: 'proposeShot', mode: 'melee', attacker: enemy.id, target: front.id, weapon: 0 }).state;
}

test('Synaptic Channelling extends Synapse range in either Command phase until end of turn', () => {
  const state = commandState();
  const [, , second] = state.models!;
  second.position = { x: 28, y: 20 };
  state.rosterDetachments = { 1: ['Synaptic Nexus'] };
  state.armyFactions = { 1: 'Tyranids' };
  state.active = 2;
  const use = { type: 'useRosterStratagem', rule: 'Synaptic Channelling', units: ['1-0'] } as const;
  assert.equal(unitInSynapseRange(state, 1, '1-1'), false);
  assert.throws(() => applyAction(state, [], 1, { ...use, units: ['1-1'] }), /Недопустимые цели/);
  const result = applyAction(state, [], 1, { ...use, units: [...use.units] }).state;
  assert.equal(result.scores?.[1]?.cp, 1);
  assert.equal(unitInSynapseRange({ ...result, phase: 4 }, 1, '1-1'), true);
  assert.equal(unitInSynapseRange({ ...result, round: 2, active: 1 }, 1, '1-1'), false);
});

test('Reinforced Hive Node worsens the AP of the attack being resolved against a Synapse unit', () => {
  const state = commandState();
  state.rosterDetachments = { 1: ['Synaptic Nexus'] };
  const pending = incomingFight(state);
  const protectedState = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule: 'Reinforced Hive Node', units: ['1-0'] }).state;
  assert.equal(protectedState.scores?.[1]?.cp, 0);
  const resolved = withRecordedMatchRandom([6, 6, 6], () => applyAction(protectedState, [], 1, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.saves?.[0]?.ap, -1);
  assert.equal(resolved.models![0].wounds, 2);
});

test('Override Instincts allows shooting and charging after a completed Fall Back in Synapse range', () => {
  const state = commandState();
  const [, , second, target] = state.models!;
  target.position = { x: 35, y: 20 };
  state.rosterDetachments = { 1: ['Synaptic Nexus'] };
  state.armyFactions = { 1: 'Tyranids' };
  state.phase = 1;
  const use: Command['action'] = { type: 'useRosterStratagem', rule: 'Override Instincts', units: ['1-1'] };
  assert.throws(() => applyAction(state, [], 1, use), /Недопустимые цели/);
  state.fallBacks = { '1-1': { turn: cpTurn(state), mode: 'ordered', moved: true } };
  assert.equal(canShootAfterRetreat({ ...state, phase: 2 }, second), false);
  assert.match(declareChargeIssue({ ...state, phase: 3 }, 1, [second]) ?? '', /отступал/);
  const result = applyAction(state, [], 1, use).state;
  assert.equal(result.scores?.[1]?.cp, 1);
  assert.equal(canShootAfterRetreat({ ...result, phase: 2 }, second), true);
  assert.equal(declareChargeIssue({ ...result, phase: 3 }, 1, [second]), undefined);
  assert.equal(canShootAfterRetreat({ ...result, active: 2, phase: 2 }, second), false);
});

test('Irresistible Will enables hit and wound rerolls of ones against the marked unit', () => {
  const state = commandState();
  const [front, , , enemy] = state.models!;
  state.rosterDetachments = { 1: ['Synaptic Nexus'] };
  state.phase = 4;
  state.scores![1]!.cp = 1;
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const use = { type: 'useIrresistibleWill', unit: '1-0', target: '2-0' } as const;
  assert.throws(() => applyAction(state, [], 1, { ...use, unit: '1-1' }), /Synapse/);
  const enabled = applyAction(state, [], 1, use).state;
  assert.equal(enabled.scores?.[1]?.cp, 0);
  const proposed = applyAction(enabled, [], 1, { type: 'proposeShot', mode: 'melee',
    attacker: front.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([1, 6, 1, 6, 6, 1], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  assert.deepEqual(result.lastShot?.hitRerolls, [{ index: 0, value: 6, source: 'Irresistible Will' }]);
  assert.deepEqual(result.lastShot?.woundRerolls, [{ index: 0, value: 6, source: 'Irresistible Will' }]);
});

test('The Smothering Shadow follows an enemy failed test and resolves six mortal-wound dice', () => {
  const state = commandState();
  const [, , , enemy] = state.models!;
  state.rosterDetachments = { 1: ['Synaptic Nexus'] };
  state.active = 2;
  enemy.wounds = 4;
  const use = { type: 'useSmotheringShadow', unit: '1-0', target: '2-0' } as const;
  assert.throws(() => applyAction(state, [], 1, use), /провалил Battle-shock/);
  const failed = applyAction(state, [], 2, { type: 'rollBattleShock', id: enemy.id, dice: [1, 1] }).state;
  assert.deepEqual(failed.smotheringShadow?.targets, ['2-0']);
  const skipped = applyAction(failed, [], 1, { type: 'skipSmotheringShadow' }).state;
  assert.throws(() => applyAction(skipped, [], 1, use), /провалил Battle-shock/);
  const resolved = withRecordedMatchRandom([1, 2, 3, 4, 5, 6], () => applyAction(failed, [], 1, use));
  assert.equal(resolved.state.models?.at(-1)?.wounds, 0);
  assert.equal(resolved.state.scores?.[1]?.cp, 1);
  assert.match(resolved.label, /смертельных ран: 4/);
});

test('Unseen Lurkers forces an attacker to reselect targets and forbids declaring the same out-of-range shot', () => {
  const state = commandState();
  const [front, leader, second, enemy] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Vanguard Invader'];
  leader.position = { x: 20, y: 22 };
  second.position = { x: 22, y: 23 };
  enemy.position = { x: 40, y: 20 };
  state.phase = 2;
  state.active = 2;
  state.rosterDetachments = { 1: ['Vanguard Onslaught'] };
  state.armies![2]![0].models[0].weapons = [{ name: 'Test gun', range: 24, attacks: 1, hit: 3,
    strength: 4, ap: -1, damage: 1, count: 1, keywords: [] }];
  const shot = { type: 'proposeShot', attacker: enemy.id, target: front.id, weapon: 0 } as const;
  const pending = applyAction(state, [], 2, shot).state;
  const protectedState = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule: 'Unseen Lurkers', units: ['1-0'] }).state;
  assert.equal(protectedState.pending, null);
  assert.equal(protectedState.scores?.[1]?.cp, 1);
  assert.throws(() => applyAction(protectedState, [], 2, shot), /Unseen Lurkers/);
  assert.doesNotThrow(() => applyAction(protectedState, [], 2, { ...shot, target: second.id }));
});

test('Vanguard Surprise Assault tests the declared enemy and grants both bonuses after a failed test', () => {
  const state = commandState();
  const [front, , , enemy] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Vanguard Invader'];
  state.phase = 4;
  state.scores![1]!.cp = 1;
  state.rosterDetachments = { 1: ['Vanguard Onslaught'] };
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const use = { type: 'useVanguardSurpriseAssault', target: '2-0' } as const;
  assert.throws(() => applyAction(state, [], 1, use), /объявленную цель/);
  const pending = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee',
    attacker: front.id, target: enemy.id, weapon: 0 }).state;
  const surprised = withRecordedMatchRandom([1, 1], () => applyAction(pending, [], 1, use)).state;
  assert.equal(surprised.scores?.[1]?.cp, 0);
  assert.equal(surprised.battleShockResults?.at(-1)?.passed, false);
  const result = withRecordedMatchRandom([2, 5, 1], () => applyAction(surprised, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.hit?.threshold, 2);
  assert.equal(result.lastShot?.dicePools?.[0]?.wound?.threshold, 5);
});

test('Unending Swarm defences change Hit or Blast without replacing the attack', () => {
  const base = commandState();
  const [front, leader, second, enemy] = base.models!;
  front.keywords = [...(front.keywords ?? []), 'Endless Multitude'];
  leader.position = { x: 20, y: 23 };
  second.position = { x: 21, y: 24 };
  enemy.position = { x: 30, y: 20 };
  base.models!.push(...[2, 3, 4].map(index => ({ ...front, id: '1-0-0-' + index, position: { x: 19, y: 20 + index } })));
  base.phase = 2;
  base.active = 2;
  base.rosterDetachments = { 1: ['Unending Swarm'] };
  base.armies![2]![0].models[0].weapons = [{ name: 'Blast gun', range: 24, attacks: 1, hit: 3,
    strength: 4, ap: 0, damage: 1, count: 1, keywords: ['Blast'] }];
  const pending = applyAction(base, [], 2, { type: 'proposeShot', attacker: enemy.id, target: front.id, weapon: 0 }).state;
  const resolve = (prepared: Snapshot) => withRecordedMatchRandom([2, 2, 2, 2], () => applyAction(prepared, [], 1, { type: 'approve' })).state;
  const use = (rule: 'Teeming Masses' | 'Preservation Imperative') =>
    applyAction(pending, [], 1, { type: 'useRosterStratagem', rule, units: ['1-0'] }).state;
  const teeming = use('Teeming Masses');
  assert.equal(teeming.scores?.[1]?.cp, 1);
  assert.equal(resolve(teeming).lastShot?.dicePools?.[0]?.hit.threshold, 4);
  assert.equal(resolve(teeming).lastShot?.bonusAttacks, 1);
  const preserved = use('Preservation Imperative');
  assert.equal(preserved.scores?.[1]?.cp, 1);
  assert.equal(resolve(preserved).lastShot?.bonusAttacks ?? 0, 0);
});

test('Swarming Masses grants Sustained Hits and Critical Hits on fives to a unit of at least 15', () => {
  const state = commandState();
  const [front, , , enemy] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Endless Multitude'];
  state.phase = 4;
  state.scores![1]!.cp = 1;
  state.rosterDetachments = { 1: ['Unending Swarm'] };
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  state.models!.push(...Array.from({ length: 13 }, (_, index) => (
    { ...front, id: '1-0-0-' + (index + 1), position: { x: 18 - (index % 3), y: 20 + Math.floor(index / 3) } })));
  const prepared = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Swarming Masses', units: ['1-0'] }).state;
  const attack = applyAction(prepared, [], 1, { type: 'proposeShot', mode: 'melee', attacker: front.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([5, 1, 1], () => applyAction(attack, [], 2, { type: 'approve' })).state;
  assert.equal(prepared.scores?.[1]?.cp, 0);
  assert.equal(result.lastShot?.extraHits, 1);
});

test('Bounding Advance gives a fixed 6-inch Advance without spending a die or allowing a reroll', () => {
  const state = commandState();
  const [front, , , enemy] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Endless Multitude'];
  enemy.position = { x: 35, y: 20 };
  state.phase = 1;
  state.rosterDetachments = { 1: ['Unending Swarm'] };
  const prepared = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Bounding Advance', units: ['1-0'] }).state;
  const advanced = withRecordedMatchRandom([], () => applyAction(prepared, [], 1, { type: 'rollAdvance', id: front.id }), true).state;
  assert.equal(advanced.advances?.['1-0']?.roll, 6);
  assert.equal(advanced.advances?.['1-0']?.fixed, true);
  assert.equal(canRerollAdvance(advanced, 1, front.id), false);
});

test('Unending Waves recreates the destroyed bodyguard with new IDs in Strategic Reserves once per battle', () => {
  const state = commandState();
  const [front, leader] = state.models!;
  state.phase = 2;
  state.rosterDetachments = { 1: ['Unending Swarm'] };
  state.setup = { sideWinner: 1, ready: [1, 2] };
  state.armies![1]![0].models[0].keywords = ['Tyranids', 'Endless Multitude'];
  state.armies![1]![0].models[1].keywords.push('Character');
  const removeLeader = applyAction(state, [], 1, { type: 'setWounds', id: leader.id, wounds: 0 }).state;
  const destroyed = applyAction(removeLeader, [], 1, { type: 'setWounds', id: front.id, wounds: 0 }).state;
  const use = { type: 'useUnendingWaves', unit: '1-0' } as const;
  assert.throws(() => applyAction(removeLeader, [], 1, use), /уничтоженный отряд/);
  const result = applyAction(destroyed, [], 1, use).state;
  assert.equal(result.scores?.[1]?.cp, 0);
  assert.deepEqual(result.setup?.formations?.[1].reserves, [2]);
  assert.deepEqual(result.armies?.[1]?.[2].models.map(model => model.name), ['Fighter']);
  assert.equal(result.models?.find(model => model.id === '1-2-0-0')?.wounds, front.maxWounds);
  assert.equal(result.models?.find(model => model.id === front.id)?.wounds, 0);
  assert.throws(() => applyAction({ ...result, scores: { 1: { cp: 2, primary: 0, secondary: 0 } } }, [], 1, use), /уничтоженный отряд/);
});

test('December Crusher Stampede rejects the retired Massive Impact action', () => {
  const state = commandState();
  const [front] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Monster'];
  state.phase = 3;
  state.rosterDetachments = { 1: ['Crusher Stampede'] };
  state.crushingImpactWindow = '1-0';
  state.charges = { '1-0': { phase: '1:1:3', dice: [3, 3], moved: true, successful: true,
    movedModels: [front.id], targets: ['2-0'] } };
  const use = { type: 'useMassiveImpact', id: front.id, target: '2-0' } as const;
  assert.throws(() => withRecordedMatchRandom([1, 2, 3, 4, 5, 6], () => applyAction(state, [], 1, use)), /Subdermal Cysts/);
  assert.equal(state.scores?.[1]?.cp, 2);
});

test('Savage Roar reduces Hit and Wound from the attacker whose triggered test failed', () => {
  const state = commandState();
  const [front] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Monster'];
  state.rosterDetachments = { 1: ['Crusher Stampede'] };
  const pending = incomingFight(state);
  const protective = withRecordedMatchRandom([1, 1], () => applyAction(pending, [], 1,
    { type: 'useRosterStratagem', rule: 'Savage Roar', units: ['1-0'] })).state;
  assert.equal(protective.scores?.[1]?.cp, 0);
  assert.equal(protective.battleShockResults?.at(-1)?.passed, false);
  const resolved = withRecordedMatchRandom([4, 3, 6], () => applyAction(protective, [], 1, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.hit.threshold, 4);
  assert.equal(resolved.lastShot?.dicePools?.[0]?.wound.threshold, 3);
});

test('Swarm-guided Salvoes ignores the ranged Hit penalty for a selected Tyranids Monster', () => {
  const state = commandState();
  const [front, , , enemy] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Monster'];
  enemy.position = { x: 30, y: 20 };
  enemy.keywords = ['Vehicle', 'Stealth'];
  state.phase = 2;
  state.rosterDetachments = { 1: ['Crusher Stampede'] };
  state.scores![1]!.cp = 1;
  state.armies![1]![0].models[0].weapons = [{ name: 'Test gun', range: 24, attacks: 1, hit: 3,
    strength: 4, ap: -1, damage: 1, count: 1, keywords: [] }];
  const use: Command['action'] = { type: 'useRosterStratagem', rule: 'Swarm-guided Salvoes', units: ['1-0'] };
  assert.throws(() => applyAction({ ...state, phase: 4 }, [], 1, use), /Недопустимые цели/);
  const protectedState = applyAction(state, [], 1, use).state;
  const pending = applyAction(protectedState, [], 1, { type: 'proposeShot', attacker: front.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([3, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(protectedState.scores?.[1]?.cp, 0);
  assert.equal(result.lastShot?.dicePools?.[0]?.hit.threshold, 3);
});

test('Untrammelled Ferocity grants MOBILE without an extra Battle-shock die', () => {
  const state = commandState();
  const [front, leader, second, enemy] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Monster'];
  front.position = { x: 18, y: 20 };
  leader.position = { x: 18, y: 21.5 };
  second.position = { x: 35, y: 30 };
  enemy.position = { x: 40, y: 20 };
  state.phase = 1;
  state.rosterDetachments = { 1: ['Crusher Stampede'] };
  state.layout = { id: 'terrain', name: 'Terrain test', objectives: [], terrain: [
    { name: 'Tall wall', category: 'dense', polygon: [{ x: 22, y: 18 }, { x: 23, y: 18 }, { x: 23, y: 25 }, { x: 22, y: 25 }],
      height: 5, platforms: [] },
  ] };
  const use: Command['action'] = { type: 'useRosterStratagem', rule: 'Untrammelled Ferocity', units: ['1-0'] };
  const movement: Command['action'] = { type: 'reformUnit', id: front.id, moves: [
    { id: front.id, position: { x: 25, y: 20 } }, { id: leader.id, position: { x: 25, y: 21.5 } },
  ] };
  assert.throws(() => applyAction(state, [], 1, movement), /твёрдое препятствие/);
  const prepared = applyAction(state, [], 1, use).state;
  const moved = withRecordedMatchRandom([], () => applyAction(prepared, [], 1, movement), true).state;
  assert.equal(moved.scores?.[1]?.cp, 1);
  assert.equal(moved.diceStats?.[1]?.d6?.count ?? 0, 0);
  assert.deepEqual(moved.models?.slice(0, 2).map(model => model.battleShocked ?? false), [false, false]);
});

test('Synaptic Goading redirects a Surge to the closest objective and rerolls its D6 once', () => {
  const state = commandState();
  const [front, leader, second, enemy] = state.models!;
  state.active = 2;
  state.phase = 2;
  state.rosterDetachments = { 1: ['Unending Swarm'] };
  state.armyFactions = { 1: 'Tyranids' };
  front.position = { x: 20, y: 24 };
  leader.position = { x: 20, y: 22 };
  second.keywords = [...(second.keywords ?? []), 'Endless Multitude'];
  enemy.position = { x: 32, y: 20 };
  state.layout = { id: 'goals', name: 'Objectives', terrain: [], objectives: [
    { name: 'Closest', marker: { x: 16, y: 20 } }, { name: 'Far', marker: { x: 38, y: 20 } },
  ] };
  state.proximityMove = { owner: 1, trigger: '2-0', options: [{ unit: '1-1', rule: 'Insurmountable Odds' }] };
  const use = { type: 'useSynapticGoading', unit: '1-1', objective: 0 } as const;
  assert.throws(() => applyAction(state, [], 1, { ...use, objective: 1 }), /ближайшую цель/);
  const chosen = applyAction(state, [], 1, use).state;
  assert.equal(chosen.scores?.[1]?.cp, 1);
  const initialRoll = withRecordedMatchRandom([1], () => applyAction(chosen, [], 1,
    { type: 'acceptProximityMove', unit: '1-1', surgeTarget: '2-0' })).state;
  assert.equal(initialRoll.proximityMove?.options[0]?.limit, 1);
  const reroll = { type: 'rerollSynapticGoading', unit: '1-1' } as const;
  const boosted = withRecordedMatchRandom([6], () => applyAction(initialRoll, [], 1, reroll)).state;
  assert.equal(boosted.proximityMove?.options[0]?.limit, 6);
  assert.throws(() => applyAction(boosted, [], 1, reroll), /недоступен/);
  assert.throws(() => applyAction(boosted, [], 1, { type: 'finishProximityMove', unit: '1-1',
    moves: [{ id: second.id, position: { x: 27, y: 20 } }] }), /ближайшей цели/);
  const moved = applyAction(boosted, [], 1, { type: 'finishProximityMove', unit: '1-1',
    moves: [{ id: second.id, position: { x: 16, y: 20 } }] }).state;
  assert.deepEqual(moved.models?.find(model => model.id === second.id)?.position, { x: 16, y: 20 });
});

test('Catalytic Biofortification gives a Norn Assimilator a 4+ Feel No Pain only against mortal wounds', () => {
  const state = commandState();
  const [front, leader] = state.models!;
  front.unit = 'Norn Assimilator';
  leader.unit = 'Norn Assimilator';
  state.rosterDetachments = { 1: ['Talons of the Norn Queen'] };
  state.phase = 3;
  state.floatingDeathDamage = { target: '1-0', wounds: 2 };
  const used = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Catalytic Biofortification', units: ['1-0'] }).state;
  assert.equal(used.scores?.[1]?.cp, 1);
  assert.equal(feelNoPainThreshold(used, front), undefined);
  assert.equal(feelNoPainThreshold(used, front, true), 4);
  assert.equal(feelNoPainThreshold({ ...used, phase: 4 }, front, true), undefined);
});

test('Tanglestrike Rounds marks a surviving hit target and reduces only Move until the next friendly Command phase', () => {
  const state = commandState();
  const [front, , , enemy] = state.models!;
  front.unit = 'Norn Assimilator';
  enemy.position = { x: 35, y: 20 };
  state.phase = 2;
  state.rosterDetachments = { 1: ['Talons of the Norn Queen'] };
  state.armies![1]![0].models[0].weapons = [{ name: 'Test weapon', range: 24, attacks: 1, hit: null,
    strength: 20, ap: 0, damage: 1, count: 1, keywords: ['Torrent'] }];
  const use = { type: 'useTanglestrikeRounds', target: '2-0' } as const;
  assert.throws(() => applyAction(state, [], 1, use), /только что попал/);
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: front.id, weapon: 0, target: enemy.id }).state;
  const shot = withEvaluationSeed(686, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  const marked = applyAction(shot, [], 1, use).state;
  assert.equal(marked.scores?.[1]?.cp, 1);
  assert.equal(postShotMovementPenalty({ ...marked, active: 2, phase: 1 }, enemy.id, 'move'), 2);
  assert.equal(postShotMovementPenalty({ ...marked, active: 2, phase: 1 }, enemy.id, 'advance'), 0);
  assert.equal(postShotMovementPenalty({ ...marked, active: 2, phase: 3 }, enemy.id, 'charge'), 0);
  assert.equal(postShotMovementPenalty({ ...marked, active: 1, round: 2, phase: 0 }, enemy.id, 'move'), 0);
});

test('Imperative Dominance grants a unit a Synapse-dependent imperative until next friendly Command', () => {
  const state = commandState();
  const [, leader, second, enemy] = state.models!;
  enemy.position = { x: 35, y: 20 };
  state.rosterDetachments = { 1: ['Synaptic Nexus'] };
  state.armyFactions = { 1: 'Tyranids' };
  const use = { type: 'useImperativeDominance', unit: '1-1', mode: 'Surging Vitality' } as const;
  assert.throws(() => applyAction({ ...state, active: 2 }, [], 1, use), /командную фазу/);
  const result = applyAction(state, [], 1, use).state;
  assert.equal(result.scores?.[1]?.cp, 1);
  assert.equal(imperativeDominanceActive({ ...result, active: 2, phase: 4 }, second.id, use.mode), true);
  assert.equal(imperativeDominanceActive({ ...result, round: 2, phase: 0 }, second.id, use.mode), false);
  const advanced = withRecordedMatchRandom([3], () => applyAction({ ...result, phase: 1 }, [], 1,
    { type: 'rollAdvance', id: second.id })).state;
  assert.equal(advanced.advances?.['1-1']?.bonus, 1);
  const separated = { ...result, models: result.models!.map(model => model.id === leader.id ? { ...model, position: { x: 4, y: 4 } } : model) };
  assert.equal(imperativeDominanceActive(separated, second.id, use.mode), false);
});

test('Rapacious Hunger regenerates an injured Harvester that just destroyed an enemy unit', () => {
  const state = commandState();
  const [front, , , enemy] = state.models!;
  front.keywords = [...(front.keywords ?? []), 'Harvester'];
  front.maxWounds = 5;
  front.wounds = 1;
  enemy.wounds = 0;
  state.phase = 4;
  state.rosterDetachments = { 1: ['Assimilation Swarm'] };
  state.assimilationDestruction = { phase: '1:1:4', attacker: '1-0', destroyed: ['2-0'] };
  const command = { type: 'useAssimilationRegeneration', rule: 'Rapacious Hunger', source: '1-0', unit: '1-0', heal: front.id } as const;
  const result = withRecordedMatchRandom([], () => applyAction(state, [], 1, command), true).state;
  assert.equal(result.models?.[0]?.wounds, 4);
  assert.equal(result.scores?.[1]?.cp, 1);
  assert.equal(result.assimilationRegenerated?.['1-0'], '1:1:4');
  assert.throws(() => applyAction(result, [], 1, command), /Regeneration/);
});

test('Reclaim Biomass lets a nearby Harvester regenerate an injured Tyranids unit after a friendly unit dies', () => {
  const state = commandState();
  const [front, leader, second] = state.models!;
  state.phase = 3;
  state.rosterDetachments = { 1: ['Assimilation Swarm'] };
  second.keywords = [...(second.keywords ?? []), 'Harvester'];
  second.wounds = 1;
  front.wounds = 0;
  leader.wounds = 0;
  state.manualStratagemCasualties = { phase: '1:1:3', models: [{ id: front.id, position: front.position! }] };
  const use = { type: 'useAssimilationRegeneration', rule: 'Reclaim Biomass', source: '1-1', unit: '1-1', heal: second.id } as const;
  assert.throws(() => applyAction({ ...state, manualStratagemCasualties: undefined }, [], 1, use), /Regeneration/);
  const result = applyAction(state, [], 1, use).state;
  assert.equal(result.models?.find(model => model.id === second.id)?.wounds, 2);
  assert.equal(result.scores?.[1]?.cp, 1);
});

test('Broodguard Impulse grants friendly Tyranids +1 to Wound against the exact enemy that destroyed a Harvester', () => {
  const state = commandState();
  const [front, , harvester, enemy] = state.models!;
  harvester.keywords = [...(harvester.keywords ?? []), 'Harvester'];
  harvester.wounds = 0;
  state.phase = 4;
  state.scores![1]!.cp = 1;
  state.rosterDetachments = { 1: ['Assimilation Swarm'] };
  state.assimilationDestruction = { phase: '1:1:4', attacker: '2-0', destroyed: ['1-1'] };
  state.manualStratagemCasualties = { phase: '1:1:4', models: [{ id: harvester.id, position: harvester.position! }] };
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const use = { type: 'useBroodguardImpulse', unit: '1-1' } as const;
  const result = applyAction(state, [], 1, use).state;
  assert.deepEqual(result.broodguardPrey?.[1], ['2-0']);
  const pending = applyAction(result, [], 1, { type: 'proposeShot', mode: 'melee', attacker: front.id, target: enemy.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([4, 5, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.wound.threshold, 5);
});

test('Alien Physiology worsens a superior Strength attack into a Tyranid Warriors unit', () => {
  const state = commandState();
  state.models![0].unit = 'Tyranid Warriors with Melee Bio-Weapons';
  state.rosterDetachments = { 1: ['Warrior Bioform Onslaught'] };
  const pending = incomingFight(state);
  const defended = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule: 'Alien Physiology', units: ['1-0'] }).state;
  const result = withRecordedMatchRandom([6, 3, 6], () => applyAction(defended, [], 1, { type: 'approve' })).state;
  assert.equal(defended.scores?.[1]?.cp, 0);
  assert.equal(result.lastShot?.dicePools?.[0]?.wound.threshold, 3);
});

test('Parasitic Payload lets the selected Warriors ignore cover without bypassing Stealth', () => {
  const state = commandState();
  const [front, , , enemy] = state.models!;
  front.unit = 'Tyranid Warriors with Ranged Bio-Weapons';
  enemy.position = { x: 35, y: 20 };
  state.phase = 2;
  state.scores![1]!.cp = 1;
  state.rosterDetachments = { 1: ['Warrior Bioform Onslaught'] };
  state.armies![2]![0].models[0].rules = ['Stealth'];
  state.rosterStratagemEffects = { 'Sump-smog Screen:2-0': '1:1:2' };
  state.armies![1]![0].models[0].weapons = [{ name: 'Test gun', range: 24, attacks: 1, hit: 3,
    strength: 40, ap: -1, damage: 1, count: 1, keywords: [] }];
  const use: Command['action'] = { type: 'useRosterStratagem', rule: 'Parasitic Payload', units: ['1-0'] };
  assert.throws(() => applyAction(state, [], 1, use), /Недопустимые цели/);
  const selected = applyAction(state, [], 1, { type: 'selectShootingUnit', id: front.id }).state;
  const prepared = applyAction(selected, [], 1, use).state;
  const resolve = (opening: Snapshot) => {
    const shot = applyAction(opening, [], 1, { type: 'proposeShot', attacker: front.id, target: enemy.id, weapon: 0 }).state;
    // The unspent CP opens a nested roll trace. Seed both branches for the same hit, wound and save (5, 5, 5).
    return withEvaluationSeed(1174, () =>
      applyAction(shot, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  };
  const normal = resolve(selected);
  const payload = resolve(prepared);
  assert.equal(prepared.scores?.[1]?.cp, 0);
  assert.equal(normal?.hit.threshold, 4);
  assert.equal(payload?.hit.threshold, 4);
  assert.equal(normal?.saves[0]?.threshold, 4);
  assert.equal(payload?.saves[0]?.threshold, 4);
  const withoutStealth = (phase: Snapshot) => {
    const copy = structuredClone(phase);
    copy.armies![2]![0].models[0].rules = [];
    return copy;
  };
  assert.equal(resolve(withoutStealth(selected))?.hit.threshold, 4);
  assert.equal(resolve(withoutStealth(prepared))?.hit.threshold, 3);

});

test('Synaptic Micronodes secures a Warriors-controlled objective during the end-of-Movement approval', () => {
  const state = commandState();
  const [front, , , enemy] = state.models!;
  front.unit = 'Tyranid Warriors with Melee Bio-Weapons';
  enemy.position = { x: 35, y: 20 };
  state.phase = 1;
  state.rosterDetachments = { 1: ['Warrior Bioform Onslaught'] };
  state.layout = { id: 'goal', name: 'Goal', terrain: [], objectives: [{ name: 'Home', marker: { x: 20, y: 20 } }] };
  const use = { type: 'useSynapticMicronodes', unit: '1-0', objective: 0 } as const;
  assert.throws(() => applyAction(state, [], 1, use), /Tyranid Warriors/);
  state.pending = { type: 'transition', approvals: [2], reaction: null };
  const result = applyAction(state, [], 1, use).state;
  assert.equal(result.objectiveState?.[0].secured, 1);
  assert.deepEqual(result.pending?.type === 'transition' && result.pending.approvals, []);
  assert.equal(result.scores?.[1]?.cp, 1);
});

test('Hypersensory Adaptations gives friendly observers +6 inches of detection against the selected visible enemy', () => {
  const state = commandState();
  const [front, , , enemy] = state.models!;
  front.unit = 'Neurolictor';
  enemy.position = { x: 29, y: 20 };
  state.phase = 2;
  state.phaseOpening = '1:1:2';
  state.rosterDetachments = { 1: ['Ambush Predators'] };
  const use = { type: 'useHypersensoryAdaptations', unit: '1-0', target: '2-0' } as const;
  assert.throws(() => applyAction({ ...state, phaseOpening: undefined }, [], 1, use), /видимую цель/);
  const result = applyAction(state, [], 1, use).state;
  assert.equal(result.scores?.[1]?.cp, 1);
  assert.equal(increasedDetectionRange(result, 1, enemy), 6);
  assert.equal(increasedDetectionRange(result, 2, enemy), 0);
  assert.equal(increasedDetectionRange({ ...result, phase: 3 }, 1, enemy), 0);
});

test('Counterpredation strengthens the selected Lictor’s attack against a Hidden model', () => {
  const state = commandState();
  const [front, , , enemy] = state.models!;
  front.unit = 'Lictor';
  enemy.keywords = ['Infantry'];
  const area = [{ x: 20.6, y: 19 }, { x: 23, y: 19 }, { x: 23, y: 22 }, { x: 20.6, y: 22 }];
  state.layout = { id: 'terrain', name: 'Terrain', objectives: [], terrainAreas: [area],
    terrain: [{ name: 'Cover', category: 'light', height: 2, polygon: area, platforms: [] }] };
  state.phase = 4;
  state.rosterDetachments = { 1: ['Ambush Predators'] };
  state.scores![1]!.cp = 1;
  state.armies![2]![0].models[0].toughness = 7;
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const boosted = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Counterpredation', units: ['1-0'] }).state;
  const proposed = applyAction(boosted, [], 1, { type: 'proposeShot', mode: 'melee', attacker: front.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([4, 5, 1], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.wound.threshold, 5);
  assert.equal(result.lastShot?.dicePools?.[0]?.saves?.[0]?.ap, -1);
});

test('Delight in Agony protects an Elegant Brutes Terminator against higher-Strength attacks', () => {
  const state = commandState();
  state.models![0].keywords = ['Emperor’s Children', 'Terminator'];
  state.rosterDetachments = { 1: ['Elegant Brutes'] };
  const pending = incomingFight(state);
  const defended = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule: 'Delight in Agony', units: ['1-0'] }).state;
  const result = withRecordedMatchRandom([6, 3, 6], () => applyAction(defended, [], 1, { type: 'approve' })).state;
  assert.equal(defended.scores?.[1]?.cp, 0);
  assert.equal(result.lastShot?.dicePools?.[0]?.wound.threshold, 3);
});

test('Martial Perfection rerolls a failed hit of a Coterie unit selected for the stratagem before combat', () => {
  const { state } = coterieState();
  const [front, , , enemy] = state.models!;
  state.phase = 4;
  state.scores![1]!.cp = 1;
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const use: Command['action'] = { type: 'useRosterStratagem', rule: 'Martial Perfection', units: ['1-0'] };
  assert.throws(() => applyAction({ ...state, fightActivation: { phase: '1:1:4', unit: '1-0' } }, [], 1, use), /Недопустимые цели/);
  const prepared = applyAction(state, [], 1, use).state;
  const attack = applyAction(prepared, [], 1, { type: 'proposeShot', mode: 'melee', attacker: front.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([1, 6, 1, 1], () => applyAction(attack, [], 2, { type: 'approve' })).state;
  assert.equal(prepared.scores?.[1]?.cp, 0);
  assert.deepEqual(result.lastShot?.hitRerolls, [{ index: 0, value: 6, source: 'Martial Perfection' }]);
});

test('Agonised Cacophony marks one enemy within 12 inches of an Emperor’s Children Battleline unit', () => {
  const { state } = coterieState();
  const [front, , , enemy] = state.models!;
  front.keywords!.push('Battleline');
  enemy.position = { x: 29, y: 20 };
  state.phase = 2;
  state.phaseOpening = '1:1:2';
  state.rosterDetachments = { 1: ['Frenzied Host'] };
  const use = { type: 'useAgonisedCacophony', unit: '1-0', target: '2-0' } as const;
  assert.throws(() => applyAction(state, [], 1, { ...use, unit: '1-1' }), /видимую цель/);
  const marked = applyAction(state, [], 1, use).state;
  assert.equal(marked.scores?.[1]?.cp, 1);
  assert.equal(increasedDetectionRange(marked, 1, enemy), 6);
});

test('Absolute Sensory Overload keeps a Battleline unit Hidden after its selected shooting', () => {
  const { state } = coterieState();
  const [front] = state.models!;
  front.keywords!.push('Battleline');
  const area = [{ x: 18, y: 18 }, { x: 22, y: 18 }, { x: 22, y: 22 }, { x: 18, y: 22 }];
  state.layout = { id: 'terrain', name: 'Terrain', terrainAreas: [area], objectives: [],
    terrain: [{ name: 'Cover', category: 'light', height: 2, polygon: area, platforms: [] }] };
  state.phase = 2;
  state.rosterDetachments = { 1: ['Frenzied Host'] };
  state.shootingSelection = { unit: '1-0', phase: '1:1:2' };
  const result = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Absolute Sensory Overload', units: ['1-0'] }).state;
  const fired = { turn: cpTurn(state), used: [front.id + ':0'], targets: { '1-0': ['2-0'] } };
  assert.equal(isHidden({ ...result, shooting: fired }, front), true);
  assert.equal(isHidden({ ...state, shooting: fired }, front), false);
  assert.equal(result.scores?.[1]?.cp, 1);
});

test('Possessive Mania worsens AP from the attacking unit while friendly Battleline holds position at an objective', () => {
  const { state } = coterieState();
  const [front] = state.models!;
  front.keywords!.push('Battleline');
  state.rosterDetachments = { 1: ['Frenzied Host'] };
  state.layout = { id: 'goal', name: 'Goal', terrain: [], objectives: [{ name: 'Home', marker: { x: 20, y: 20 } }] };
  const pending = incomingFight(state);
  const use: Command['action'] = { type: 'useRosterStratagem', rule: 'Possessive Mania', units: ['1-0'] };
  assert.throws(() => applyAction({ ...pending, layout: undefined }, [], 1, use), /Недопустимые цели/);
  const defended = applyAction(pending, [], 1, use).state;
  const shot = withRecordedMatchRandom([6, 6, 6], () => applyAction(defended, [], 1, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.saves?.[0]?.ap, -1);
});

test('Combat records each roll alongside its threshold, AP, reroll and damage outcome', () => {
  const dice = [1, 5, 6, 2, 5, 3, 4, 6, 2];
  const result = resolveOrderedAttackPool({ weapons: 1, attacks: 2, hit: 3, strength: 4, ap: -1, damage: 'D3' },
    4, [{ remainingWounds: 5, save: 4, feelNoPain: 5 }], () => dice.shift()!,
    {}, {}, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    stage => stage === 'hit' ? { index: 0, report: () => {} } : undefined);
  assert.deepEqual(result.hitRolls, [1, 5]);
  assert.deepEqual(result.hitRerolls, [{ index: 0, value: 6, source: 'Command Re-roll' }]);
  assert.equal(result.effectiveHit, 3);
  assert.deepEqual(result.woundRolls, [2, 5]);
  assert.equal(result.effectiveWound, 4);
  assert.deepEqual(result.savesByModel, [{ model: 0, original: 3, final: 3, threshold: 5, ap: -1, saved: false, reroll: undefined }]);
  assert.deepEqual(result.damageDice, [{ sides: 3, rolls: [2], rerolls: [] }]);
  assert.deepEqual(result.feelNoPainRolls, [{ model: 0, rolled: 6, threshold: 5 }, { model: 0, rolled: 2, threshold: 5 }]);
  assert.deepEqual(result.damage, [{ model: 0, rolled: 2, lost: 1 }]);
});

test('Death Frenzy gives the slain model an immediate attack on a four', () => {
  const pending = incomingFight(commandState());
  const surge = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule: 'Death Frenzy', units: ['1-0'] }).state;
  const killed = withRecordedMatchRandom([6, 6, 1, 4], () => applyAction(surge, [], 1, { type: 'approve' })).state;
  assert.equal(killed.models![0].wounds, 0);
  assert.equal(killed.fightOnDeathRules?.[killed.models![0].id], 'Death Frenzy');
  assert.ok(killed.fightOnDeath?.includes(killed.models![0].id));
});

test('Death Ecstasy lets the surviving models and destroyed model fight together without a roll to activate', () => {
  const state = coterieState().state;
  state.rosterDetachments = { 1: ['Peerless Bladesmen'] };
  const pending = incomingFight(state, 2);
  const activated = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule: 'Death Ecstasy', units: ['1-0'] }).state;
  assert.equal(activated.scores?.[1]?.cp, 0);
  const result = withRecordedMatchRandom([6, 6, 1], () => applyAction(activated, [], 1, { type: 'approve' }));
  const destroyed = result.state.models![0];
  assert.equal(destroyed.wounds, 0);
  assert.equal(result.state.fightOnDeathRules?.[destroyed.id], 'Death Ecstasy');
  assert.deepEqual(result.state.fightOnDeath, [destroyed.id]);
  assert.match(result.label, /Death Ecstasy/);
  const [, survivor, , enemy] = result.state.models!;
  const answer = applyAction(result.state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: survivor.id,
    target: enemy.id, weapon: 0, additionalWeapons: [{ attacker: destroyed.id, target: enemy.id, weapon: 0 }] }).state;
  const resolved = withRecordedMatchRandom([1, 1], () => applyAction(answer, [], 2, { type: 'approve' }));
  assert.ok(resolved.state.fighting?.used.includes('1-0'));
  assert.equal(resolved.state.fightOnDeath, undefined);
  assert.equal(resolved.state.models?.find(model => model.id === destroyed.id)?.position, null);
  assert.ok(resolved.state.models?.find(model => model.id === survivor.id)?.position);
  assert.match(resolved.label, /Death Ecstasy/);
});

test('Armour of Abhorrence weakens the pending attacker’s AP', () => {
  const pending = incomingFight(coterieState().state);
  const sheltered = applyAction(pending, [], 1, { type: 'useRosterStratagem', rule: 'Armour of Abhorrence', units: ['1-0'] }).state;
  const resolve = (state: Snapshot) => withRecordedMatchRandom([6, 6, 6], () => applyAction(state, [], 1, { type: 'approve' })).state;
  assert.equal(resolve({ ...pending, scores: { 1: { primary: 0, secondary: 0, cp: 0 } } }).models![0].wounds, 0);
  assert.equal(resolve(sheltered).models![0].wounds, 2);
});

test('Protection of the Dark Prince opens after allocation and protects against the same attack', () => {
  const pending = incomingFight(coterieState().state);
  const paused = withEvaluationSeed(30238, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.equal(paused.attackRollWindow?.rule, 'Protection of the Dark Prince');
  assert.equal(paused.attackRollWindow?.stage, 'allocation');
  const after = withEvaluationSeed(30238, () => applyAction(paused, [], 1, { type: 'resolveAttackRoll', choice: 'change' })).state;
  assert.equal(after.scores?.[1]?.cp, 0);
  assert.equal(after.models![0].wounds, 2);
});

test('Pledge of Unholy Fortune substitutes a hit for a bodyguard while its bearer is alive', () => {
  const { state } = coterieState();
  state.phase = 4;
  state.armies![1]![0].enhancements = ['Pledge of Unholy Fortune'];
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const [front, leader, , target] = state.models!;
  const pending = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee',
    attacker: front.id, target: target.id, weapon: 0 }).state;
  const paused = withEvaluationSeed(2036, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(paused.attackRollWindow?.rule, 'Pledge of Unholy Fortune');
  assert.equal(paused.attackRollWindow?.source, leader.id);
  const after = withEvaluationSeed(2036, () => applyAction(paused, [], 1, { type: 'resolveAttackRoll', choice: 'change' })).state;
  assert.deepEqual(after.lastShot?.hitRolls, [1]);
  assert.equal(after.lastShot?.woundRolls.length, 2);
  assert.ok(after.attackAbilityUses?.[leader.id + ':Pledge of Unholy Fortune']);
});

test('Pact of Excess rejects a Legions of Excess roster for Coterie', () => {
  assert.throws(() => applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Coterie of the Conceited'],
    roster: [{ name: 'Daemons', models: [{ ...fighter, keywords: ['Legions of Excess'] }] }],
  }), /Pact of Excess/);
});

test('Protection of the Dark Prince can be used before allocating a mortal wound packet', () => {
  const { state } = coterieState();
  state.floatingDeathDamage = { target: '1-0', wounds: 1, rule: 'Explosives' };
  const result = applyAction(state, [], 1, {
    type: 'useRosterStratagem', rule: 'Protection of the Dark Prince', units: ['1-0'],
  }).state;
  assert.equal(result.scores?.[1]?.cp, state.scores![1]!.cp - 1);
  assert.equal(feelNoPainThreshold(result, result.models![0], true), 4);
  assert.equal(result.floatingDeathDamage?.wounds, 1);
});

test('Overrun increases the consolidation allowance after both players have fought', () => {
  const state = commandState();
  state.phase = 4;
  state.models![2].position = { x: 36, y: 20 };
  state.fighting = { phase: '1:1:4', eligible: ['1-0', '2-0'], used: ['1-0', '2-0'] };
  state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const result = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Overrun', units: ['1-0'] }).state;
  assert.equal(fightMoveDistance(result, result.models![0]), 6);
});

test('Unbound Arrogance increases the pledge in the immediate kill window', () => {
  const { state } = coterieState();
  state.phase = 2;
  state.rosterStratagemEffects = { 'Coterie kill:1-0': '1:1:2' };
  const action = { type: 'useRosterStratagem', rule: 'Unbound Arrogance', units: ['1-0'] } as const;
  const use: Command['action'] = { ...action, units: [...action.units] };
  assert.equal(applyAction(state, [], 1, use).state.coterie?.[1]?.pledge, 1);
  const after = applyAction(state, [], 1, { type: 'adjustCP', delta: 1 }).state;
  assert.throws(() => applyAction(after, [], 1, use), /цели/);
});
