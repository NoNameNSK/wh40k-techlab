import { expect, test } from '@playwright/test';
import { command, initial, type Roster, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

test('Fight-opening Battle-shock can be collapsed, targets an enemy and records the result', async ({ page }) => {
  const profile = (name: string, keywords: string[]): Roster[number]['models'][number] => ({
    name, count: 1, movement: 6, wounds: 5, oc: 1, leadership: 7, keywords,
    footprint: { shape: 'round', diameter: 25 },
  });
  const wolfPriest = { name: 'Wolf Priest', enhancements: ['Howlmaw'], models: [profile('Wolf Priest', ['SPACE WOLVES', 'CHARACTER'])] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [wolfPriest], detachments: ['Saga of the Great Wolf'] }).state;
  const ready = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Flank', models: [profile('Flank', ['INFANTRY'])] },
    { name: 'Distant', models: [profile('Distant', ['INFANTRY'])] },
  ] }).state;
  let state: Snapshot = { ...ready, firstPlayer: 1, phase: 4, phaseOpening: '1:1:4', models: ready.models?.map((model, index) => ({
    ...model, position: { x: [20, 24, 36][index], y: 20 },
  })) };
  const code = 'ABCDE12345';
  let result: ReturnType<typeof applyAction> | undefined;
  await page.addInitScript(code => localStorage.setItem('techlab-session', JSON.stringify({ code, seat: 1 })), code);
  await page.route('**/api/rooms/' + code + '/**', route => route.fulfill({ status: 404, json: {} }));
  await page.routeWebSocket('**/api/rooms/' + code + '/live', socket => {
    const publish = (version: number) => socket.send(JSON.stringify({ type: 'state', room: {
      code, version, snapshot: state, seats: 2,
      events: result ? [{ version, actor: 1, label: result.label, voided: false }] : [],
    } }));
    socket.onMessage(message => {
      const parsed = command.safeParse(JSON.parse(String(message)));
      if (!parsed.success || parsed.data.action.type !== 'useMoraleAbility') return;
      const { action, version } = parsed.data;
      const outcome = withEvaluationSeed(63, () => applyAction(state, [], 1, action));
      result = outcome;
      state = outcome.state;
      publish(version + 1);
    });
    publish(1);
  });
  await page.goto('/');
  const title = 'Способности в начале фазы боя';
  const dialog = page.getByRole('dialog', { name: title });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Howlmaw · Wolf Priest' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Distant', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Свернуть' }).click();
  await expect(page.getByRole('region', { name: 'Область стола' })).toBeVisible();
  await page.getByRole('region', { name: title }).getByRole('button', { name: 'Открыть окно выбора' }).click();
  await dialog.getByRole('button', { name: 'Flank', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(result?.label).toContain('Howlmaw');
  expect(state.battleShockResults?.[0]).toMatchObject({ unit: '2-0', penalty: 1 });
});
