import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chargeFor, initial, layout, type Snapshot } from '@techlab/protocol';
import { candidates, effectiveControl } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { unitSustainedHits } from '../apps/server/detachment-attacks.ts';

function chargeFixture() {
  const profile = { name: 'Infantry', count: 2, movement: 6, wounds: 1, oc: 1, keywords: ['Infantry'],
    footprint: { shape: 'round' as const, diameter: 25.4 } };
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Attackers', models: [profile] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster',
    roster: [{ name: 'Defenders', models: [{ ...profile, count: 1 }] }] }).state;
  const [front, rear, defender] = both.models!;
  front.position = { x: 6, y: .55 };
  rear.position = { x: 6, y: 2.5 };
  defender.position = { x: 10, y: .55 };
  const board = layout.parse({ id: 'charge-test', name: 'Charge test', objectives: [],
    terrain: [{ name: 'Wall', category: 'dense', height: 4,
      polygon: [{ x: 7.1, y: 1.08 }, { x: 10.6, y: 1.08 }, { x: 10.6, y: 6 }, { x: 7.1, y: 6 }] }] });
  const state: Snapshot = { ...both, layout: board, firstPlayer: 1, active: 1, phase: 3 };
  return { state, board, front, defender };
}

test('AI can complete a charge by moving only the front model past a wall', () => {
  const { state, board, front } = chargeFixture();
  state.charges = { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [2, 2], moved: false } };
  const options = candidates({ state, turnStart: state, actor: 1, layouts: [board] });
  const option = options.find(({ action }) => action.type === 'reformUnit' && action.moves.length === 1);
  assert.ok(option);
  assert.equal(chargeFor(applyAction(state, [], 1, option.action).state, front.id)?.successful, true);
});

test('a unit that started an action cannot charge until the end of that turn', () => {
  const { state, board, front, defender } = chargeFixture();
  const roll = { type: 'rollCharge' as const, id: front.id, targets: [defender.id] };
  const performing = { ...state, unitActions: { '1-0': 3 } };
  const interrupted = { ...state, interruptedUnitActions: { '1-0': 3 } };
  for (const blocked of [performing, interrupted]) {
    assert.throws(() => applyAction(blocked, [], 1, roll), /начал действие/);
    assert.ok(!candidates({ state: blocked, turnStart: blocked, actor: 1, layouts: [board] })
      .some(({ action }) => action.type === 'rollCharge'));
  }
  assert.doesNotThrow(() => applyAction({ ...interrupted, round: 2 }, [], 1, roll));
});

test('AI ranks a legal charge destination that actually changes objective control', () => {
  const { state, front } = chargeFixture();
  front.oc = 2;
  state.layout = layout.parse({ ...state.layout, objectives: [{ name: 'Control', marker: { x: 11, y: .55 } }] });
  const declaration = candidates({ state, turnStart: state, actor: 1, layouts: [state.layout] })
    .find(option => option.action.type === 'rollCharge');
  assert.match(declaration?.reason ?? '', /легальная позиция меняет контроль/);
  state.charges = { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [2, 2], moved: false } };
  assert.equal(effectiveControl(state)[0].controller, 2);
  const move = candidates({ state, turnStart: state, actor: 1, layouts: [state.layout] })[0];
  assert.equal(move.action.type, 'reformUnit');
  assert.match(move.reason ?? '', /выгода контроля/);
  const after = applyAction(state, [], 1, move.action).state;
  assert.equal(effectiveControl(after)[0].controller, 1);
});

test('a legal long charge is measured from the nearest member of the unit', () => {
  const { state, front, defender } = chargeFixture();
  const rear = state.models![1];
  state.layout = layout.parse({ id: 'long-charge', name: 'Long charge', objectives: [], terrain: [] });
  front.position = { x: 5, y: 20 };
  rear.position = { x: 7, y: 20 };
  defender.position = { x: 17, y: 20 };
  const option = candidates({ state, turnStart: state, actor: 1, layouts: [state.layout] })
    .find(move => move.action.type === 'rollCharge');
  assert.ok(option);
  assert.doesNotThrow(() => applyAction(state, [], 1, option.action));
});

test('a living model with Alpha Warrior grants Sustained Hits to the whole attached unit', () => {
  const { state, front } = chargeFixture();
  const rear = state.models![1];
  const profile = state.armies![1]![0].models[0];
  state.armies![1]![0].models = [
    { ...profile, count: 1 },
    { ...profile, count: 1, sourceUnit: 'Leader', rules: ['Alpha Warrior'] },
  ];
  rear.id = '1-0-1-0';
  assert.equal(unitSustainedHits(state, front.id, false), 1);
  rear.wounds = 0;
  assert.equal(unitSustainedHits(state, front.id, false), 0);
});
