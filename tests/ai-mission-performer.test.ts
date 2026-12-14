import assert from 'node:assert/strict';
import test from 'node:test';
import { preferContributingMissionActors } from '../apps/server/ai-policy.ts';

const noncontributing = {unit:'2-3',objective:4};
const supporting = {unit:'2-5',objective:4};
const candidates=[noncontributing,supporting];

test('Vital Link ranks the same-marker actor who is contributing under the raw scoring control', () => {
  const held={controller:2 as const,contributing:['2-5-0-0','2-5-1-0']};
  assert.deepEqual(preferContributingMissionActors(candidates,held,2),[supporting]);
  assert.deepEqual(candidates,[noncontributing,supporting]);
});

test('Vital Link does not suppress a contested plan or one whose contributor may change', () => {
  for (const held of [undefined,{controller:null,contributing:[]},{controller:1 as const,contributing:['1-5-0-0']},
    {controller:2 as const,contributing:['2-55-0-0'] }]) {
    assert.deepEqual(preferContributingMissionActors(candidates,held,2),candidates);
  }
});
