import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, movementPhaseKey, type Snapshot } from '@techlab/protocol';
import { candidates } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';

test('Divine Intervention declines an already targeted unit even with CP available', () => {
  const ready = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hallowed Martyrs'],
    roster: [{ name: 'Canoness', models: [{ name: 'Canoness', count: 1, movement: 6, wounds: 4,
      toughness: 3, save: 3, leadership: 6, oc: 1, keywords: ['ADEPTA SORORITAS', 'CHARACTER'],
      footprint: { shape: 'round', diameter: 32 }, weapons: [] }] }] }).state;
  const model = ready.models![0];
  const state: Snapshot = { ...ready, phase: 3, firstPlayer: 1,
    models: [{ ...model, position: { x: 12, y: 15 } }],
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } };
  const killed = applyAction(state, [], 1, { type: 'setWounds', id: model.id, wounds: 0 }).state;
  const choices = (state: Snapshot) => candidates({ state, actor: 1, turnStart: state, layouts: [] })
    .map(choice => choice.action);
  const resolve = { type: 'resolveDivineIntervention' as const, id: model.id };
  const [available] = choices(killed);
  assert.ok(available?.type === resolve.type && available.discard !== undefined);
  const blocked = { ...killed, stratagemTargetsUsed: { '1-0': movementPhaseKey(killed) } };
  const actions = choices(blocked);
  assert.deepEqual(actions, [resolve]);
  const after = applyAction(blocked, [], 1, actions[0]).state;
  assert.equal(after.divineIntervention?.length, 0);
  assert.equal(after.scores?.[1]?.cp, 2);
});
