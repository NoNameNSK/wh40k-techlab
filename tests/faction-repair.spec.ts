import { expect, test } from '@playwright/test';
import { command, initial, type Roster, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

test('A repair enhancement opens the shared target dialog from the model radial menu', async ({ page }) => {
  const profile = (name: string, keywords: string[]): Roster[number]['models'][number] => ({
    name, count: 1, movement: 6, wounds: 8, oc: 1, keywords: ['THOUSAND SONS', ...keywords],
    footprint: { shape: 'round', diameter: 25 },
  });
  const bearer = { name: 'Sorcerer', enhancements: ['Biomechanical Mutation'], models: [profile('Sorcerer', ['CHARACTER'])] };
  const tank = (name: string) => ({ name, models: [profile(name, ['VEHICLE'])] });
  const ready = applyAction(initial, [], 1, {
    type: 'setRoster', roster: [bearer, tank('Target'), tank('Distant')], detachments: ['Warpforged Cabal'],
  }).state;
  let state: Snapshot = { ...ready, firstPlayer: 1, models: ready.models?.map((model, index) => ({
    ...model, position: { x: [20, 23, 37][index], y: 20 }, wounds: index ? 3 : 8,
  })) };
  let result: ReturnType<typeof applyAction> | undefined;
  const code = 'ABCDE12345';
  await page.addInitScript(code => localStorage.setItem('techlab-session', JSON.stringify({ code, seat: 1 })), code);
  await page.route('**/api/rooms/' + code + '/**', route => route.fulfill({ status: 404, json: {} }));
  await page.routeWebSocket('**/api/rooms/' + code + '/live', socket => {
    const publish = (version: number) => socket.send(JSON.stringify({ type: 'state', room: {
      code, version, snapshot: state, seats: 2, events: result ? [{ version, actor: 1, label: result.label, voided: false }] : [],
    } }));
    socket.onMessage(message => {
      const parsed = command.safeParse(JSON.parse(String(message)));
      if (!parsed.success || parsed.data.action.type !== 'repairModel') return;
      const { action, version } = parsed.data;
      const applied = withEvaluationSeed(63, () => applyAction(state, [], 1, action));
      result = applied;
      state = applied.state;
      publish(version + 1);
    });
    publish(1);
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sorcerer 1-0-0-0', exact: true }).click();
  await page.getByRole('button', { name: 'Biomechanical Mutation', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Biomechanical Mutation' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Distant/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Target · 3/8', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.models?.find(model => model.id === '1-1-0-0')?.wounds).toBeGreaterThan(3);
  await page.getByRole('button', { name: 'Журнал партии', exact: true }).click();
  await expect(page.getByText(/Biomechanical Mutation · Target.*восстановлено ран/)).toBeVisible();
});

test('An upgraded return displays the increased allowance in the existing Reanimation dialog', async ({ page }) => {
  const common = { movement: 6, wounds: 2, oc: 1, footprint: { shape: 'round' as const, diameter: 25 } };
  const ready = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Covenite Coterie'], roster: [
    { name: 'Wracks', models: [{ ...common, name: 'Wrack', keywords: ['DRUKHARI'], count: 7 }] },
    { name: 'Haemonculus', attachedTo: 0, enhancements: ['Master Regenesist'], models: [{
      ...common, name: 'Haemonculus', keywords: ['DRUKHARI', 'HAEMONCULUS', 'CHARACTER'], count: 1, rules: ['Fleshcraft'],
    }] },
  ] }).state;
  const active: Snapshot = { ...ready, firstPlayer: 1, painTokens: { 1: 1 }, models: ready.models?.map((model, index) => ({
    ...model, position: index === 0 || index === 7 ? { x: 20, y: 24 + index } : null, wounds: index === 0 || index === 7 ? 2 : 0,
  })) };
  const result = withEvaluationSeed(686, () => applyAction(active, [], 1, { type: 'fleshcraft', id: '1-0-1-0' }));
  const code = 'ABCDE12345';
  await page.addInitScript(code => localStorage.setItem('techlab-session', JSON.stringify({ code, seat: 1 })), code);
  await page.route('**/api/rooms/' + code + '/**', route => route.fulfill({ status: 404, json: {} }));
  await page.routeWebSocket('**/api/rooms/' + code + '/live', socket => {
    socket.send(JSON.stringify({ type: 'state', room: {
      code, version: 2, snapshot: result.state, seats: 2, events: [{ version: 2, actor: 1, label: result.label, voided: false }],
    } }));
  });
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'Reanimation Protocols' });
  await expect(dialog.getByRole('status')).toContainText('Fleshcraft · моделей: 5');
  await expect(dialog.getByRole('button', { name: 'Wracks · Fleshcraft', exact: true })).toBeVisible();
});
