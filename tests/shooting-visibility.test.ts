import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, rayHeight, sightGeometry, snapshot, visibleToShooter, type ModelProfile } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

const profile: ModelProfile = {
  name: 'Shooter', count: 1, movement: 6, wounds: 2, toughness: 4, save: 4, oc: 1, keywords: [],
  footprint: { shape: 'round', diameter: .1 },
  weapons: [{ name: 'Rifle', range: 24, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] }],
};

test('only the observing and observed units are transparent to a shot', () => {
  const infantry = { ...profile, footprint: { shape: 'round' as const, diameter: 32 } };
  const ally = { ...profile, name: 'Prince', keywords: ['MONSTER'], footprint: { shape: 'round' as const, diameter: 60 } };
  const mine = applyAction(initial, [], 1, { type: 'setRoster', roster: [
    { name: 'Noise Marines', models: [infantry] }, { name: 'Prince', models: [ally] },
  ] }).state;
  const both = applyAction(mine, [], 2, { type: 'setRoster', roster: [{ name: 'Allarus', models: [infantry] }] }).state;
  const state = snapshot.parse({ ...both, firstPlayer: 1, active: 1, round: 1, phase: 2,
    layout: { id: 'open', name: 'Open', objectives: [], terrain: [] },
    models: both.models!.map((model, index) => ({ ...model, position: { x: 10 + 7 * index, y: 10 } })),
  });
  const [shooter, prince, target] = state.models!;
  const sight = sightGeometry(state.layout, state.models!, shooter, shooter.id)!;
  assert.equal(sight.seesPoint({ x: 22, y: 10, z: rayHeight() }), false);
  assert.equal(visibleToShooter(state, shooter, target, sight), false);
  assert.throws(() => applyAction(state, [], 1, { type: 'proposeShot', attacker: shooter.id, target: target.id, weapon: 0 }), /Нет линии видимости/);
  const within = (id: string, owner: 1 | 2) => sightGeometry(state.layout, [shooter, { ...prince, id, owner }, target], shooter, shooter.id);
  assert.ok(within('1-0-0-1', 1)?.rayToModel(target));
  assert.ok(within('2-0-0-1', 2)?.rayToModel(target));
  // Linked Fire can trace from a different observing model than the weapon bearer.
  assert.ok(sightGeometry(state.layout, state.models!, prince, shooter.id)?.rayToModel(target));
  assert.equal(visibleToShooter(state, target, prince), true);
  assert.equal(visibleToShooter(state, target, shooter), false);
  assert.throws(() => applyAction({ ...state, active: 2 }, [], 2,
    { type: 'proposeShot', attacker: target.id, target: shooter.id, weapon: 0 }), /Нет линии видимости/);
});

test('direct shooting rejects a ray that only grazes the edge of a terrain footprint', () => {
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
