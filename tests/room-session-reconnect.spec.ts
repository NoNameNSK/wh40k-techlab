import { expect, test } from '@playwright/test';

test('a stale room cookie returns to the lobby without opening a socket', async ({ page }) => {
  let sockets = 0;
  page.on('websocket', () => sockets++);
  await page.addInitScript(() => localStorage.setItem('techlab-session', JSON.stringify({ code: 'ABCDEF1234', seat: 1 })));
  await page.goto('/');
  await expect(page.locator('.lobby-menu')).toBeVisible();
  await expect(page.locator('main > [role=alert]')).toContainText('Сохранённая сессия комнаты недоступна');
  expect(await page.evaluate(() => localStorage.getItem('techlab-session'))).toBeNull();
  expect(sockets).toBe(0);
});

test('a temporary outage keeps the room and retries the connection', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Играть против человека' }).click();
  await expect(page.locator('.room-connection').first()).toHaveText('На связи');
  const session = await page.evaluate(() => localStorage.getItem('techlab-session'));
  let probes = 0;
  await page.route('**/api/rooms/*/layouts', route => {
    if (route.request().method() === 'HEAD' && ++probes === 1) return route.fulfill({ status: 503 });
    return route.continue();
  });
  await page.reload();
  await expect(page.locator('.room-connection').first()).toHaveText('На связи', { timeout: 10000 });
  expect(probes).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => localStorage.getItem('techlab-session'))).toBe(session);
});
