import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, type Snapshot } from '@techlab/protocol';
import { practicePause } from '../apps/server/ai-room.ts';

test('practice pause only asks for outstanding player confirmations', () => {
  const state: Snapshot = { ...initial, firstPlayer: 1, active: 2, phase: 1 };
  assert.equal(practicePause({ ...state, active: 1 }, []), undefined);
  assert.equal(practicePause({ ...state, finished: 'Конец' }, []), undefined);
  assert.equal(practicePause({ ...state, pending: { type: 'transition', approvals: [1], reaction: null } }, []), undefined);
  assert.match(practicePause({ ...state, pending: { type: 'transition', approvals: [2], reaction: null } }, [])!, /запрос/);
});

test('practice pause reports a blocking rule without changing the room', () => {
  const state: Snapshot = { ...initial, firstPlayer: 1, active: 2, phase: 0, phaseOpening: '1:2:0',
    armies: { 1: [{ name: 'Fulgrim', models: [{ name: 'Fulgrim', count: 1, keywords: [], movement: 8,
      wounds: 4, oc: 2, rules: ['Daemon Primarch of Slaanesh'], footprint: { shape: 'round', diameter: 60 } }] }] },
    models: [{ id: '1-0-0-0', owner: 1, unit: 'Fulgrim', name: 'Fulgrim', position: { x: 10, y: 10 },
      movement: 8, diameter: 60, width: 60, length: 60, shape: 'round', wounds: 4, maxWounds: 4, oc: 2, keywords: [] }] };
  const original = structuredClone(state);
  assert.match(practicePause(state, [])!, /выбор способности Fulgrim/);
  assert.deepEqual(state, original);
});
