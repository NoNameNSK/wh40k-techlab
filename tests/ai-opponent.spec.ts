import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { access } from 'node:fs/promises';

test('practice room gives the second seat to the opponent', async ({ page }) => {
  await page.route('**/api/create', route => route.continue({ postData: { practice: 'knights' } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Играть против бота' }).click();
  await expect(page.getByText('Противник под управлением ИИ · Imperial Knights')).toBeVisible();
  await expect(page.getByText('Ожидаем второго игрока')).toHaveCount(0);
  const roster = fileURLToPath(new URL('../playtest/league/d2537efeae366d59b7.json', import.meta.url));
  await page.getByLabel('Открыть JSON ростера').setInputFiles(roster);
  await page.getByRole('button', { name: 'Подтвердить ростер' }).click();
  await expect(page.getByRole('dialog', { name: 'Выберите Force Disposition' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Take and Hold' })).toBeChecked();
  await expect(page.getByText('Подтвердили 1/2')).toBeVisible();
  await page.getByRole('button', { name: 'Подтвердить Force Disposition' }).click();
  const href = await page.getByRole('link', { name: 'Скачать повтор' }).getAttribute('href');
  const replay = await page.request.get(href!);
  expect(replay.ok()).toBeTruthy();
  const events = (await replay.json()).events;
  expect(events.some((event: { actor: number; label: string }) => event.actor === 2 && event.label.includes('ИИ'))).toBeTruthy();
});

test('review a completed automated match on the normal replay screen', async ({ page }) => {
  const replayOverride = process.env.TECHLAB_TEST_AI_REPLAY;
  const files = replayOverride ? [replayOverride] :
    ['staging-cover/24-replay.json.gz', 'review-followups/24-replay.json.gz', '01-replay.json']
      .map(name => fileURLToPath(new URL('../test-results-ai-opponent/' + name, import.meta.url)));
  const available = await Promise.all(files.map(file => access(file).then(() => true, () => false)));
  const replay = files.find((_, index) => available[index]);
  test.skip(!replay, 'Сначала создайте повтор через scripts/evaluate-ai.ts');
  await page.goto('/');
  await page.getByLabel('Открыть файл повтора').setInputFiles(replay!);
  await expect(page.getByRole('heading', { name: 'Повтор партии' })).toBeVisible();
  await page.getByRole('slider', { name: 'Событие повтора' }).press('End');
  const visibleAtEnd = await page.evaluate(() => {
    const inViewport = (selector: string) => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return !!rect && rect.top >= 0 && rect.bottom <= innerHeight + 1;
    };
    return document.documentElement.scrollHeight <= innerHeight + 1 &&
      inViewport('.replay-map .battlefield') && inViewport('.replay-controls') &&
      inViewport('.replay-scoring .table-scoreboard');
  });
  expect(visibleAtEnd).toBe(true);
  await expect(page.getByText(/Раунд 5/).first()).toBeVisible();
  await expect(page.getByText(/Подтверждено завершение|Партия завершена|Победил игрок|Ничья/).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Область стола' })).toBeVisible();
});

test('human Knights choose their oath before deploying against Tyranids', async ({ page }) => {
  await page.goto('/');
  await page.route('**/api/create', route => route.continue({ postData: { practice: 'tyranids' } }));
  await page.getByRole('button', { name: 'Играть против бота' }).click();
  const roster = fileURLToPath(new URL('../playtest/league/7a64cb97dbe0b1e660.json', import.meta.url));
  await page.getByLabel('Открыть JSON ростера').setInputFiles(roster);
  await page.getByRole('button', { name: 'Подтвердить ростер' }).click();
  await page.getByRole('button', { name: 'Подтвердить Force Disposition' }).click();
  const role = page.getByRole('dialog', { name: 'Выберите сторону' });
  const missions = page.getByRole('dialog', { name: 'Выберите Tactical или Fixed' });
  await expect(role.or(missions).first()).toBeVisible({ timeout: 12000 });
  if (await role.isVisible()) await role.getByRole('button', { name: 'Выбрать защитника' }).click();
  await missions.getByRole('button', { name: 'Подтвердить скрытый выбор' }).click();
  const oath = page.getByRole('dialog', { name: 'Клятва Code Chivalric' });
  await expect(oath).toBeVisible();
  await oath.getByRole('button', { name: 'Подтвердить клятву' }).click();
  await expect(page.getByRole('dialog', { name: 'Подтвердите формирования' })).toBeVisible();
  const replay = await page.request.get((await page.getByRole('link', { name: 'Скачать повтор' }).getAttribute('href'))!);
  const { events } = await replay.json();
  expect(events.at(-1).after.chivalricOaths[1]).toMatchObject({ deed: 'realm', quality: 'legacy' });
});
