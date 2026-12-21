import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, sporeMineProfile, groundMineOptions, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { candidates } from '../apps/server/ai-policy.ts';

test('required shooting mark precedes an opening mine', () => {
  const unit = (name: string, rules: string[] = []) => ({
    name, models: [{ ...sporeMineProfile, name, keywords: ['INFANTRY'], rules }],
  });
  const engineers = unit('Krieg Combat Engineers');
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [
    unit('Observer', ['Auspex Triangulation Shrines']),
    { ...engineers, models: [{ ...engineers.models[0], groundMineEquipment: 'Remote Mine' }] },
  ] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [unit('Target')] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, round: 1, phase: 2,
    phaseOpening: '1:1:2', models: ready.models!.map((model, i) => ({
      ...model, position: { x: 10 + i * 4, y: i === 1 ? 22 : 20 },
    })) };
  assert.equal(groundMineOptions(state, 1).length, 1);
  const choose = (current: Snapshot) =>
    candidates({ state: current, turnStart: state, actor: 1, layouts: [] })[0]?.action;
  const mark = choose(state);
  assert.equal(mark?.type, 'markForTimedEffect');
  const marked = applyAction(state, [], 1, mark).state;
  assert.equal(choose(marked)?.type, 'resolveGroundMine');
  // A separate friendly unit on the line prevents the mark; the mine is still legal.
  const screened = { ...state, models: state.models!.map((model, i) =>
    i === 1 ? { ...model, position: { ...model.position!, y: 20 } } : model) };
  assert.equal(groundMineOptions(screened, 1).length, 1);
  assert.equal(choose(screened)?.type, 'resolveGroundMine');
});
