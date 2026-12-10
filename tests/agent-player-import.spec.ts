import { expect, test } from '@playwright/test';
import type { Roster } from '@techlab/protocol';

test('Игрок проверяет два исходных кода YellowScribe в браузере', async ({ browser, baseURL }, info) => {
  test.skip(process.env.TECHLAB_ARMAGEDDON_TEST !== '1', 'Требуется игровой сервер');
  test.setTimeout(45000);
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })));
  const [a, b] = await Promise.all(contexts.map(context => context.newPage()));
  try {
    await a.goto('/');
    await a.getByRole('button', { name: 'Создать комнату' }).click();
    await b.goto(await a.getByLabel('Ссылка для второго игрока').inputValue());
    await b.getByRole('button', { name: 'Присоединиться', exact: true }).click();
    for (const [index, page] of [a, b].entries()) {
      await page.getByLabel('Код YellowScribe').fill(index === 0 ? '5b200dad' : 'a2c658f2');
      const result = page.waitForResponse(response => response.url().endsWith('/roster-preview'));
      await page.getByRole('button', { name: 'Загрузить ростер', exact: true }).click();
      const response = await result;
      const payload = await response.json() as { roster?: Roster; error?: string };
      const weapons = payload.roster?.flatMap(unit => unit.models.flatMap(model => model.weapons ?? [])).length;
      console.log('Импорт для игрока', index + 1, 'статус', response.status(), 'оружия', weapons, 'ошибка', payload.error);
      await expect(response.ok() ? page.getByRole('button', { name: 'Подтвердить ростер' }) :
        page.getByText(payload.error ?? 'Ошибка импорта', { exact: true })).toBeVisible();
      await page.screenshot({ path: info.outputPath('yellowscribe-player-' + (index + 1) + '.png') });
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
