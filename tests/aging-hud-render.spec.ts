import { expect, test } from '@playwright/test';

// Run against a local Vite server: see docs/aging-skirmish-improvements.md.
test('панель атаки, раздельные OC и закрепление, подсказка движения', async ({ page }) => {
  test.skip(!process.env.TECHLAB_HUD_FIXTURE, 'Требуется локальный Vite fixture, без подключения к PostgreSQL');
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/hud-check/');
  const board = page.getByLabel('Игровое поле');
  await expect(board.getByRole('img', { name: /Центр.*игрок 1 — 2.*игрок 2 — 2.*Спорная.*Закреплена/ })).toBeVisible();
  await expect(board.getByRole('img', { name: /Удалённая цель.*Пустая/ })).toBeVisible();
  await expect(page.locator('[data-movement-issue-model="1-0-0-0"]')).toHaveText('За пределами движения');
  await expect(page.getByLabel('Лимит движения')).toContainText('остаток 0.0″');
  await page.getByRole('button', { name: 'Измерения' }).click();
  await page.getByLabel('Фактура стола').check();
  await expect(board).toHaveClass(/hud-measure.*board-painted/);
  await page.getByRole('button', { name: 'Открыть атаку' }).click();
  const dialog = page.getByRole('dialog', { name: 'Стрельба' });
  await expect(dialog.getByLabel('Участники атаки')).toContainText('Гвардия');
  await expect(dialog.getByLabel('Участники атаки')).toContainText('Дозор · моделей: 1');
  await expect(dialog.getByLabel('Участники атаки')).toContainText('Прогноз недоступен');
  await dialog.getByRole('button', { name: 'Участники на карте' }).click();
  await expect(board.locator('[data-attack-participant=attacker]')).toHaveCount(1);
  await expect(board.locator('[data-attack-participant=target]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Открыть подтверждение' }).click();
  await dialog.getByRole('button', { name: 'Подтвердить', exact: true }).click();
  await expect(page.locator('[data-action]')).toHaveText('approve');
  await expect(board.locator('[data-attack-participant]')).toHaveCount(0);
  await page.setViewportSize({ width: 430, height: 800 });
  await expect(board.getByRole('img', { name: /Центр.*Спорная/ })).toBeVisible();
});
