import { expect, test, type Page } from '@playwright/test';
import { initial } from '@techlab/protocol';

async function controlRoom(page: Page, mode: 'practice' | 'codex' | 'human') {
  const code = 'ABCDE12345';
  await page.addInitScript(code => localStorage.setItem('techlab-session', JSON.stringify({ code, seat: 1 })), code);
  await page.route('**/api/rooms/**', route =>
    route.fulfill({ json: route.request().url().endsWith('/layouts') ? [] : {} }));
  let publish!: (thinking: boolean) => void;
  await page.routeWebSocket('**/api/rooms/' + code + '/live', socket => {
    let version = 0;
    publish = thinking => socket.send(JSON.stringify({ type: 'state', room: {
      code, version: ++version, seats: 2, events: [],
      practice: mode === 'practice' ? 'listhammer' : undefined,
      codexOpponent: mode === 'codex', codexWaiting: mode === 'codex' && thinking,
      snapshot: { ...initial, phase: 2, active: thinking ? 2 : 1, firstPlayer: 1 },
    } }));
    publish(true);
  });
  await page.goto('/');
  await expect(page.getByText('На связи', { exact: true })).toBeVisible();
  return publish;
}

for (const mode of ['practice', 'codex'] as const) {
  test('cyber fly lands, runs and leaves when control returns from ' + mode, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const publish = await controlRoom(page, mode);
    const fly = page.locator('.cyber-fly');
    await expect(fly).toBeVisible();
    await expect(fly).toHaveCSS('pointer-events', 'none');
    await expect(fly).toHaveAttribute('data-motion', 'run');
    const start = await fly.evaluate(node => node.style.transform);
    await expect.poll(() => fly.evaluate(node => node.style.transform)).not.toBe(start);
    publish(false);
    await expect(page.locator('.opponent-thinking')).toHaveCount(0);
    await expect(fly).toHaveAttribute('data-motion', 'depart');
    await expect(fly).toBeHidden();
    publish(true);
    await expect(fly).toBeVisible();
    publish(false);
    await expect(fly).toBeHidden();
  });
}

test('reduced motion keeps the thinking status without the moving fly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await controlRoom(page, 'practice');
  await expect(page.getByText('Бот думает…')).toBeVisible();
  await expect(page.locator('.cyber-fly')).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('.cyber-fly')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.cyber-fly')).toBeHidden();
});

test('the other player in a network game has no bot indicator', async ({ page }) => {
  await controlRoom(page, 'human');
  await expect(page.locator('.cyber-fly, .opponent-thinking')).toHaveCount(0);
});

test('the lobby shows the artwork and keeps the invitation code and controls on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route('**/api/local-codex/enabled', route => route.fulfill({ json: { enabled: true } }));
  await page.goto('/#join=ABCDE12345');
  await expect(page.locator('.game-lobby')).toHaveCSS('background-image', /cyberfly-cathedral/);
  await expect(page.getByLabel('Код комнаты')).toHaveValue('ABCDE12345');
  await expect(page.getByRole('button', { name: 'Играть против бота' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Играть против человека' })).toBeVisible();
  await page.getByText('Играть против локального Codex').click();
  await expect(page.getByText('Выбрать ростер соперника')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
