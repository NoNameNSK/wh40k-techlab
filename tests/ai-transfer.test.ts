import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { Snapshot } from '@techlab/protocol';
import { transferNovelty, transferScenario } from '../scripts/ai-transfer.ts';

function scenario(first: string, second: string, layout: string) {
  return transferScenario({
    armies: { 1: [{ name: first, models: [{ name: first, count: 1 }] }],
      2: [{ name: second, models: [{ name: second, count: 1 }] }] },
    armyFactions: { 1: first, 2: second },
    layout: { id: layout, missionPair: [first, second] },
  } as unknown as Snapshot);
}

test('side swaps cannot make a replay independent of training', () => {
  const training = scenario('Alpha', 'Beta', 'first');
  const swapped = scenario('Beta', 'Alpha', 'first');
  assert.deepEqual(transferNovelty(swapped, [training]),
    { rosters: false, factions: false, layout: false, missions: false, independent: false });
});

test('transfer requires all dimensions to be known and unseen', () => {
  const training = scenario('Alpha', 'Beta', 'first');
  const candidate = scenario('Gamma', 'Delta', 'second');
  assert.equal(transferNovelty(candidate, [training]).independent, true);
  assert.equal(transferNovelty({ ...candidate, layout: training.layout }, [training]).independent, false);
  assert.equal(transferNovelty(candidate, [transferScenario(undefined)]).independent, false);
});
