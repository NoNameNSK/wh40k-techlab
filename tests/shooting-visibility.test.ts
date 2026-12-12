import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, snapshot, visibleToShooter, type ModelProfile } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

test('direct shooting rejects a ray that only grazes the edge of a terrain footprint', () => {
  const profile: ModelProfile = {
    name: 'Shooter', count: 1, movement: 6, wounds: 2, toughness: 4, save: 4, oc: 1, keywords: [],
    footprint: { shape: 'round', diameter: .1 },
    weapons: [{ name: 'Rifle', range: 24, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] }],
  };
  const mine = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Shooter', models: [profile] }] }).state;
  const both = applyAction(mine, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [profile] }] }).state;
  const box = (x1: number, y1: number, x2: number, y2: number) =>
    [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
  const atHeight = (y: number) => snapshot.parse({ ...both, firstPlayer: 1, active: 1, round: 2, phase: 2,
    layout: { id: 'edge', name: 'Edge', objectives: [], terrainAreas: [box(15, 4, 20, 9.9995)],
      terrain: [{ name: 'Wall', category: 'dense', polygon: box(16, 5, 17, 6), height: 3, platforms: [] }] },
    models: both.models?.map(model => ({ ...model, position: { x: model.owner === 1 ? 10 : 24, y } })),
  });
  const shot = { type: 'proposeShot', attacker: '1-0-0-0', target: '2-0-0-0', weapon: 0 } as const;
  const blocked = atHeight(10);
  assert.equal(visibleToShooter(blocked, blocked.models![0], blocked.models![1]), false);
  assert.throws(() => applyAction(blocked, [], 1, shot), /Нет линии видимости/);
  const clear = atHeight(10.5);
  assert.equal(applyAction(clear, [], 1, shot).state.pending?.type, 'shot');
});
