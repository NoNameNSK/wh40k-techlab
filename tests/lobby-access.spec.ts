import { expect, test } from '@playwright/test';
import { initial } from '@techlab/protocol';

const code = 'ABCDE12345';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/commander', route => route.fulfill({ json: { enabled: false } }));
  await page.route('**/api/local-codex/enabled', route => route.fulfill({ json: { enabled: false } }));
});

test('an invitation is actionable on a tablet and readable with large text', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/#join=' + code);
  const input = page.getByLabel('Код комнаты');
  await expect(input).toHaveValue(code);
  await expect.soft(page.getByRole('button', { name: 'Присоединиться' })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addStyleTag({ content: 'html { font-size: 32px !important }' });
  expect(await input.evaluate(el => el.scrollWidth <= el.clientWidth && el.clientWidth > 200)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('join submits once, reports network failure inline and permits retry', async ({ page }) => {
  let requests = 0;
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/join', async route => {
    requests++;
    await held;
    await route.abort();
  });
  await page.goto('/');
  const input = page.getByLabel('Код комнаты');
  await input.fill(page.url() + '#join=' + code);
  await input.press('Enter');
  await input.press('Enter');
  await expect.soft(page.locator('.lobby-join button')).toBeDisabled();
  release();
  await expect(page.getByRole('alert').first()).toBeVisible();
  expect.soft(requests).toBe(1);
  await expect(page.locator('[role=alert]')).toHaveCount(1);
  await expect(page.getByRole('alert')).toContainText('соединение');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(code);
  await input.press('Enter');
  await expect.poll(() => requests).toBe(2);
});

test('failed Codex check leaves the human game accessible', async ({ page }) => {
  await page.route('**/api/local-codex/enabled', route => route.abort());
  await page.goto('/');
  await expect(page.getByText(/проверить доступность режима Codex/)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Играть против человека' }).click({ trial: true });
});

test('Ctrl-wheel belongs to the browser outside the map', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.game-lobby')).toBeVisible();
  expect(await page.locator('h1').evaluate(el => el.dispatchEvent(
    new WheelEvent('wheel', { ctrlKey: true, deltaY: 100, bubbles: true, cancelable: true })
  ))).toBe(true);
});

test('creating a room shows progress and separates journal and download on return', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/create', async route => {
    await held;
    await route.fulfill({ json: { code, seat: 1 } });
  });
  await page.route('**/api/rooms/**', route => route.fulfill({ json: route.request().url().endsWith('/layouts') ? [] : {} }));
  await page.routeWebSocket('**/live', socket => socket.send(JSON.stringify({
    type: 'state', room: { code, version: 1, seats: 1, events: [], snapshot: initial },
  })));
  await page.goto('/');
  await page.getByRole('button', { name: 'Играть против человека' }).click();
  await expect.soft(page.getByText('Создаём комнату…')).toBeDisabled();
  release();
  await expect(page.getByText('На связи')).toBeVisible();
  await page.reload();
  const journal = await page.getByRole('button', { name: 'Журнал партии' }).boundingBox();
  const link = await page.getByRole('link', { name: 'Скачать повтор' }).boundingBox();
  expect(Math.max(link!.x - journal!.x - journal!.width, link!.y - journal!.y - journal!.height)).toBeGreaterThan(3);
});
