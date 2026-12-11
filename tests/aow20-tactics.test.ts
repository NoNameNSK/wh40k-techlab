import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, missionPack, movementPhaseKey, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { candidates, tacticalCardsWithoutFutureTarget, tacticalDoctrineCommit, uniqueAssetActionTargets } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { awardMissionsAtTransition } from '../apps/server/mission-scoring.ts';

const body: ModelProfile = { name: 'Model', count: 1, movement: 7, oc: 1, wounds: 4, toughness: 4, save: 4,
  keywords: ['INFANTRY'], footprint: { shape: 'round', diameter: 25.4 },
  weapons: [{ name: 'Blade', count: 1, attacks: 4, hit: 3, strength: 4, ap: 0, damage: 1, range: null, keywords: [] }] };
const board = layout.parse({ id: 'AOW', name: 'AOW', terrain: [], objectives: [
  { name: 'Centre marker', marker: { x: 30, y: 22 } },
] });
const pack = missionPack.parse({ name: 'AOW', dispositions: ['A', 'B'],
  primary: { A: { A: 'None', B: 'None' }, B: { A: 'None', B: 'None' } },
  scoring: { primaryMax: 45, secondaryMax: 45, secondaryPerRound: 15 },
  secondary: [{ id: 'centre-ground', name: 'Centre Ground' }, { id: 'cleanse', name: 'Cleanse' }] });
const cards = (active: string[]) => ({ active, mode: 'tactical' as const, spent: [], earned: {}, replaced: false, primary: 'None' });

test('AoW 01: do not consolidate away from a scoring position just to touch another unit', () => {
  const a = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Melee', points: 70, models: [body] }] }).state;
  const b = applyAction(a, [], 2, { type: 'setRoster', roster: [{ name: 'Next enemy', points: 70, models: [body] }] }).state;
  const init: Snapshot = { ...b, layout: board, round: 3, active: 1, firstPlayer: 1, phase: 4,
    models: b.models!.map((model, index) => ({ ...model, position: { x: index === 0 ? 33 : 36.6, y: 22 } })),
    missions: { pack, queued: [], players: { 1: cards(['centre-ground']), 2: cards([]) } } };
  const phase = movementPhaseKey(init);
  const state: Snapshot = { ...init, phaseOpening: phase, fighting: { phase, used: ['1-0'], eligible: ['1-0'] },
    fightMovement: { phase, pileIn: { moved: [], passes: [1, 2] }, consolidate: { moved: [], passes: [] } } };
  const first = (s: Snapshot, aowConsolidation: boolean) => candidates({ state: s, turnStart: s, actor: 1, layouts: [board],
    tacticalPolicy: { ...activeTacticalPolicy, aowConsolidation } })[0]?.action;
  const before = first(state, false);
  const after = first(state, true);
  assert.equal(before?.type, 'reformUnit');
  assert.equal(after?.type, 'passFightMovement');
  const awarded = (s: Snapshot) => awardMissionsAtTransition(structuredClone(s), 'turn', [], state)
    .filter(item => item.player === 1 && item.category === 'secondary').reduce((sum, item) => sum + item.delta, 0);
  assert.equal(awarded(applyAction(state, [], 1, before!, [board], pack).state), 0);
  assert.equal(awarded(applyAction(state, [], 1, after!, [board], pack).state), 5);
  const capped = { ...state, scores: { 1: { cp: 0, primary: 0, secondary: 45 } } };
  assert.deepEqual(first(capped, true), first(capped, false));
});

test('AoW 03: preserve the limited wide-area option unless it helps multiple units or this is the last turn', () => {
  assert.equal(tacticalDoctrineCommit(0, 5), false);
  assert.equal(tacticalDoctrineCommit(1, 3), false);
  assert.equal(tacticalDoctrineCommit(2, 3), true);
  assert.equal(tacticalDoctrineCommit(1, 5), true);
});

test('AoW 04: a card has no future Plunder target only when the layout has no legal area for that side', () => {
  const zone = (x: number, r: number) => [{ x, y: 0 }, { x: r, y: 0 }, { x: r, y: 44 }, { x, y: 44 }];
  const placed = layout.parse({ ...board, zones: { attacker: zone(0, 12), defender: zone(48, 60) }, terrainAreas: [] });
  const state: Snapshot = { ...initial, firstPlayer: 1, active: 1, round: 2, layout: placed,
    setup: { ...initial.setup!, defender: 2 }, missions: { pack, queued: [], players: { 1: cards(['plunder']), 2: cards([]) } } };
  assert.deepEqual(tacticalCardsWithoutFutureTarget(state, 1, false), []);
  assert.deepEqual(tacticalCardsWithoutFutureTarget(state, 1, true), ['plunder']);
  const areas = [[{ x: 50, y: 3 }, { x: 54, y: 3 }, { x: 54, y: 7 }, { x: 50, y: 7 }]];
  assert.deepEqual(tacticalCardsWithoutFutureTarget({ ...state, layout: { ...placed, terrainAreas: areas } }, 1, true), []);
});

test('AoW 16: pressure on a potential Secure Asset actor vanishes with a legal substitute or at the cap', () => {
  const a = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Melee', points: 70, models: [body] }] }).state;
  const b = applyAction(a, [], 2, { type: 'setRoster', roster: [
    { name: 'Current actor', points: 70, models: [body] }, { name: 'Substitute', points: 70, models: [body] },
  ] }).state;
  const live: Snapshot = { ...b, layout: board, round: 3, active: 1, firstPlayer: 1, phase: 2,
    models: b.models!.map((model, index) => ({ ...model, position: { x: [10, 30, 40][index], y: 22 } })),
    missions: { pack, queued: [], players: { 1: cards([]), 2: { ...cards([]), primary: 'Secure Asset' } } } };
  assert.deepEqual([...uniqueAssetActionTargets(live, 1)], ['2-0']);
  const substitute = { ...live, models: live.models!.map((model, index) =>
    index === 2 ? { ...model, position: { x: 32, y: 22 } } : model) };
  assert.deepEqual([...uniqueAssetActionTargets(substitute, 1)], []);
  assert.deepEqual([...uniqueAssetActionTargets({ ...live, scores: { 2: { cp: 0, primary: 45, secondary: 0 } } }, 1)], []);
});

test('AoW 08: equivalent melee lanes are not equal if one defeated target can fight on death', () => {
  const weapon = { name: 'Blade', count: 1, attacks: 12, hit: 2, strength: 8, ap: -3, damage: 2, range: null, keywords: [] };
  const striker = { ...body, weapons: [weapon] };
  const a = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Striker', points: 200, models: [striker] }] }).state;
  const b = applyAction(a, [], 2, { type: 'setRoster', roster: [
    { name: 'Expensive reply', points: 100, models: [{ ...striker, rules: ['Anguish of the Unredeemed'] }] },
    { name: 'No reply', points: 85, models: [striker] },
  ] }).state;
  const init: Snapshot = { ...b, phase: 4, active: 1, firstPlayer: 1, round: 3, layout: board,
    models: b.models!.map((model, index) => ({ ...model, position: { x: [30, 28.6, 31.4][index], y: 22 } })),
    missions: { pack, queued: [], players: { 1: cards([]), 2: cards([]) } } };
  const phase = movementPhaseKey(init);
  const state: Snapshot = { ...init, phaseOpening: phase, fightActivation: { unit: '1-0', phase },
    fightMovement: { phase, pileIn: { moved: [], passes: [1, 2] }, consolidate: { moved: [], passes: [] } } };
  const first = (aowPressure: boolean) => candidates({ state, turnStart: state, actor: 1, layouts: [board],
    tacticalPolicy: { ...activeTacticalPolicy, aowPressure } }).find(option => option.action.type === 'proposeShot')?.action;
  assert.equal((first(false) as { target: string }).target, '2-0-0-0');
  const choice = first(true);
  assert.equal((choice as { target: string }).target, '2-1-0-0');
  assert.doesNotThrow(() => applyAction(state, [], 1, choice!, [board], pack));
});

test('AoW 20: a scoring incentive cannot create a legal consolidation through an impassable wall', () => {
  const profile = { ...body, keywords: ['VEHICLE', 'WALKER'] };
  const a = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Walker', points: 80, models: [profile] }] }).state;
  const b = applyAction(a, [], 2, { type: 'setRoster', roster: [{ name: 'Defender', points: 70, models: [body] }] }).state;
  const wall = layout.parse({ ...board, terrain: [{ name: 'Solid wall', category: 'dense', height: 8,
    polygon: [{ x: 27, y: 0 }, { x: 28, y: 0 }, { x: 28, y: 44 }, { x: 27, y: 44 }] }] });
  const init: Snapshot = { ...b, phase: 4, active: 1, firstPlayer: 1, round: 3, layout: wall,
    models: b.models!.map((model, index) => ({ ...model, position: { x: [26, 30][index], y: 22 } })),
    missions: { pack, queued: [], players: { 1: cards(['centre-ground']), 2: cards([]) } } };
  const phase = movementPhaseKey(init);
  const state: Snapshot = { ...init, phaseOpening: phase, fighting: { phase, used: ['1-0'], eligible: ['1-0'] },
    fightMovement: { phase, pileIn: { moved: [], passes: [1, 2] }, consolidate: { moved: [], passes: [] } } };
  const choice = candidates({ state, turnStart: state, actor: 1, layouts: [wall],
    tacticalPolicy: { ...activeTacticalPolicy, aowConsolidation: true } })[0]?.action;
  assert.deepEqual(choice, { type: 'passFightMovement', step: 'consolidate' });
  assert.doesNotThrow(() => applyAction(state, [], 1, choice!, [wall], pack));
});
