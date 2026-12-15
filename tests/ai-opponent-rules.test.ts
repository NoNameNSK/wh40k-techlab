import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { advanceFor, boardModelProfile, canWarCry, feelNoPainThreshold, initial, invalidMovementPositions, missionPack, movementPhaseKey,
  objectiveControlForState, overlapsAt, resolveOrderedAttackPool, snapshot, sporeMineProfile, sporeMineTokens } from '@techlab/protocol';
import { candidates, playerView, priorityAttackChoices } from '../apps/server/ai-policy.ts';
import { assessOpponent } from '../apps/server/ai-opponent-understanding.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { generateCoordinatedPlans } from '../apps/server/ai-plan-simulation.ts';
import { practiceRoster } from '../apps/server/ai-presets.ts';
import { finishChivalricRound, finishChivalricTurn, recordChivalricKills } from '../apps/server/chivalry.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { matchRandomInt, withEvaluationSeed } from '../apps/server/match-random.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';

test('AI resolves Overflight before approving a pending shooting transition', () => {
  const state = snapshot.parse({ ...initial, firstPlayer: 1, active: 2, phase: 2,
    pending: { type: 'transition', reaction: null, approvals: [] },
    proximityMove: { owner: 2, trigger: '2-6', options: [{ rule: 'Overflight', unit: '2-6', limit: 7 }] },
  });
  const [decision] = candidates({ state, turnStart: state, actor: 2, layouts: [] });
  assert.deepEqual(decision?.action, { type: 'skipProximityMove', unit: '2-6' });
  const next = applyAction(state, [], 2, decision.action).state;
  assert.equal(next.proximityMove, undefined);
  assert.equal(next.pending?.type, 'transition');
});

test('a short-range anti-tank squad advances its firing position against a dangerous enemy', async () => {
  const fireTeam = { name: 'Fire team', points: 120, models: [{ name: 'Gunner', count: 3, movement: 7, wounds: 2, oc: 1,
    keywords: ['INFANTRY'], footprint: { shape: 'round' as const, diameter: 28 },
    weapons: [{ name: 'Fusion gun', range: 18, attacks: 2, hit: 3, strength: 12, ap: -4, damage: 4, count: 1, keywords: ['Assault'] }] }] };
  const heavy = { name: 'Heavy threat', points: 450, models: [{ name: 'Heavy threat', count: 1, movement: 8, wounds: 18, oc: 3,
    toughness: 10, save: 3, keywords: ['MONSTER'], footprint: { shape: 'round' as const, diameter: 90 } }] };
  const first = applyAction(initial, [], 1, { type: 'setRoster', roster: [fireTeam] }).state;
  const both = applyAction(first, [], 2, { type: 'setRoster', roster: [heavy] }).state;
  const state = snapshot.parse({ ...both, firstPlayer: 1, active: 1, round: 2, phase: 1,
    layout: { id: 'test-range', name: 'Test range', terrain: [], objectives: [] },
    models: both.models!.map((model, i) => ({ ...model, position: { x: model.owner === 1 ? 18 : 41, y: 20 + i * 1.25 } })) });
  const preview = (action: Parameters<typeof applyAction>[3], from = state, actor: 1 | 2 = 1) => {
    try { return applyAction(from, [], actor, action).state; } catch (error) {
      if (!(error instanceof MatchError)) throw error;
    }
  };
  const opponent = assessOpponent(state, 1, await understandRoster(state, 2));
  const choices = priorityAttackChoices(state, 1, [{ action: { type: 'request' } }], preview, opponent);
  assert.equal(choices[0].action.type, 'reformUnit');
  assert.match(choices[0].reason ?? '', /Heavy threat/);
  const moved = preview(choices[0].action);
  assert.ok(moved);
  const shooting = { ...moved, phase: 2 };
  const shot = candidates({ state: shooting, turnStart: state, actor: 1, layouts: [] })
    .find(({ action }) => action.type === 'proposeShot' && action.target.startsWith('2-0'));
  assert.ok(shot && preview(shot.action, shooting));
});

test('aggression ranks a legal firing position by the prospective trade', () => {
  // Isolate the aggression multiplier from the additional unified heuristics.
  // The server default has its own integrated dispatch test.
  const aggressionReference = JSON.parse(readFileSync(new URL('../data/ai-pre-unified.json', import.meta.url), 'utf8'));

  const model = { name: 'Tank', count: 1, movement: 10, wounds: 10, oc: 1, keywords: ['VEHICLE'],
    footprint: { shape: 'round' as const, diameter: 40 }, toughness: 8, save: 3,
    weapons: [{ name: 'Gun', range: 12, attacks: 5, hit: 3, strength: 11, ap: -3, damage: 3, count: 1, keywords: [] }] };
  const roster = [{ name: 'Tank', points: 180, models: [model] }];
  const first = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const both = applyAction(first, [], 2, { type: 'setRoster', roster }).state;
  const state = snapshot.parse({ ...both, round: 1, phase: 1, active: 1, firstPlayer: 1,
    layout: { id: 'test', name: 'Test', terrain: [], objectives: [{ name: 'Mid', marker: { x: 30, y: 22 } }] },
    models: both.models!.map(piece => ({ ...piece, position: { x: piece.owner === 1 ? 15 : 32, y: 22 } })) });
  const choose = (attackPressure: number, attackUnits?: readonly string[]) => candidates({
    state, actor: 1, turnStart: state, layouts: [state.layout!], attackUnits,
    profile: 'territory', tacticalPolicy: { ...aggressionReference, attackPressure },
  }).find(choice => choice.movement)!;
  const baseline = choose(0), attacking = choose(1.2);
  assert.equal(attacking.action.type, 'moveUnit');
  assert.ok(attacking.movement!.score > baseline.movement!.score);
  assert.deepEqual(choose(1.2, ['1-9']), baseline);
  assert.match(attacking.reason!, /выигрыш атаки после ответного огня/);
  assert.doesNotThrow(() => applyAction(state, [], 1, attacking.action, [state.layout!]));
  const patient = snapshot.parse({ ...state,
    armies: { 1: roster, 2: [{ ...roster[0], models: [{ ...model, weapons: [] }] }] },
    models: state.models!.map(piece => piece.owner === 2 ? { ...piece, position: { x: 43, y: 22 } } : piece),
  });
  const opening = candidates({ state: patient, actor: 1, turnStart: patient, layouts: [patient.layout!],
    profile: 'territory', tacticalPolicy: { ...aggressionReference, attackPressure: .9, prepareAttacks: true } })
    .find(choice => choice.movement && choice.reason?.includes('подготовка атаки на следующий ход'));
  assert.ok(opening);
  assert.doesNotThrow(() => applyAction(patient, [], 1, opening.action, [patient.layout!]));
  const aggressive = { ...aggressionReference, attackPressure: .9, prepareAttacks: true };
  const knownBaseline = generateCoordinatedPlans(patient, [], undefined, undefined, undefined, aggressionReference)[0];
  const staged = generateCoordinatedPlans(patient, [], aggressive, undefined, undefined, aggressionReference);
  assert.equal(knownBaseline.name, 'baseline');
  assert.deepEqual(staged[0], knownBaseline);
});

test('AI keeps unscored Tactical cards at the round cap and counts targets in reserve', () => {
  const pack = missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json', import.meta.url), 'utf8')));
  const roster = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Enemy vehicle', models: [{
    name: 'Enemy vehicle', count: 1, movement: 8, wounds: 12, oc: 2, keywords: ['VEHICLE'],
    footprint: { shape: 'round', diameter: 60 },
  }] }] }).state;
  const state = snapshot.parse({ ...roster, firstPlayer: 1, active: 2, round: 2, phase: 4,
    missions: { pack, queued: [], players: {
      1: { primary: 'Immovable Object', mode: 'tactical', active: [], spent: [], earned: {}, replaced: false },
      2: { primary: 'Immovable Object', mode: 'tactical', active: ['centre-ground', 'bring-it-down'], spent: [], earned: {}, replaced: false },
    } },
    scoringByRound: { 2: { 2: { secondary: 15 } } },
  });
  const decisions = () => candidates({ state, actor: 2, turnStart: state, layouts: [] }).map(({ action }) => action);
  assert.deepEqual(decisions(), [{ type: 'request' }]);
  state.models![0].wounds = 0;
  const command = { type: 'discardSecondaries' as const, cards: ['bring-it-down'] };
  assert.deepEqual(decisions(), [{ type: 'request' }]);
  assert.throws(() => applyAction(state, [], 2, command), MatchError);
  state.pending = { type: 'transition', approvals: [], reaction: null, endTurn: true };
  assert.throws(() => applyAction(state, [], 2, command), MatchError);
  state.pending.missionsSettled = true;
  assert.deepEqual(decisions(), [command]);
  assert.throws(() => applyAction({ ...state, pending: { ...state.pending!, approvals: [2] } }, [], 2, command), MatchError);
  const result = applyAction(state, [], 2, command).state;
  assert.equal(result.scores?.[2].cp, 1);
  assert.deepEqual(result.missions?.players?.[2].active, ['centre-ground']);
  assert.throws(() => applyAction(result, [], 2, { type: 'discardSecondaries', cards: ['centre-ground'] }), MatchError);
});

test('AI resolves model revival before approving the phase transition', () => {
  const roster = [{ name: 'Fuegan', models: [{ name: 'Fuegan', count: 1, movement: 7, wounds: 6, oc: 1,
    keywords: ['INFANTRY'], footprint: { shape: 'round' as const, diameter: 40 }, rules: ['Unquenchable Resolve'] }] }];
  const ready = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const id = ready.models![0].id;
  const origin = { x: 20, y: 20 };
  const state = snapshot.parse({ ...ready, round: 2, phase: 4, active: 1, firstPlayer: 1,
    models: ready.models!.map(model => ({ ...model, wounds: 0, position: null })),
    pending: { type: 'transition', approvals: [], reaction: null },
    willOfIron: [{ id, phase: '2:1:4', origin, rule: 'Unquenchable Resolve', roll: 2, nearest: origin }],
  });
  const choices = (actor: 1 | 2) => candidates({ state, actor, turnStart: state, layouts: [], autoFinish: true });
  assert.deepEqual(choices(2), []);
  assert.deepEqual(choices(1)[0]?.action, { type: 'placeWillOfIron', id, position: origin });
  const result = applyAction(state, [], 1, choices(1)[0].action).state;
  assert.equal(result.models![0].wounds, 6);
  assert.equal(result.willOfIron, undefined);
});

test('a Scuttling Walker already in engagement can stay stationary during movement', () => {
  const profile = { name: 'Model', count: 1, movement: 6, wounds: 2, oc: 1, keywords: ['VEHICLE'],
    footprint: { shape: 'round' as const, diameter: 32 } };
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Walker', models: [profile] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [profile] }] }).state;
  const state = snapshot.parse({ ...both, active: 1, firstPlayer: 1, round: 2, phase: 1,
    scuttlingWalkers: ['1-0-0-0'],
    models: both.models!.map((model, index) => ({ ...model, position: { x: 20 + 2 * index, y: 20 } })) });
  assert.deepEqual(invalidMovementPositions(state), []);
  const moved = { ...state, models: state.models!.map(model => model.owner === 1
    ? { ...model, movementUsed: { phase: movementPhaseKey(state), distance: 1 } } : model) };
  assert.equal(invalidMovementPositions(moved)[0]?.model.id, '1-0-0-0');
});

test('evaluation randomness is reproducible and player view removes concealed selections', () => {
  const roll = (seed: number) => withEvaluationSeed(seed, () => Array.from({ length: 20 }, () => matchRandomInt(1, 7)));
  assert.deepEqual(roll(401), roll(401));
  assert.notDeepEqual(roll(401), roll(402));
  const state = {
    ...initial,
    setup: { sideWinner: 1 as const, ready: [], privateFormations: { 1: { reserves: [0], passengers: [] } } },
  };
  assert.equal(playerView(state).setup?.privateFormations, undefined);
  assert.deepEqual(state.setup.privateFormations[1].reserves, [0]);
});

test('AI resolves the Ork War Cry window on either player’s Command phase', () => {
  const profile = { name: 'Ork Boy', count: 1, movement: 6, wounds: 2, oc: 1, keywords: ['ORKS', 'INFANTRY'],
    footprint: { shape: 'round' as const, diameter: 32 } };
  const orks = applyAction(initial, [], 1, { type: 'setRoster', roster: ['First mob', 'Second mob'].map(name =>
    ({ name, models: [{ ...profile, rules: ['Waaagh!'] }] })) }).state;
  const both = applyAction(orks, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy',
    models: [{ ...profile, keywords: ['INFANTRY'] }] }] }).state;
  for (const active of [1, 2] as const) {
    const phase = { ...both, firstPlayer: 1 as const, round: 2, phase: 0, active };
    const state = snapshot.parse({ ...phase, phaseOpening: movementPhaseKey(phase), models: both.models!.map((model, index) =>
      ({ ...model, position: { x: [20, 22, 25][index], y: 25 } })) });
    assert.equal(canWarCry(state, 1), true);
    assert.deepEqual(candidates({ state, turnStart: state, actor: 2, layouts: [] }), []);
    const action = candidates({ state, turnStart: state, actor: 1, layouts: [] })[0]?.action;
    assert.deepEqual(action, { type: 'warCry', use: true });
    assert.equal(canWarCry(applyAction(state, [], 1, action!).state, 1), false);
  }
});

test('AI resolves movement effects before moving another unit', () => {
  const profile = { name: 'Infantry', count: 1, movement: 6, wounds: 3, oc: 1, keywords: ['INFANTRY'],
    footprint: { shape: 'round' as const, diameter: 32 } };
  const first = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Tankbustas', models: [profile] }] }).state;
  const both = applyAction(first, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [profile] }] }).state;
  const state = snapshot.parse({ ...both, firstPlayer: 1, active: 1, phase: 1,
    models: both.models!.map((model, index) => ({ ...model, position: { x: 20 + 3 * index, y: 25 } })),
    moveImpacts: [{ owner: 1, source: '1-0-0-0', rule: 'Bomb Squigs', targets: ['2-0'] }] });
  const decide = () => candidates({ state, actor: 1, turnStart: state, layouts: [] });
  assert.deepEqual(candidates({ state, actor: 2, turnStart: state, layouts: [] }), []);
  const [choice, skip] = decide();
  assert.deepEqual(choice.action, { type: 'resolveMoveImpact', target: '2-0', visible: true });
  assert.deepEqual(skip.action, { type: 'resolveMoveImpact' });
  assert.equal(applyAction(state, [], 1, choice.action).state.moveImpacts, undefined);
  assert.equal(applyAction(state, [], 1, skip.action).state.moveImpacts, undefined);
});

test('AI chooses a Guide target before the end-of-movement approval', () => {
  const profile = { name: 'Farseer', count: 1, movement: 7, wounds: 3, oc: 1, keywords: ['AELDARI', 'PSYKER'],
    footprint: { shape: 'round' as const, diameter: 32 } };
  const weapon = { name: 'Pistol', range: 8, count: 1, attacks: 3, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] };
  const first = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Farseer',
    models: [{ ...profile, rules: ['Guide'], weapons: [weapon] }] }] }).state;
  const both = applyAction(first, [], 2, { type: 'setRoster', roster: ['Distant target', 'Close target'].map(name =>
    ({ name, models: [{ ...profile, toughness: 4, save: 4, keywords: ['INFANTRY'] }] })) }).state;
  const state = snapshot.parse({ ...both, firstPlayer: 1, active: 1, phase: 1, pending: {
    type: 'transition', approvals: [], reaction: null },
    models: both.models!.map((model, index) => ({ ...model, position: { x: 20 + [0, 14, 3][index], y: 25 } })) });
  const pick = (input: typeof state) => candidates({ state: input, actor: 1, turnStart: state, layouts: [] })[0]?.action;
  const mark = pick(state);
  assert.deepEqual(mark, { type: 'markForTimedEffect', id: '1-0-0-0', rule: 'Guide', target: '2-1', visible: true,
    sacrifice: undefined });
  const after = applyAction(state, [], 1, mark!).state;
  assert.equal(pick(after)?.type, 'approve');
});

test('AI movement keeps the final bases of a rotated bike formation disjoint', () => {
  const rider = { name: 'Outrider', count: 4, movement: 12, wounds: 4, oc: 2, keywords: ['MOUNTED'],
    footprint: { shape: 'oval' as const, width: 52.5, length: 90 } };
  const army = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Outrider Squad', models: [rider] }] }).state;
  const points = [{ x: 48.0468, y: 21 }, { x: 49.9667, y: 22.1085 }, { x: 46.2001, y: 24.1985 }, { x: 48.1201, y: 25.307 }];
  const layout = { id: 'bike-reform', name: 'Bike formation', terrain: [],
    objectives: [{ name: 'Цель расширения', marker: { x: 34.7, y: 6.6 } }] };
  const state = snapshot.parse({ ...army, firstPlayer: 1, active: 1, phase: 1, round: 2, layout,
    models: army.models!.map((model, index) => ({ ...model, position: points[index], angle: 30 })) });
  const options = candidates({ state, turnStart: state, actor: 1, layouts: [layout], profile: 'territory' });
  assert.ok(options.some(option => option.movement));
  for (const { action } of options.filter(option => option.movement)) {
    const { state: moved } = applyAction(state, [], 1, action, [layout]);
    assert.ok(moved.models!.every(model => model.position && !overlapsAt(model, model.position, model.angle ?? 0, moved.models!)));
  }
});

test('AI calls Daemonic Patrons for a promising kill and avoids exposing a model for an unlikely one', () => {
  const attack = { name: 'Blades', range: null, count: 1, attacks: 14, hit: 2, strength: 4, ap: 0, damage: 1, keywords: ['Devastating Wounds'] };
  const model = { name: 'Flawless Blade', count: 1, movement: 7, wounds: 3, oc: 1, keywords: ['INFANTRY'], toughness: 4, save: 3,
    footprint: { shape: 'round' as const, diameter: 25.4 } };
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Flawless Blades',
    models: [{ ...model, rules: ['Daemonic Patrons'], weapons: [attack] }] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Armoured foe',
    models: [{ ...model, name: 'Armoured foe', wounds: 20, toughness: 12, save: 2 }] }] }).state;
  const [source, target] = both.models!;
  source.position = { x: 20, y: 25 };
  target.position = { x: 21.5, y: 25 };
  const phase = '1:1:4';
  const state = snapshot.parse({ ...both, firstPlayer: 1, phase: 4,
    fightMovement: { phase, pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } },
    fighting: { phase, used: ['2-0'] } });
  const pick = (input: typeof state) => candidates({ state: input, turnStart: input, actor: 1, layouts: [] })
    .map(entry => entry.action).find(action => action.type === 'proposeShot');
  const cautious = pick(state);
  assert.ok(cautious);
  assert.equal(cautious.daemonicPatrons, undefined);
  const wounded = { ...state, models: state.models!.map(model => model.id === target.id ? { ...model, wounds: 5 } : model) };
  const boosted = pick(wounded);
  assert.equal(boosted?.daemonicPatrons, true);
  assert.doesNotThrow(() => applyAction(wounded, [], 1, boosted!));
  const alreadyKilled = { ...state, daemonicPatrons: { '1-0': { phase, killed: true, invoked: false } } };
  assert.equal(pick(alreadyKilled)?.daemonicPatrons, true);
});

test('AI resolves or declines defensive decisions before an opponent records external dice', () => {
  const attacker = { ...sporeMineTokens(initial, 1, [{ x: 20, y: 25 }])[0], id: '1-0-0-0' };
  const target = { ...sporeMineTokens(initial, 2, [{ x: 22, y: 25 }])[0], id: '2-0-0-0' };
  for (const [rule, expected] of [['Shrouding (psychic level 1)', 'resolveUnitPsychic'], ['Storm Caller (psychic level 1)', 'declineManualDefence']] as const) {
    const state = snapshot.parse({ ...initial, firstPlayer: 1, phase: 2, models: [attacker, target],
      spawnedProfiles: { [target.id]: { ...sporeMineProfile, rules: [rule] } },
      manualAttack: { owner: 1, phase: '1:1:2', unit: '1-0', targets: ['2-0'] } });
    const choice = candidates({ state, turnStart: state, actor: 2, layouts: [] })[0]?.action;
    assert.equal(choice?.type, expected);
    assert.doesNotThrow(() => applyAction(state, [], 2, choice!));
  }
});

test('Singular Purpose increases control and resistance while in range of the selected objective', async () => {
  const roster = await practiceRoster('tyranids');
  const imported = applyAction(initial, [], 1, roster).state;
  const norn = imported.models!.find(model => model.name === 'Norn Emissary')!;
  const layout = { id: 'singular-purpose', name: 'Singular Purpose', terrain: [],
    objectives: [{ name: 'Central objective', marker: { x: 15, y: 15 } }] };
  // The preset includes Crusher Stampede; separate the datasheet value
  // from Enraged Behemoths' full-strength detachment bonus.
  const state = snapshot.parse({ ...imported, firstPlayer: 1, active: 1, layout,
    rosterDetachments: { 1: [] },
    models: imported.models!.map(model => model.id === norn.id ? { ...model, position: { x: 15, y: 15 } } : model) });
  const select = { type: 'selectSingularPurpose' as const, id: norn.id, purpose: { objective: 0 } };
  assert.throws(() => applyAction(state, [], 2, select), MatchError);
  const result = applyAction(state, [], 1, select);
  const alive = result.state.models!.find(model => model.id === norn.id)!;
  assert.equal(objectiveControlForState(result.state)[0].oc[1], 15);
  const stampede = { ...result.state, rosterDetachments: { 1: ['Crusher Stampede'] } };
  assert.equal(objectiveControlForState(stampede)[0].oc[1], 17);
  const damaged = { ...stampede, models: stampede.models?.map(model =>
    model.id === norn.id ? { ...model, wounds: model.wounds - 1 } : model) };
  assert.equal(objectiveControlForState(damaged)[0].oc[1], 15);
  const shocked = { ...stampede, models: stampede.models?.map(model =>
    model.id === norn.id ? { ...model, battleShocked: true } : model) };
  assert.equal(objectiveControlForState(shocked)[0].oc[1], 0);
  assert.equal(feelNoPainThreshold(result.state, alive), 5);
  assert.throws(() => applyAction(result.state, [], 1, select), MatchError);
  assert.equal(feelNoPainThreshold(result.state, { ...alive, position: { x: 30, y: 30 } }), undefined);
});

const oathLayout = {
  id: 'oath', name: 'Oath', terrain: [],
  objectives: [{ name: 'Outpost', marker: { x: 10, y: 10 } }],
};

test('Code Chivalric applies the oath to Knights, then rewards a deed once', async () => {
  const knights = await practiceRoster('knights');
  const base = applyAction(initial, [], 2, knights).state;
  const knight = base.models!.find(model => model.name === 'Canis Rex')!;
  const inquisitor = base.models!.find(model => model.name === 'Inquisitor')!;
  const oath = applyAction({ ...base, layout: oathLayout }, [], 2,
    { type: 'selectChivalricOath', deed: 'realm', quality: 'legacy' }).state;
  const canis = oath.models!.find(model => model.id === knight.id)!;
  assert.equal(canis.oc, knight.oc + 2);
  assert.equal(boardModelProfile(oath, canis)?.leadership, boardModelProfile(base, knight)!.leadership! - 1);
  assert.equal(oath.models!.find(model => model.id === inquisitor.id)?.oc, inquisitor.oc);
  canis.position = { x: 10, y: 10 };
  oath.firstPlayer = 1;
  oath.active = 1;
  assert.match(finishChivalricTurn(oath).join(' '), /Honoured · \+1 CP/);
  assert.deepEqual(finishChivalricTurn(oath), []);
  assert.equal(oath.scores?.[2]?.cp, 1);
});

test('Challenge adds the movement characteristic and resolves Advance with its bonus', async () => {
  const knights = await practiceRoster('knights');
  const base = applyAction(initial, [], 2, knights).state;
  const knight = base.models!.find(model => model.name === 'Canis Rex')!;
  const oath = applyAction({ ...base, layout: oathLayout }, [], 2,
    { type: 'selectChivalricOath', deed: 'realm', quality: 'challenge' }).state;
  const model = oath.models!.find(model => model.id === knight.id)!;
  assert.equal(model.movement, knight.movement + 2);
  model.position = { x: 10, y: 10 };
  const turn = { ...oath, firstPlayer: 2 as const, active: 2 as const, phase: 1 };
  const result = withEvaluationSeed(542, () => applyAction(turn, [], 2, { type: 'rollAdvance', id: model.id }));
  const advance = result.state.advances?.['2-0'];
  assert.equal(advance?.bonus, 1);
  assert.equal(advanceFor(result.state, model.id), advance!.roll + 1);
});

test('Tally counts destruction of distinct enemy units even after return', async () => {
  const knights = await practiceRoster('knights');
  const tyranids = await practiceRoster('tyranids');
  const base = applyAction(applyAction(initial, [], 1, tyranids).state, [], 2, knights).state;
  const oath = applyAction({ ...base, layout: oathLayout }, [], 2,
    { type: 'selectChivalricOath', deed: 'tally', quality: 'valour' }).state;
  const before = { ...oath, firstPlayer: 1 as const, active: 2 as const };
  const after = structuredClone(before);
  const targets = after.models!.filter(model => model.owner === 1).slice(0, 2);
  for (const target of targets) target.wounds = 0;
  recordChivalricKills(before, after);
  targets[0].wounds = 1;
  assert.deepEqual(finishChivalricTurn(after), []);
  assert.match(finishChivalricRound(after).join(' '), /Honoured · \+1 CP/);
  assert.equal(after.scores?.[2]?.cp, 1);
});

test('Valour rerolls exactly one missed Hit and one missed Wound', () => {
  const dice = [1, 1, 4, 6, 1, 1, 6, 1];
  const result = resolveOrderedAttackPool({ weapons: 1, attacks: 3, hit: 3, strength: 5, ap: 0, damage: 1 },
    5, [{ save: 3, remainingWounds: 3 }], () => dice.shift()!, {}, {
      singleHitReroll: true, singleWoundReroll: true, rerollSources: { single: 'Valour' },
    });
  assert.deepEqual(result.hitRerolls, [{ index: 0, value: 6, source: 'Valour' }]);
  assert.deepEqual(result.woundRerolls, [{ index: 0, value: 6, source: 'Valour' }]);
  assert.deepEqual(result.remainingWounds, [2]);
});
