import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adaptiveOptimisationActive, command, freeChargeRerollRule, initial, mayEnterReserveInFirstRound, replenishingSwarmsTargets,
  reserveIngressRound, retreatBelowTargets, snapshot,
  subterraneanArrivalEffect, subterraneanArrivalTargets, tunnelNetworkOptions, unitInSynapseRange } from '@techlab/protocol';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { boardModelProfile, closeDeepStrikeOptions, hasBuiltInStratagem, hasModelRule, registeredReserveExitStratagemNames, registeredReserveExitTargets, reserveExitCard } from '@techlab/protocol';

function fixture() {
  const piece = (id: string, owner: 1 | 2, keywords: string[], x: number) => ({
    id, owner, unit: keywords.at(-1)!, name: keywords.at(-1)!, position: { x, y: 12 },
    shape: 'round', diameter: 25, width: 25, length: 25, movement: 8, wounds: 4, maxWounds: 4, oc: 1, keywords,
  });
  return snapshot.parse({ ...initial, round: 2, phase: 4, active: 2, firstPlayer: 1,
    setup: { sideWinner: 1, ready: [1, 2] },
    rosterDetachments: { 1: ['Subterranean Assault'] },
    pending: { type: 'transition', endTurn: true, approvals: [2], reaction: null },
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } },
    models: [
      piece('1-0-0-0', 1, ['TYRANIDS', 'MAWLOC'], 12),
      piece('1-1-0-0', 1, ['TYRANIDS', 'TRYGON'], 16),
      piece('1-2-0-0', 1, ['TYRANIDS', 'Termagants'], 24),
      piece('2-0-0-0', 2, ['Enemy'], 40),
    ],
  });
}

test('Dark Apparitions preserves normal Deep Strike and offers a supported 6-inch approach on the next own turn only', () => {
  const state = fixture();
  state.rosterDetachments = { 1: ['Carnival of Excess'] };
  const [unit, friendly] = state.models!;
  unit.keywords = ['Daemonettes', 'Deep Strike'];
  friendly.keywords = ['Emperor\'s Children'];
  friendly.position = { x: 27, y: 12 };
  const reserved = applyAction(state, [], 1, { type: 'useRegisteredReserveExit', rule: 'Dark Apparitions', units: ['1-0'] }).state;
  assert.deepEqual(closeDeepStrikeOptions(reserved, 1, unit.id), []);
  const next = { ...reserved, round: 3, active: 1 as const, phase: 1, pending: null };
  assert.deepEqual(closeDeepStrikeOptions(next, 1, unit.id), ['Standard Deep Strike', 'Dark Apparitions']);
  assert.deepEqual(closeDeepStrikeOptions({ ...next, round: 4 }, 1, unit.id), ['Standard Deep Strike']);
  const near = { type: 'arriveUnit', id: unit.id, placements: [{ id: unit.id, position: { x: 33, y: 12 } }],
    closeDeepStrike: 'Dark Apparitions' } as const;
  const forced = { ...near, placements: [...near.placements] };
  assert.throws(() => applyAction(next, [], 1, { ...forced, closeDeepStrike: 'Standard Deep Strike' }), /8″/);
  assert.throws(() => applyAction(next, [], 1, { ...forced, placements: [{ id: unit.id, position: { x: 34, y: 12 } }] }), /6″/);
  const noAnchor = structuredClone(next);
  noAnchor.models!.find(model => model.id === friendly.id)!.position = { x: 2, y: 12 };
  assert.throws(() => applyAction(noAnchor, [], 1, forced), /дружественных/);
  const ordinary = applyAction(noAnchor, [], 1, { ...forced, closeDeepStrike: 'Standard Deep Strike',
    placements: [{ id: unit.id, position: { x: 30, y: 12 } }] }).state;
  assert.equal(ordinary.arrivals?.['1-0']?.deepStrike, true);
  const result = applyAction(next, [], 1, forced).state;
  assert.equal(result.arrivals?.['1-0']?.closeDeepStrike, 'Dark Apparitions');
  assert.equal(result.scores?.[1]?.cp, 0);
});

test('Tactical Withdrawal is scoped to distinct native effects for Phobos and Guard detachments', () => {
  assert.equal(hasBuiltInStratagem('Tactical Withdrawal', 'Phobos Shadow Force'), true);
  assert.equal(hasBuiltInStratagem('Tactical Withdrawal', 'Hammer of the Emperor'), true);
  assert.equal(hasBuiltInStratagem('Tactical Withdrawal', 'Gladius Task Force'), false);
});

test('Unto the Burning Skies makes an engagement exception for the Sanguinor only', () => {
  const state = fixture();
  state.rosterDetachments = { 1: ['Angelic Inheritors'] };
  const [unit, , , enemy] = state.models!;
  unit.keywords = ['THE SANGUINOR', 'ADEPTUS ASTARTES', 'JUMP PACK'];
  enemy.position = { x: 13, y: 12 };
  const rule = 'Unto the Burning Skies';
  assert.equal(registeredReserveExitTargets(state, 1, rule).length, 1);
  unit.keywords = ['ADEPTUS ASTARTES', 'JUMP PACK'];
  assert.equal(registeredReserveExitTargets(state, 1, rule).length, 0);
});

test('Site-To-Site Teleportation grants only Kill Teams Deep Strike through their next Movement phase', () => {
  const state = fixture();
  state.rosterDetachments = { 1: ['Black Spear Task Force'] };
  const [unit] = state.models!;
  const keywords = ['ADEPTUS ASTARTES', 'INFANTRY', 'KILL TEAM'];
  const profile = { name: 'Kill Team', count: 1, movement: 6, wounds: 4, toughness: 4, save: 3,
    leadership: 6, oc: 1, keywords, footprint: { shape: 'round' as const, diameter: 25 } };
  state.armies = { 1: [{ name: 'Kill Team', models: [profile] }] };
  unit.keywords = keywords;
  const action = { type: 'useRegisteredReserveExit' as const, rule: 'Site-To-Site Teleportation' as const, units: ['1-0'] };
  const used = applyAction(state, [], 1, action).state;
  const next = { ...used, round: 3, active: 1 as const, phase: 1, pending: null };
  const model = next.models![0];
  assert.equal(hasModelRule(boardModelProfile(next, model)!, 'Deep Strike'), true);
  assert.equal(hasModelRule(boardModelProfile({ ...next, phase: 2 }, model)!, 'Deep Strike'), false);
  assert.deepEqual(closeDeepStrikeOptions(next, 1, unit.id), ['Standard Deep Strike']);
  const arrived = applyAction(next, [], 1, { type: 'arriveUnit', id: unit.id, closeDeepStrike: 'Standard Deep Strike',
    placements: [{ id: unit.id, position: { x: 30, y: 12 } }] }).state;
  assert.equal(arrived.arrivals?.['1-0']?.deepStrike, true);
  state.armies![1]![0].models[0].keywords = keywords.slice(0, 2);
  unit.keywords = keywords.slice(0, 2);
  assert.equal(applyAction(state, [], 1, action).state.temporaryIngressDeepStrike, undefined);
});

test('Rapid Tactical Relocation requires the Inquisitor to reappear during the next Movement phase', () => {
  const state = fixture();
  const [unit] = state.models!;
  state.rosterDetachments = { 1: ['Ordo Xenos, Alien Hunters'] };
  const keywords = ['AGENTS OF THE IMPERIUM', 'INQUISITOR', 'INFANTRY', 'CHARACTER'];
  state.armies = { 1: [{ name: 'Inquisitor', models: [{ name: 'Inquisitor', count: 1, movement: 6, wounds: 4, toughness: 4,
    save: 3, leadership: 6, oc: 1, keywords, footprint: { shape: 'round', diameter: 25 } }] }] };
  unit.keywords = keywords;
  const used = applyAction(state, [], 1, { type: 'useRegisteredReserveExit', rule: 'Rapid Tactical Relocation', units: ['1-0'] }).state;
  const next = { ...used, round: 3, active: 1 as const, phase: 1, pending: null };
  assert.equal(next.requiredReserveIngress?.['1-0'], next.temporaryIngressDeepStrike?.['1-0']);
  assert.deepEqual(closeDeepStrikeOptions(next, 1, unit.id), ['Standard Deep Strike']);
  const placed = applyAction(next, [], 1, { type: 'arriveUnit', id: unit.id, closeDeepStrike: 'Standard Deep Strike',
    placements: [{ id: unit.id, position: { x: 30, y: 12 } }] }).state;
  assert.equal(placed.arrivals?.['1-0']?.deepStrike, true);
  assert.equal(placed.requiredReserveIngress?.['1-0'], undefined);
});

for (const rule of registeredReserveExitStratagemNames) test(rule + ' moves only eligible units to reserve at the printed cost', () => {
  const card = reserveExitCard(rule)!;
  const state = fixture();
  state.rosterDetachments = { 1: [card.detachment] };
  state.scores![1]!.cp = card.cost;
  const [unit, second, third, enemy] = state.models!;
  unit.keywords = [...card.keywords[0], ...(card.deepStrikeRequired ? ['Deep Strike'] : [])];
  unit.position = { x: 5, y: 12 };
  second.keywords = [];
  third.keywords = [];
  if (card.window === 'own-command-end') {
    state.phase = 0;
    state.active = 1;
    state.pending = { type: 'transition', approvals: [1], reaction: null };
  } else if (card.window) {
    state.phase = 1;
    state.pending = null;
    enemy.position = { x: 15, y: 12 };
    state.greyKnightReserveWindow = { kind: card.window, phase: [state.round, state.active, state.phase].join(':'),
      trigger: '2-0', withdrewFrom: ['1-0'] };
  }
  const action = { type: 'useRegisteredReserveExit' as const, rule, units: ['1-0'] };
  assert.equal(registeredReserveExitTargets(state, 1, rule).length, 1);
  assert.throws(() => applyAction({ ...state, pending: null, greyKnightReserveWindow: undefined }, [], 1, action), new RegExp(rule));
  assert.throws(() => applyAction({ ...state, active: state.active === 1 ? 2 : 1 }, [], 1, action), new RegExp(rule));
  assert.throws(() => applyAction({ ...state, scores: {} }, [], 1, action), new RegExp(rule));
  assert.throws(() => applyAction({ ...state, rosterDetachments: { 1: ['Other Detachment'] } }, [], 1, action), new RegExp(rule));
  if (card.enemyDistance) {
    const blocked = structuredClone(state);
    blocked.models!.find(model => model.id === enemy.id)!.position = { x: 6.5, y: 12 };
    assert.throws(() => applyAction(blocked, [], 1, action), new RegExp(rule));
  }
  if (card.edge) {
    const distant = structuredClone(state);
    distant.models![0].position = { x: 24, y: 22 };
    assert.throws(() => applyAction(distant, [], 1, action), new RegExp(rule));
  }
  if (card.deepStrikeRequired) {
    const noDeepStrike = structuredClone(state);
    noDeepStrike.models![0].keywords = [...card.keywords[0]];
    assert.throws(() => applyAction(noDeepStrike, [], 1, action), new RegExp(rule));
  }
  if (card.restore) {
    state.models!.push({ ...unit, id: '1-0-0-1', position: null, wounds: 0 });
    state.models!.push({ ...unit, id: '1-0-1-0', position: null, wounds: 0, keywords: ['CHARACTER'] });
  }
  const used = applyAction(state, [], 1, action);
  assert.equal(used.state.scores?.[1]?.cp, 0);
  assert.deepEqual(used.state.setup?.formations?.[1].reserves, [0]);
  assert.equal(used.state.models?.[0].position, null);
  if (state.pending) assert.deepEqual(used.state.pending?.approvals, []);
  assert.match(used.label, new RegExp(rule + '.*Strategic Reserves'));
  if (card.restore) {
    assert.equal(used.state.models!.find(model => model.id === '1-0-0-1')?.wounds, unit.maxWounds);
    assert.equal(used.state.models!.find(model => model.id === '1-0-1-0')?.wounds, 0);
  }
  assert.deepEqual(snapshot.parse(used.state), used.state);
});

test('Exit the Stage also works for Fateful Performance at the end of the opponent’s Fight phase', () => {
  const state = fixture();
  state.rosterDetachments = { 1: ['Fateful Performance'] };
  state.models![0].keywords = ['HARLEQUINS'];
  const used = applyAction(state, [], 1, { type: 'useRegisteredReserveExit', rule: 'Exit the Stage', units: ['1-0'] }).state;
  assert.equal(used.models?.[0].position, null);
  assert.equal(used.scores?.[1]?.cp, 1);
});

for (const rule of ['Programmed Withdrawal', 'Binding Shadow', 'Outflanking Strike', 'Glimmershift Portal'] as const)
  test(rule + ' enforces its two-unit composition', () => {
    const card = reserveExitCard(rule)!;
    const state = fixture();
    state.rosterDetachments = { 1: [card.detachment] };
    const [first, second, third] = state.models!;
    const positions = [first, second, third];
    for (const [index, model] of positions.entries()) model.position = { x: 5, y: 10 + 4 * index };
    if (rule === 'Binding Shadow') {
      first.keywords = [...card.keywords[0]];
      second.keywords = [...card.keywords[1]];
      third.keywords = [...card.keywords[0]];
    } else {
      const pair = card.pair!;
      first.keywords = second.keywords = [...card.keywords[0], ...(pair.exclude ? [] : [pair.keyword])];
      third.keywords = [...(card.keywords[1] ?? card.keywords[0]), ...(pair.exclude ? [pair.keyword] : [])];
    }
    const use = { type: 'useRegisteredReserveExit' as const, rule, units: ['1-0', '1-1'] };
    assert.throws(() => applyAction(state, [], 1, { ...use, units: ['1-0', '1-2'] }), new RegExp(rule));
    const ready = applyAction(state, [], 1, use);
    assert.deepEqual(ready.state.setup?.formations?.[1].reserves, [0, 1]);
    assert.equal(ready.state.scores?.[1]?.cp, 1);
  });

test('Retreat Below uses the opponent Fight end window and atomically puts two Burrowers into Strategic Reserves', () => {
  const state = fixture();
  const action = command.parse({ id: 'ecd9fc5e-bb20-4d73-bacc-c02339a58118', version: 1,
    action: { type: 'useRetreatBelow', units: ['1-0', '1-1'] } }).action;
  assert.deepEqual(retreatBelowTargets(state, 1).map(({ unit, burrower }) => [unit, burrower]),
    [['1-0', true], ['1-1', true], ['1-2', false]]);
  const result = applyAction(state, [], 1, action);
  assert.deepEqual(result.state.setup?.formations?.[1].reserves, [0, 1]);
  assert.deepEqual(result.state.setup?.formations?.[1].deepStrike, []);
  assert.deepEqual(result.state.models?.slice(0, 2).map(({ position, wounds }) => [position, wounds]), [[null, 4], [null, 4]]);
  assert.equal(result.state.scores?.[1]?.cp, 1);
  assert.match(result.label, /^Retreat Below.*Strategic Reserves/);
  assert.deepEqual(result.state.pending?.approvals, []);
  assert.throws(() => applyAction(result.state, [], 1, { type: 'useRetreatBelow', units: ['1-2'] }), MatchError);
  assert.equal(applyAction(result.state, [{ version: 2, actor: 1, label: result.label, after: result.state, voided: false }],
    1, { type: 'rollback', target: 2 }).voidFrom, 2);
  assert.deepEqual(snapshot.parse(result.state), result.state);
});

test('Retreat Below rejects engaged models, wrong timing, Battle-shock and invalid mixed pairs', () => {
  const state = fixture();
  const action = { type: 'useRetreatBelow', units: ['1-0'] } as const;
  const one = { ...action, units: [...action.units] };
  assert.throws(() => applyAction({ ...state, active: 1 }, [], 1, one), MatchError);
  assert.throws(() => applyAction({ ...state, pending: null }, [], 1, one), MatchError);
  assert.throws(() => applyAction({ ...state, scores: {} }, [], 1, one), MatchError);
  assert.throws(() => applyAction({ ...state, rosterDetachments: { 1: ['Invasion Fleet'] } }, [], 1, one), MatchError);
  assert.throws(() => applyAction(state, [], 1, { ...one, units: ['1-0', '1-2'] }), MatchError);
  assert.throws(() => applyAction(state, [], 1, { ...one, units: ['1-0', '1-0'] }), MatchError);
  const models = state.models!.map(model => model.owner === 2 ? { ...model, position: { x: 13, y: 12 } } : model);
  assert.throws(() => applyAction({ ...state, models }, [], 1, one), MatchError);
  const shocked = state.models!.map(model => model.id === '1-0-0-0' ? { ...model, battleShocked: true } : model);
  assert.throws(() => applyAction({ ...state, models: shocked }, [], 1, one), MatchError);
  assert.equal(applyAction(state, [], 1, { ...one, units: ['1-2'] }).state.models?.[2].position, null);
});

test('Invisible Hunter supports two Vanguard Invaders or one Infantry outside a 3-inch exclusion', () => {
  const state = fixture();
  state.rosterDetachments = { 1: ['Vanguard Onslaught'] };
  const [first, second, infantry, enemy] = state.models!;
  first.keywords = [...first.keywords!, 'Vanguard Invader'];
  second.keywords = [...second.keywords!, 'Vanguard Invader'];
  infantry.keywords = [...infantry.keywords!, 'Infantry'];
  enemy.position = { x: 27, y: 12 };
  const action = { type: 'useInvisibleHunter', units: ['1-0', '1-1'] } as const;
  assert.deepEqual(retreatBelowTargets(state, 1, 'Invisible Hunter').map(target => target.unit), ['1-0', '1-1']);
  assert.throws(() => applyAction(state, [], 1, { ...action, units: ['1-2'] }), MatchError);
  const result = applyAction(state, [], 1, { ...action, units: [...action.units] }).state;
  assert.equal(result.scores?.[1]?.cp, 1);
  assert.deepEqual(result.setup?.formations?.[1].reserves, [0, 1]);
  enemy.position = { x: 35, y: 12 };
  assert.throws(() => applyAction(state, [], 1, { ...action, units: ['1-0', '1-2'] }), MatchError);
  assert.equal(applyAction(state, [], 1, { ...action, units: ['1-2'] }).state.models?.[2].position, null);
});

test('Scanner Gheist only returns a single unengaged ambush Lictor to Strategic Reserves', () => {
  const state = fixture();
  state.rosterDetachments = { 1: ['Ambush Predators'] };
  const [lictor, leapers, , enemy] = state.models!;
  lictor.unit = 'Neurolictor';
  leapers.unit = 'Von Ryan’s Leapers';
  const use = { type: 'useScannerGheist' as const, units: [lictor.id.split('-').slice(0, 2).join('-')] };
  assert.deepEqual(retreatBelowTargets(state, 1, 'Scanner Gheist').map(target => target.unit), ['1-0']);
  const result = applyAction(state, [], 1, use).state;
  assert.equal(result.scores?.[1]?.cp, 1);
  assert.deepEqual(result.setup?.formations?.[1].reserves, [0]);
  enemy.position = { x: 13, y: 12 };
  assert.throws(() => applyAction(state, [], 1, use), MatchError);
});

test('Warp Plunge returns an unengaged Emperor’s Children Terminator to Strategic Reserves', () => {
  const state = fixture();
  state.rosterDetachments = { 1: ['Elegant Brutes'] };
  const [terminator, other, , enemy] = state.models!;
  terminator.keywords = ['Emperor’s Children', 'Terminator'];
  other.keywords = ['Emperor’s Children', 'Infantry'];
  const use = { type: 'useWarpPlunge', units: ['1-0'] } as const;
  assert.throws(() => applyAction(state, [], 1, { ...use, units: ['1-1'] }), MatchError);
  const result = applyAction(state, [], 1, { ...use, units: [...use.units] }).state;
  assert.equal(result.scores?.[1]?.cp, 1);
  assert.deepEqual(result.setup?.formations?.[1].reserves, [0]);
  enemy.position = { x: 13, y: 12 };
  assert.throws(() => applyAction(state, [], 1, { ...use, units: [...use.units] }), MatchError);
});

test('Hypersensory Scillia opens after an enemy move and charges 2 CP once for two sequential moves', () => {
  const state = snapshot.parse({ ...fixture(), active: 2, phase: 1, pending: null, rosterDetachments: { 1: ['Vanguard Onslaught'] } });
  const [first, second, infantry, enemy] = state.models!;
  first.keywords!.push('Vanguard Invader');
  second.keywords!.push('Vanguard Invader');
  infantry.keywords!.push('Infantry');
  first.position = { x: 25, y: 16 };
  second.position = { x: 27, y: 16 };
  const triggered = applyAction(state, [], 2, { type: 'moveUnit', id: enemy.id, position: { x: 32, y: 12 } }).state;
  assert.equal(triggered.proximityMove?.hypersensoryPaid, false);
  assert.throws(() => applyAction(triggered, [], 1, { type: 'acceptProximityMove', unit: '1-1' }), MatchError);
  assert.throws(() => applyAction(triggered, [], 1, { type: 'useHypersensoryScillia', units: ['1-1', '1-2'] }), MatchError);
  const reserved = applyAction(triggered, [], 1, { type: 'useHypersensoryScillia', units: ['1-1', '1-0'] }).state;
  assert.equal(reserved.scores?.[1]?.cp, 0);
  assert.deepEqual(reserved.proximityMove?.options.map(option => option.unit), ['1-0', '1-1']);
  const picked = applyAction(reserved, [], 1, { type: 'acceptProximityMove', unit: '1-0' }).state;
  assert.equal(picked.proximityMove?.options[0].limit, 6);
  const moved = applyAction(picked, [], 1, { type: 'finishProximityMove', unit: '1-0',
    moves: [{ id: first.id, position: { x: 22, y: 16 } }] }).state;
  const secondMove = applyAction(moved, [], 1, { type: 'acceptProximityMove', unit: '1-1' }).state;
  assert.equal(secondMove.proximityMove?.options[0].limit, 6);
  assert.equal(secondMove.scores?.[1]?.cp, 0);
});

test('Seeded Broods advances the apparent reserve round only for selected units and only in their Movement phase', () => {
  const state = snapshot.parse({ ...fixture(), round: 1, active: 1, phase: 1, pending: null,
    rosterDetachments: { 1: ['Vanguard Onslaught'] },
    setup: { sideWinner: 1, ready: [1, 2], formations: { 1: { reserves: [0, 1, 2], deepStrike: [], passengers: [] },
      2: { reserves: [], deepStrike: [], passengers: [] } } },
  });
  for (const [index, model] of state.models!.entries()) {
    if (model.owner !== 1) continue;
    model.position = null;
    if (index < 2) model.keywords!.push('Vanguard Invader');
  }
  const use = { type: 'useSeededBroods', units: ['1-0', '1-1'] } as const;
  assert.equal(mayEnterReserveInFirstRound(state, '1-0'), false);
  assert.throws(() => applyAction(state, [], 1, { ...use, units: ['1-0', '1-2'] }), MatchError);
  const result = applyAction(state, [], 1, { ...use, units: [...use.units] }).state;
  assert.equal(result.scores?.[1]?.cp, 1);
  assert.equal(mayEnterReserveInFirstRound(result, '1-0'), true);
  assert.equal(mayEnterReserveInFirstRound(result, '1-1'), true);
  assert.equal(mayEnterReserveInFirstRound(result, '1-2'), false);
  assert.equal(reserveIngressRound({ ...result, phase: 2 }, '1-0'), 1);
});

test('Adaptive Optimisation grants nearby Synapse during either Command phase and expires at the next friendly Command', () => {
  const state = fixture();
  const models = state.models!.map(model => model.id === '1-2-0-0' ? { ...model, position: { x: 17, y: 12 } } : model);
  const base = { ...state, models, phase: 0, pending: null, armyFactions: { 1: 'Tyranids' as const } };
  const action = { type: 'useAdaptiveOptimisation' as const, unit: '1-0' };
  for (const active of [1, 2] as const) {
    const starting = { ...base, active };
    assert.equal(unitInSynapseRange(starting, 1, '1-2'), false);
    const result = applyAction(starting, [], 1, action).state;
    assert.equal(result.scores?.[1]?.cp, 1);
    assert.equal(adaptiveOptimisationActive(result, '1-0'), true);
    assert.equal(unitInSynapseRange(result, 1, '1-2'), true);
    assert.throws(() => applyAction(result, [], 1, { ...action, unit: '1-1' }), MatchError);
    assert.equal(unitInSynapseRange({ ...result, active: 2, phase: 4 }, 1, '1-2'), true);
    assert.equal(unitInSynapseRange({ ...result, active: 1, phase: 0, round: 3 }, 1, '1-2'), false);
  }
  assert.throws(() => applyAction({ ...base, phase: 1 }, [], 1, action), MatchError);
  assert.throws(() => applyAction(base, [], 1, { ...action, unit: '1-2' }), MatchError);
});

test('Subterranean arrival stratagems check the reinforcement timing, grant the effects and expire', () => {
  const fixtureState = fixture();
  const models = fixtureState.models!.map(model => model.id === '1-0-0-0' ?
    { ...model, keywords: [...model.keywords ?? [], 'MONSTER'] } : model);
  const base = snapshot.parse({ ...fixtureState, active: 1, phase: 1, models, pending: { type: 'transition', approvals: [], reaction: null },
    arrivals: { '1-0': { round: 2, active: 1, method: 'reserve', mode: 'tactical' },
      '1-1': { round: 2, active: 1, method: 'transport' }, '1-2': { round: 1, active: 1, method: 'reserve', mode: 'tactical' } } });
  const enfilading = { type: 'useSubterraneanArrivalStratagem', rule: 'Enfilading Emergence', unit: '1-0' } as const;
  assert.deepEqual(subterraneanArrivalTargets(base, 1, enfilading.rule).map(target => target.unit), ['1-0']);
  assert.throws(() => applyAction({ ...base, pending: null }, [], 1, enfilading), MatchError);
  const end = applyAction(base, [], 1, enfilading).state;
  assert.equal(end.scores?.[1]?.cp, 1);
  assert.equal(subterraneanArrivalEffect({ ...end, phase: 4 }, enfilading.rule, '1-0'), true);
  assert.equal(subterraneanArrivalEffect({ ...end, active: 2, phase: 2 }, enfilading.rule, '1-0'), false);

  const assault = { ...enfilading, rule: 'Swarming Assault' as const };
  const chargePhase = { ...end, phase: 3, pending: null };
  assert.deepEqual(subterraneanArrivalTargets(chargePhase, 1, assault.rule).map(target => target.unit), ['1-0']);
  const charged = applyAction(chargePhase, [], 1, assault).state;
  assert.equal(charged.scores?.[1]?.cp, 0);
  assert.equal(freeChargeRerollRule(charged, 1, '1-1-0-0'), 'Swarming Assault');
  assert.equal(freeChargeRerollRule(charged, 1, '1-2-0-0'), undefined);
  assert.equal(freeChargeRerollRule({ ...charged, phase: 4 }, 1, '1-1-0-0'), undefined);
});

test('Replenishing Swarms validates coverage and commits one mode before rolling D3+1', () => {
  const fixtureState = fixture();
  const [leader, ...others] = fixtureState.models!;
  const base = snapshot.parse({ ...fixtureState, active: 1, phase: 1, pending: null,
    tunnelMarkers: { own: { owner: 1, position: { x: 12, y: 10 } } },
    models: [{ ...leader, wounds: 1 }, ...others,
      { ...leader, id: '1-0-1-0', position: null, wounds: 0, maxWounds: 1 },
      { ...leader, id: '1-0-1-1', position: null, wounds: 0, maxWounds: 2 }],
  });
  const action = { type: 'useReplenishingSwarms', unit: '1-0' } as const;
  assert.deepEqual(replenishingSwarmsTargets(base, 1)[0].restore, ['1-0-1-0']);
  assert.throws(() => applyAction({ ...base, tunnelMarkers: {} }, [], 1, action), MatchError);
  const healed = applyAction(base, [], 1, { ...action, heal: leader.id }).state;
  assert.ok(healed.models![0].wounds >= 3);
  assert.equal(healed.scores?.[1]?.cp, 1);
  assert.throws(() => applyAction(healed, [], 1, action), MatchError);
  const restoring = applyAction(base, [], 1, action).state;
  const entry = snapshot.parse(restoring).reanimation?.queue[0];
  assert.deepEqual(entry?.eligibleModels, ['1-0-1-0']);
  assert.ok(entry && entry.remaining >= 2 && entry.remaining <= 4);
  assert.equal(restoring.scores?.[1]?.cp, 1);
});

test('Tunnel Network atomically relocates an eligible unit between two different friendly markers', () => {
  const state = snapshot.parse({ ...fixture(), active: 1, phase: 1,
    pending: { type: 'transition', approvals: [2], reaction: null },
    tunnelMarkers: { near: { owner: 1, position: { x: 12, y: 12 } },
      far: { owner: 1, position: { x: 28, y: 12 } }, enemy: { owner: 2, position: { x: 25, y: 12 } } },
  });
  const action = { type: 'useTunnelNetwork', unit: '1-0', origin: 'near', destination: 'far',
    placements: [{ id: '1-0-0-0', position: { x: 28, y: 12 }, angle: 30 }],
  } as const;
  assert.deepEqual(tunnelNetworkOptions(state, 1).find(option => option.unit === '1-0')?.exits.map(exit => exit.destination), ['far']);
  const move = { ...action, placements: [...action.placements] };
  assert.throws(() => applyAction({ ...state, pending: null }, [], 1, move), MatchError);
  assert.throws(() => applyAction(state, [], 1, { ...move, destination: 'near' }), MatchError);
  assert.throws(() => applyAction(state, [], 1, { ...move, placements: [
    { ...move.placements[0], position: { x: 34, y: 12 } },
  ] }), MatchError);
  const result = applyAction(state, [], 1, move).state;
  assert.deepEqual(result.models?.[0].position, move.placements[0].position);
  assert.equal(result.models?.[0].angle, 30);
  assert.equal(result.scores?.[1]?.cp, 1);
  assert.deepEqual(result.pending?.type === 'transition' && result.pending.approvals, []);
  assert.throws(() => applyAction(result, [], 1, move), MatchError);
});
