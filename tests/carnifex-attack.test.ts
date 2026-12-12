import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, snapshot, type ModelProfile } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

const carnifex: ModelProfile = {
  name: 'Carnifex', count: 1, movement: 8, wounds: 8, toughness: 9, save: 2, oc: 3,
  keywords: ['CARNIFEXES', 'TYRANIDS', 'MONSTER'],
  footprint: { shape: 'round', diameter: 70 },
  weapons: [{ name: 'Devourer', range: 18, attacks: 1, hit: 4, strength: 6, ap: 0, damage: 1, count: 1, keywords: [] }],
};

function shot(leaderAlive: boolean, enhanced: boolean) {
  const leader: ModelProfile = { ...carnifex, name: 'Old One Eye', sourceUnit: 'Old One Eye', weapons: [],
    rules: ['Leader', 'Alpha Leader'], keywords: ['TYRANIDS', 'CHARACTER', 'MONSTER'] };
  const side = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Carnifexes',
    models: [{ ...carnifex, rules: enhanced ? ['Enhanced Senses'] : [] }, leader] }] }).state;
  const both = applyAction(side, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [carnifex] }] }).state;
  const state = snapshot.parse({ ...both, round: 2, firstPlayer: 1, active: 1, phase: 2,
    models: both.models?.map((model, index) => ({ ...model,
      position: { x: 10 + index * 5, y: 20 },
      wounds: !leaderAlive && model.name === 'Old One Eye' ? 0 : model.wounds })) });
  const proposed = applyAction(state, [], 1, { type: 'proposeShot', attacker: '1-0-0-0', weapon: 0, target: '2-0-0-0' }).state;
  return snapshot.parse(withRecordedMatchRandom([2, 3, 1], () => applyAction(proposed, [], 2, { type: 'approve' })).state)
    .lastShot?.dicePools?.[0];
}

test('Alpha Leader rerolls a miss and Enhanced Senses makes the resulting 3 a hit', () => {
  const pool = shot(true, true);
  assert.ok(pool);
  assert.equal(pool.hit.threshold, 3);
  assert.equal(pool.hit.skillRule, 'Enhanced Senses');
  assert.deepEqual(pool.hitRerolls, [{ index: 0, value: 3, source: 'Alpha Leader' }]);
  assert.deepEqual(pool.resolvedHits, [3]);
  assert.deepEqual(pool.hit.successes, [true]);
  assert.deepEqual(pool.wound.successes, [false]);
});

test('Enhanced Senses remains after Old One Eye dies and does not grant a reroll', () => {
  const pool = shot(false, true);
  assert.ok(pool);
  assert.equal(pool.hit.threshold, 3);
  assert.deepEqual(pool.hitRerolls, []);
  assert.deepEqual(pool.hit.successes, [false]);
});

test('Alpha Leader alone does not make a 3 hit with a 4+ weapon', () => {
  const pool = shot(true, false);
  assert.ok(pool);
  assert.equal(pool.hit.threshold, 4);
  assert.deepEqual(pool.hitRerolls, [{ index: 0, value: 3, source: 'Alpha Leader' }]);
  assert.deepEqual(pool.hit.successes, [false]);
});
