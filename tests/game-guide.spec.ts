import { expect, test, type Page } from '@playwright/test';
import { initial, type Roster } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { mockRoomSettings } from './room-settings';

async function openGuide(page: Page) {
  await page.locator('main > header').getByRole('button', { name: 'Инструкция' }).click();
  const guide = page.getByRole('dialog', { name: 'Инструкция' });
  await expect(guide).toBeVisible();
  return guide;
}

test('guide searches across chapters and keeps the lobby invitation intact', async ({ page }) => {
  await page.goto('/#join=ABCDE12345');
  const guide = await openGuide(page);
  const search = guide.getByRole('textbox');
  await search.fill('ctrl+z');
  await expect(guide.locator('kbd', { hasText: 'Ctrl + Z' })).toBeVisible();
  await guide.getByRole('region').getByRole('button', { name: /Горячие клавиши/ }).click();
  await expect(search).toHaveValue('');
  await expect(guide.getByRole('region')).toBeFocused();
  await search.fill('xyz123');
  await expect(guide.getByRole('status')).toContainText('Совпадений нет');
  await guide.getByRole('button', { name: 'Очистить поиск' }).click();
  await guide.getByRole('navigation').getByText('Горячие клавиши').click();
  await expect(guide.locator('kbd', { hasText: 'Delete' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await expect(page.getByRole('button', { name: 'Инструкция' })).toBeFocused();
  await expect(page.getByLabel('Код комнаты')).toHaveValue('ABCDE12345');
});

test('guide in a connected match keeps game shortcuts away from window listeners', async ({ page }) => {
  const code = 'ABCDE12345';
  const roster: Roster = [{ name: 'Squad', models: [{ name: 'Trooper', count: 1, movement: 6, wounds: 2,
    oc: 1, keywords: ['INFANTRY'], footprint: { shape: 'round', diameter: 32 } }] }];
  const mine = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const state = applyAction(mine, [], 2, { type: 'setRoster', roster }).state;
  const models = state.models!.map((model, i) => ({ ...model, position: { x: 20 + i * 20, y: 20 } }));
  await page.addInitScript(code => localStorage.setItem('techlab-session', JSON.stringify({ code, seat: 1 })), code);
  await mockRoomSettings(page, code);
  await page.routeWebSocket('**/api/rooms/' + code + '/live', socket => {
    socket.send(JSON.stringify({ type: 'state', room: {
      code, version: 1, seats: 2, events: [], snapshot: { ...state, models, phase: 1, active: 1, firstPlayer: 1 },
    } }));
  });
  await page.goto('/');
  const connected = page.getByText('На связи', { exact: true });
  await expect(connected).toBeVisible();
  const model = page.locator('[data-board-model="' + models[0].id + '"]');
  await model.click();
  await expect(model).toHaveAttribute('aria-pressed', 'true');
  const guide = await openGuide(page);
  await page.evaluate(() => window.addEventListener('keydown', e => document.body.dataset.lastKey = e.key));
  await guide.getByRole('navigation').getByText('Карта и измерения').click();
  for (const key of ['q', 'Delete', 'Control+z', 'Escape']) await page.keyboard.press(key);
  await expect(guide).toBeHidden();
  expect(await page.evaluate(() => document.body.dataset.lastKey)).toBeUndefined();
  await expect(connected).toBeVisible();
  await expect(model).toHaveAttribute('aria-pressed', 'true');
  await openGuide(page);
  await expect(guide.getByRole('heading', { name: 'Карта и измерения' })).toBeVisible();
});

test('all chapters fit the narrow spectator screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#watch=new');
  await expect(page.getByText('Свои ростеры', { exact: true })).toBeVisible();
  const guide = await openGuide(page);
  const select = guide.getByRole('combobox');
  for (const title of await select.locator('option').allTextContents()) {
    await select.selectOption({ label: title });
    await expect(guide.getByRole('heading', { name: title })).toBeVisible();
    expect(await guide.evaluate(dialog => [dialog, ...dialog.querySelectorAll('div')]
      .every(el => el.scrollWidth <= el.clientWidth + 1)), title).toBeTruthy();
  }
  await guide.getByRole('button', { name: 'Закрыть инструкцию' }).click();
  await expect(page).toHaveURL(/#watch=new$/);
});
