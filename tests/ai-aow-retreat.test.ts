import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpTurn, initial, type ModelProfile, type Seat, type Snapshot } from '@techlab/protocol';
import { retreatShootingForecast } from '../apps/server/ai-aow-retreat.ts';
import { applyAction } from '../apps/server/match.ts';

const model: ModelProfile = {
  name: 'Test Infantry', count: 1, movement: 6, oc: 1, wounds: 2, toughness: 4, save: 4,
  keywords: ['INFANTRY'], footprint: { shape: 'round', diameter: 32 },
};

function create(rules: string[] = [], firstPlayer: Seat = 1): Snapshot {
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Own', points: 100, models: [model] }] }).state;
  const foe = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Opponent', points: 100, models: [{ ...model, rules }] },
  ] }).state;
  return { ...foe, firstPlayer, active: 1, round: 2, phase: 1, models: foe.models!.map((entry, index) =>
    ({ ...entry, position: { x: 15 + index * 2, y: 20 } })) };
}

test('normal Fall Back retains no shooting when no rules allow it', () => {
  assert.deepEqual(retreatShootingForecast(create(), '2-0'), { canShootAfterRetreat: false, suppressionMultiplier: 1 });
});

test('On the Hunt removes complete shooting-suppression credit even with an ordinary retreat', () => {
  for (const firstPlayer of [1, 2] as const) {
    const state = create(['On the Hunt'], firstPlayer);
    assert.deepEqual(retreatShootingForecast(state, state.models![1].id),
      { canShootAfterRetreat: true, suppressionMultiplier: 0 });
    assert.equal(state.fallBacks, undefined);
  }
});

test('a charge-only retreat exception does not restore shooting', () => {
  assert.equal(retreatShootingForecast(create(['One Scalpel Short of a Medpack']), '2-0').suppressionMultiplier, 1);
});

test('prior explicit Fall Back record permissions do not leak into a conditional next turn', () => {
  const state = create([], 2);
  state.fallBacks = { '2-0': { turn: cpTurn({ round: state.round + 1, active: 2 }), mode: 'ordered', moved: true, shootAfter: true } };
  assert.equal(retreatShootingForecast(state, '2-0').canShootAfterRetreat, false);
  assert.equal(state.fallBacks['2-0'].shootAfter, true);
});

test('the engine sees the correct upcoming turn for either starting side', () => {
  for (const firstPlayer of [1, 2] as const) {
    const state = create([], firstPlayer);
    const nextRound = state.round + (firstPlayer === 2 ? 1 : 0);
    state.rosterStratagemEffects = {
      'Combat after movement retreatShoot:2-0': String(cpTurn({ round: nextRound, active: 2 })),
    };
    assert.equal(retreatShootingForecast(state, '2-0').canShootAfterRetreat, true);
    state.rosterStratagemEffects['Combat after movement retreatShoot:2-0'] =
      String(cpTurn({ round: nextRound - 1, active: 2 }));
    assert.equal(retreatShootingForecast(state, '2-0').canShootAfterRetreat, false);
  }
});
