import { expect, test } from '@playwright/test';
import { initial, type Roster } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

test('bot spectators follow both armies without a player session', async ({ page }) => {
  const code = 'B34A133D95';
  const roster: Roster = [{ name: 'Squad', models: [{ name: 'Trooper', count: 1, movement: 6,
    wounds: 2, oc: 1, keywords: ['INFANTRY'], footprint: { shape: 'round', diameter: 32 } }] }];
  const one = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const state = applyAction(one, [], 2, { type: 'setRoster', roster }).state;
  const playerRequests: string[] = [];
  await page.route('**/api/rooms/**', route => {
    playerRequests.push(route.request().url());
    return route.fulfill({ status: 401 });
  });
  let version = 18;
  await page.route('**/api/self-play/' + code, route => route.fulfill({ json: {
    code, version, seats: 2, events: [], status: 'running',
    snapshot: { ...state, armyFactions: { 1: 'Asuryani', 2: 'Death Guard' } },
  } }));
  await page.goto('/#watch=' + code);
  await expect(page.getByRole('heading', { name: 'Asuryani против Death Guard' })).toBeVisible();
  await expect(page.getByText('Матч ' + code + ' · событие 18')).toBeVisible();
  version++;
  await expect(page.getByText('Матч ' + code + ' · событие 19')).toBeVisible();
  expect(playerRequests).toEqual([]);
  await expect(page.getByText('Ошибка игры')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Скачать повтор' })).toHaveAttribute('href', '/api/self-play/' + code + '/replay');
});


test('YellowScribe assigns leaders on import and honours manual changes on both sides', async ({ page }) => {
  const model = { name: 'Trooper', count: 1, movement: 6, wounds: 2,
    oc: 1, keywords: ['INFANTRY'], footprint: { shape: 'round', diameter: 32 } };
  const code = '1234ABCDEF';
  await page.route('**/api/self-play/import', route => route.fulfill({ json: { roster: [
    { name: 'Guard', models: [{ ...model, count: 10 }] },
    { name: 'Guard', models: [{ ...model, count: 5 }] },
    { name: 'Captain', models: [{ ...model, rules: ['Leader'] }],
      attachmentTargets: { datasheets: ['Guard'], allKeywords: [] } },
  ] } }));
  await page.route('**/api/self-play', route => route.fulfill({ json: { code } }));
  await page.route('**/api/self-play/' + code, route => route.fulfill({ json: {
    code, version: 2, seats: 2, events: [], status: 'offline', snapshot: initial,
  } }));
  await page.goto('/#watch=new');
  await page.getByRole('button', { name: 'Свои ростеры' }).click();
  for (const side of [1, 2]) {
    await page.getByLabel('Код YellowScribe').fill('abcd1234');
    await page.getByRole('button', { name: 'Загрузить ростер', exact: true }).click();
    const choice = page.getByLabel('Присоединить Captain к отряду');
    await expect(choice).toHaveValue('0');
    if (side === 1) await choice.selectOption('1');
    await page.getByRole('button', { name: 'Подтвердить ростер' }).click();
  }
  const request = page.waitForRequest('**/api/self-play');
  await page.getByRole('button', { name: 'Запустить матч' }).click();
  const { rosters } = (await request).postDataJSON();
  expect(rosters[0].roster[2].attachedTo).toBe(1);
  expect(rosters[1].roster[2].attachedTo).toBe(0);
});

test('spectator keeps the board on a failed poll, recovers and still reports an engine stop', async ({ page }) => {
  const code = 'C5EA8BBF4A';
  let step = 0;
  await page.route('**/api/self-play/' + code, route => {
    step++;
    if (step === 2) return route.abort('failed');
    if (step === 3) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { code, version: 195 + step, seats: 2, events: [],
      status: step >= 5 ? 'error' : 'running', snapshot: initial } });
  });
  await page.goto('/#watch=' + code);
  const modal = page.getByRole('dialog', { name: 'Ошибка игры' });
  const previous = page.getByText('Матч ' + code + ' · событие 196');
  await expect(previous).toBeVisible();
  await expect.poll(() => step).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('status')).toContainText('Восстанавливаем связь');
  await expect(previous).toBeVisible();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText('Матч ' + code + ' · событие 199')).toBeVisible({ timeout: 8000 });
  await expect(page.getByText(/Восстанавливаем связь/)).toHaveCount(0);
  await expect(modal).toHaveCount(0);
  await expect(modal).toContainText('Движок остановил матч на событии 200');
});
