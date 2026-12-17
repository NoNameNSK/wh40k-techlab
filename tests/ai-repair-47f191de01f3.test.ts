import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, movementPhaseKey, type Snapshot } from '@techlab/protocol';
import { candidates } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

test('Infernal Lance resolves Harbingers of Dread before empowering a knight', () => {
  const roster = applyAction(initial, [], 1, {
    type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Infernal Lance'],
    roster: [{ name: 'Knight Desecrator', models: [{
      name: 'Knight Desecrator', count: 1, wounds: 22, movement: 10, leadership: 7,
      oc: 8, toughness: 11, save: 3, footprint: { shape: 'round', diameter: 100 },
      keywords: ['Chaos Knights', 'Vehicle', 'Character'], rules: ['Harbingers of Dread'],
    }] }],
  }).state;
  roster.models![0].position = { x: 10, y: 10 };
  const start: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 3, phase: 0 };
  start.phaseOpening = movementPhaseKey(start);
  const next = (state: Snapshot) => candidates({ state, turnStart: start, actor: 1, layouts: [] })[0]?.action;
  const dread = next(start);
  assert.equal(dread?.type, 'selectDread');
  const resolved = withRecordedMatchRandom([2, 4], () => applyAction(start, [], 1, dread)).state;
  assert.deepEqual(next(resolved), { type: 'advanceMaleficSurge', id: start.models![0].id, mode: 'empower' });
});
