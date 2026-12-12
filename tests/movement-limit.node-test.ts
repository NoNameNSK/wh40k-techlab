import assert from 'node:assert/strict';
import test from 'node:test';
import { routeLength, type Snapshot } from '@techlab/protocol';
import { limitMovement } from '../apps/web/movement-limit.ts';

type Model = NonNullable<Snapshot['models']>[number];
const entry = (id: string, remaining: number, y = 20, ignoreVertical = false) => ({
  model: { id, position: { x: 20, y, z: 0 } } as Model, remaining, ignoreVertical,
});

test('movement stops at the remaining allowance after a waypoint', () => {
  const move = { id: 'a', position: { x: 24, y: 30 }, waypoints: [{ x: 24, y: 20 }] };
  const [limited] = limitMovement([move], [entry('a', 7)]);
  assert.deepEqual(limited.position, { x: 24, y: 23, z: undefined });
  assert.equal(routeLength({ x: 20, y: 20 }, [...limited.waypoints!, limited.position]), 7);
});

test('a formation stops together at its shortest remaining allowance', () => {
  const moves = [{ id: 'a', position: { x: 32, y: 20 } }, { id: 'b', position: { x: 32, y: 22 } }];
  assert.deepEqual(limitMovement(moves, [entry('a', 8), entry('b', 4, 22)]).map(({ position }) => position.x), [24, 24]);
});

test('a staged charge cannot exceed its allowance by adding another segment', () => {
  const move = { id: 'a', position: { x: 40, y: 20 }, waypoints: [{ x: 25, y: 20 }] };
  assert.equal(limitMovement([move], [entry('a', 6)])[0].position.x, 26);
  const limited = limitMovement([move], [entry('a', 4)])[0];
  assert.equal(limited.position.x, 24);
  assert.deepEqual(limited.waypoints, []);
});

test('vertical distance is reserved for a reachable floor and ignored where the rules allow it', () => {
  const move = { id: 'a', position: { x: 30, y: 20, z: 3 } };
  assert.deepEqual(limitMovement([move], [entry('a', 5)])[0].position, { x: 22, y: 20, z: 3 });
  assert.deepEqual(limitMovement([move], [entry('a', 2)])[0].position, { x: 22, y: 20, z: 0 });
  assert.deepEqual(limitMovement([move], [entry('a', 5, 20, true)])[0].position, { x: 25, y: 20, z: 3 });
});
