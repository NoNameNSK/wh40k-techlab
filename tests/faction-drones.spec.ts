import { expect, test } from '@playwright/test';
import { initial, type Roster, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

test('A drone-bearing model shows its equipment on the replay board', async ({ page }) => {
  const roster: Roster = [{ name: 'Fire Warriors', models: [{
    name: 'Shas’ui', count: 1, movement: 6, wounds: 2, oc: 2, keywords: ['T’AU EMPIRE', 'INFANTRY'],
    footprint: { shape: 'round', diameter: 32 },
    guardianDrone: true, markerDrone: true, shieldDrones: 1,
    weapons: [{
      name: 'Gun Drone (Twin pulse carbine)', count: 1, range: 20, attacks: 2,
      hit: 5, strength: 5, ap: 0, damage: 1, keywords: ['Assault', 'Twin-linked'],
    }],
  }] }];
  const ready = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const bearer = ready.models![0];
  const onBoard: Snapshot = { ...ready, firstPlayer: 1, phase: 1, models: [{
    ...bearer, position: { x: 20, y: 20 },
  }] };
  await page.goto('/');
  await page.getByLabel('Открыть файл повтора').setInputFiles({
    name: 'drones.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      format: 1, initial: onBoard, events: [],
    })),
  });
  await expect(page.getByRole('img', { name: 'Guardian Drone, Marker Drone, Shield Drone ×1, Gun Drone ×1 · Shas’ui' })).toBeVisible();
});
