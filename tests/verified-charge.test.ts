import assert from 'node:assert/strict';
import { test } from 'node:test';
import { battleTurnIndex, movementPhaseKey, chargeFor, eligibleChargeTargets, initial, layout, missionPack, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { candidates, objectiveDenialChoices, verifiedChargeRoute } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { declaredChargeModifiers } from '../apps/server/charge-modifiers.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';
import { awardMissionsAtTransition } from '../apps/server/mission-scoring.ts';

const rect = (x: number, y: number, r: number, b: number) => [
  { x, y }, { x: r, y }, { x: r, y: b }, { x, y: b },
];
const warrior: ModelProfile = {
  name: 'Walker', count: 1, movement: 7, oc: 2, wounds: 6, toughness: 4, save: 4, keywords: ['VEHICLE', 'WALKER'],
  footprint: { shape: 'round', diameter: 25.4 },
  weapons: [{ name: 'Blade', count: 1, attacks: 10, hit: 2, strength: 8, ap: -2, damage: 3, range: null, keywords: [] }],
};
const start = applyAction(applyAction(initial, [], 1, { type: 'setRoster', roster: [
  { name: 'Attackers', points: 150, models: [warrior] },
] }).state, [], 2, { type: 'setRoster', roster: [
  { name: 'Defenders', points: 180, models: [{ ...warrior, weapons: [] }] },
] }).state;
const fixture = (walls: Array<{ x: number; y: number }[]> = [], objective = false, gap = 6) => {
  const board = layout.parse({ id: 'charge-witness', name: 'Charge Witness', objectives: objective ?
    [{ name: 'Forward target', marker: { x: 10 + gap, y: 20 } }] : [],
    terrain: walls.map((polygon, i) => ({ name: 'Wall ' + i, category: 'dense', height: 8, polygon })) });
  return { ...start, firstPlayer: 1, active: 1, phase: 3, round: 2, layout: board,
    models: start.models!.map((model, i) => ({ ...model, position: { x: 10 + i * gap, y: 20 } })),
    scores: { 1: { cp: 1, primary: 0, secondary: 0, battleReady: 0 }, 2: { cp: 0, primary: 0, secondary: 0, battleReady: 0 } },
  } as Snapshot;
};
function options(state: Snapshot, verifiedCharges = true) {
  return candidates({ state, turnStart: state, actor: 1, layouts: [state.layout!],
    tacticalPolicy: { ...activeTacticalPolicy, verifiedCharges } });
}
function proof(state: Snapshot) {
  const [own, target] = state.models! as Array<NonNullable<Snapshot['models']>[number] & { position: { x: number; y: number } }>;
  return verifiedChargeRoute(state, [own], ['2-0'], new Map([['2-0', [target]]]));
}

test('a declared charge through an impassable wall is skipped, even off an objective', () => {
  const state = fixture([rect(12, 0, 14, 44)]);
  assert.ok(eligibleChargeTargets(state, 1, [state.models![0]]).has('2-0'));
  assert.ok(options(state, false).some(({ action }) => action.type === 'rollCharge'));
  assert.deepEqual(options(state).map(({ action }) => action.type), ['request']);
  assert.equal(proof(state), undefined);
});

test('same blocked route cannot be added back during live objective denial', () => {
  const state = fixture([rect(12, 0, 14, 44)], true);
  const initial = options(state);
  const result = objectiveDenialChoices(state, 1, initial, (action, from = state) => {
    try { return applyAction(from, [], 1, action, [state.layout!]).state; }
    catch (error) { if (!(error instanceof MatchError)) throw error; }
  });
  assert.deepEqual(result.map(({ action }) => action.type), ['request']);
});

test('the forecasted threshold matches a reachable roll and a real movement command in the engine', () => {
  const state = fixture();
  const route = proof(state);
  assert.ok(route);
  const declared = options(state).find(({ action }) => action.type === 'rollCharge');
  assert.equal(declared?.verifiedCharge?.firstLegal, route.firstLegal);
  const a = Math.floor(route.firstLegal / 2), b = Math.ceil(route.firstLegal / 2);
  const after = withRecordedMatchRandom([a, b], () => applyAction(state, [], 1, declared!.action, [state.layout!]).state);
  const move = options(after).find(({ action }) => action.type === 'reformUnit');
  assert.ok(move);
  const finished = applyAction(after, [], 1, move.action, [state.layout!]).state;
  assert.equal(chargeFor(finished, state.models![0].id)?.successful, true);
});

test('forecast sees Gravitic Pulse exactly as declaration does', () => {
  const state = fixture([], false, 7);
  const marked: Snapshot = { ...state, timedEnemyMarks: { test: {
    rule: 'Gravitic Pulse', owner: 2, target: '1-0', turn: battleTurnIndex(state), phase: movementPhaseKey(state),
  } } };
  const first = proof(state);
  const affected = proof(marked);
  assert.ok(first && affected);
  assert.ok(affected.firstLegal > first.firstLegal);
  assert.ok(affected.chance < first.chance);
  assert.equal(declaredChargeModifiers(marked, 1, [marked.models![0]], ['2-0']).gravitic, true);
  const attempted = withRecordedMatchRandom([3, 3], () => applyAction(marked, [], 1, {
    type: 'rollCharge', id: marked.models![0].id, targets: [marked.models![1].id],
  }, [marked.layout!]).state);
  assert.equal(chargeFor(attempted, marked.models![0].id)?.failed, true);
});

test('a failed roll at a wall does not burn the last CP on a reroll', () => {
  const before = fixture([rect(12, 0, 14, 44)]);
  const [source, target] = before.models!;
  const state = withRecordedMatchRandom([1, 1], () => applyAction(before, [], 1,
    { type: 'rollCharge', id: source.id, targets: [target.id] }, [before.layout!]).state);
  assert.equal(chargeFor(state, source.id)?.failed, true);
  assert.ok(options(state, false).some(({ action }) => action.type === 'rerollCharge'));
  assert.ok(!options(state).some(({ action }) => action.type === 'rerollCharge'));
  assert.equal(state.scores?.[1]?.cp, 1);
});

test('a blocked first choice does not stop the bot from charging another unit', () => {
  const before = fixture([rect(12, 0, 14, 44)], false);
  const source = before.models![0];
  const army = [...before.armies![2]!, { name: 'Exposed flank', points: 80, models: [{ ...warrior, weapons: [] }] }];
  const clear = { ...before.models![1], id: '2-1-0-0', unit: 'Exposed flank', position: { x: 9, y: 26 } };
  const state: Snapshot = { ...before, armies: { ...before.armies, 2: army }, models: [...before.models!, clear] };
  const picks = options(state);
  const charges = picks.flatMap(({ action }) => action.type === 'rollCharge' ? [action] : []);
  assert.equal(charges[0]?.id, source.id);
  assert.deepEqual(charges[0]?.targets, [clear.id]);
  assert.ok(!charges.some(charge => charge.targets?.includes(before.models![1].id)));
});

test('the same wall is passable to infantry under the current game rules', () => {
  const before = fixture([rect(12, 0, 14, 44)]);
  const models = before.models!.map(model => model.owner === 1 ? { ...model, keywords: ['INFANTRY'] } : model);
  const state = { ...before, models };
  assert.ok(proof(state));
  assert.ok(options(state).some(({ action }) => action.type === 'rollCharge'));
});

test('an allowed alternate endpoint beside a short wall is not treated as a blocked charge', () => {
  const state = fixture([rect(12, 19.45, 13, 20.55)]);
  const witness = proof(state);
  assert.ok(witness?.route);
  const declaration = options(state).find(({ action }) => action.type === 'rollCharge');
  assert.ok(declaration);
  const total = witness.firstLegal;
  const rolled = withRecordedMatchRandom([Math.floor(total / 2), Math.ceil(total / 2)], () =>
    applyAction(state, [], 1, declaration.action, [state.layout!]).state);
  const executed = options(rolled)[0];
  assert.equal(executed.action.type, 'reformUnit');
  assert.equal(chargeFor(applyAction(rolled, [], 1, executed.action, [state.layout!]).state,
    state.models![0].id)?.successful, true);
});

test('the actual charge endpoint keeps Centre Ground in range only if the card can still pay', () => {
  const pack = missionPack.parse({ name: 'test', dispositions: ['A', 'B'],
    primary: { A: { A: 'None', B: 'None' }, B: { A: 'None', B: 'None' } },
    scoring: { primaryMax: 45, secondaryMax: 45, secondaryPerRound: 15 },
    secondary: [{ id: 'centre-ground', name: 'Centre Ground' }, { id: 'cleanse', name: 'Cleanse' }] });
  const fixed = (cards: string[]) => ({ mode: 'tactical' as const, active: cards,
    spent: [], earned: {}, replaced: false, primary: 'None' });
  const before = { ...fixture(), round: 3,
    layout: layout.parse({ id: 'charge-centre', name: 'Charge centre', terrain: [],
      objectives: [{ name: 'Centre marker', marker: { x: 34, y: 22 } }] }),
    missions: { pack, queued: [], players: { 1: fixed(['centre-ground']), 2: fixed([]) } } };
  const [source, target] = before.models!;
  source.position = { x: 30, y: 15 };
  target.position = { x: 34, y: 22 };
  const rolled = withRecordedMatchRandom([5, 5], () => applyAction(before, [], 1,
    { type: 'rollCharge', id: source.id, targets: [target.id] }, [before.layout], pack).state);
  const choose = (state: Snapshot, missionExecution: boolean) => candidates({
    state, turnStart: before, actor: 1, layouts: [before.layout],
    tacticalPolicy: { ...activeTacticalPolicy, missionExecution },
  })[0].action;
  const awards = (missionExecution: boolean) => {
    const move = choose(rolled, missionExecution);
    assert.equal(move.type, 'reformUnit');
    const after = applyAction(rolled, [], 1, move, [before.layout], pack).state;
    assert.equal(chargeFor(after, source.id)?.successful, true);
    return awardMissionsAtTransition({ ...after, phase: 4 }, 'turn', [], before)
      .filter(entry => entry.player === 1 && entry.category === 'secondary').reduce((sum, entry) => sum + entry.delta, 0);
  };
  assert.equal(awards(false), 0);
  assert.equal(awards(true), 3);
  const capped = { ...rolled, scores: { ...rolled.scores, 1: { ...rolled.scores![1]!, secondary: 45 } } };
  assert.deepEqual(choose(capped, true), choose(capped, false));
});
