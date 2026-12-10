import { expect, test } from '@playwright/test';
import { initial, type Roster, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

test('Command CP from an enhancement is reflected in the score and match journal', async ({ page }) => {
  const profile = (name: string, keywords: string[]): Roster[number]['models'][number] => ({
    name, count: 1, movement: 6, wounds: 5, oc: 1, leadership: 7, keywords,
    footprint: { shape: 'round', diameter: 25 },
  });
  const bearer = { name: 'Bearer', enhancements: ['Eater of Dread'], models: [profile('Bearer', ['HERETIC ASTARTES', 'CHARACTER'])] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [bearer], detachments: ['Dread Talons'] }).state;
  const foes = [1, 2, 3, 4].map(index => ({ name: 'Enemy ' + index, models: [profile('Enemy ' + index, ['INFANTRY'])] }));
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: foes }).state;
  const setup: Snapshot = { ...ready, firstPlayer: 1, preBattle: { next: 2, passes: 1 },
    models: ready.models?.map((model, index) => ({ ...model,
      position: { x: 20 + index * 3, y: 20 }, battleShocked: model.owner === 2,
    })) };
  const result = withEvaluationSeed(63, () => applyAction(setup, [], 2, { type: 'passPreBattle' }));
  const code = 'ABCDE12345';
  await page.addInitScript(code => localStorage.setItem('techlab-session', JSON.stringify({ code, seat: 1 })), code);
  await page.route('**/api/rooms/' + code + '/**', route => route.fulfill({ status: 404, json: {} }));
  await page.routeWebSocket('**/api/rooms/' + code + '/live', socket => {
    socket.send(JSON.stringify({ type: 'state', room: {
      code, version: 1, snapshot: result.state, seats: 2,
      events: [{ version: 1, actor: 2, label: result.label, voided: false }],
    } }));
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: '2 CP', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Журнал партии', exact: true }).click();
  await expect(page.getByText(/Eater of Dread · Bearer · D6: [1-6] \+ 4 · \+1 CP/)).toBeVisible();
});
