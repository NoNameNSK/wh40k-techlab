import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { coherence, fitsZone, gridPositions, overlapsAt, replay, roster, validateTerrain } from '@techlab/protocol';

test('Кубики доступны для управления после смены модели', async ({ browser, baseURL }, info) => {
  const file = process.env.TECHLAB_SAVED_ARMIES;
  test.skip(!file || process.env.TECHLAB_ARMAGEDDON_TEST !== '1', 'Нужны сохранённые ростеры и конфигурация Armageddon');
  test.setTimeout(180000);
  const armies = (JSON.parse(await readFile(file!, 'utf8')) as unknown[]).map(value => roster.parse(value));
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ baseURL, viewport: { width: 1440, height: 1100 } })));
  const [a, b] = await Promise.all(contexts.map(context => context.newPage()));
  const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
  const expectFacing = (token: Locator, degrees: number) => expect.poll(() => token.evaluate(element => {
    const transform = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return Math.round(Math.atan2(transform.b, transform.a) * 180 / Math.PI);
  })).toBe(degrees);
  try {
    await a.goto('/');
    await click(a, 'Создать комнату');
    console.log('Комната Игрока:', await a.getByRole('heading', { name: /^Комната / }).textContent());
    await b.goto(await a.getByLabel('Ссылка для второго игрока').inputValue());
    await click(b, 'Присоединиться');
    for (const [index, page] of [a, b].entries()) {
      const disposition = index ? 'Reconnaissance' : 'Take and Hold';
      await page.getByLabel('Открыть JSON ростера', { exact: true }).setInputFiles({
        name: 'roster.json', mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ roster: armies[index], dispositions: [disposition] })),
      });
      await click(page, 'Подтвердить ростер');
      await expect(page.getByRole('radio', { name: disposition, exact: true })).toBeChecked();
    }
    await Promise.all([a, b].map(page => click(page, 'Подтвердить Force Disposition')));
    const layoutChoice = a.getByLabel('Раскладка');
    const options = layoutChoice.locator('option[value^="armageddon-"]');
    await expect(options).toHaveCount(3);
    const id = (await options.first().getAttribute('value'))!;
    await layoutChoice.selectOption(id);
    for (const page of [a, b]) await expect(page.getByLabel('Игровое поле').locator('.terrain-dense')).not.toHaveCount(0);
    await click(a, 'Ролл-офф за стороны');
    const chooser = (await a.getByText(/Сторону выбирает игрок/).innerText()).endsWith('1') ? a : b;
    await click(chooser, 'Выбрать защитника');
    for (const page of [a, b]) {
      const decision = page.getByRole('dialog', { name: 'Выберите Tactical или Fixed' });
      await expect(decision).toBeVisible();
      await decision.getByLabel('Вторичные миссии').selectOption('fixed');
      await expect(decision.getByRole('button', { name: 'Подтвердить скрытый выбор' })).toBeDisabled();
      const fixed = decision.getByRole('checkbox');
      await fixed.nth(0).check();
      await fixed.nth(1).check();
      await expect(decision.getByRole('button', { name: 'Подтвердить скрытый выбор' })).toBeEnabled();
      await decision.getByLabel('Вторичные миссии').selectOption('tactical');
    }
    await Promise.all([a, b].map(page => click(page, 'Подтвердить скрытый выбор')));
    for (const page of [a, b]) await expect(page.getByRole('button', { name: 'Подтвердить формирования', exact: true })).toBeVisible();
    await Promise.all([a, b].map(page => click(page, 'Подтвердить формирования')));
    for (const page of [a, b]) {
      await expect(page.getByText(/^Выставляет игрок /)).toBeVisible();
      await expect(page.getByText('Состояние изменилось. Проверьте обновление и повторите действие', { exact: true })).toHaveCount(0);
    }
    const player = chooser;
    const opponent = player === a ? b : a;
    const own = player.getByLabel('Модели вне поля').getByRole('button');
    await own.first().click();
    const panel=player.getByRole('region',{name:'Кубики выбранной модели'});
    await panel.getByRole('button',{name:'Добавить 2 D6'}).click();
    await panel.getByRole('button',{name:'Бросить',exact:true}).click();
    const remote=opponent.getByRole('region',{name:'Кубики соперника'});
    await expect(remote).toBeVisible();
    await own.nth(1).click();
    await expect(panel.getByText(/^Текущий бросок/)).toBeVisible();
    const rollColumn = (await panel.getByRole('button', { name: /^Бросить все/ }).boundingBox())!;
    const rerollColumn = (await panel.getByRole('button', { name: /^Перебросить все/ }).boundingBox())!;
    expect(rollColumn.y).toBeCloseTo(rerollColumn.y);
    expect(rollColumn.x + rollColumn.width).toBeLessThan(rerollColumn.x);
    await panel.getByRole('button',{name:/^Перебросить все/}).click();
    await expect(panel.getByRole('button',{name:/^Перебросить все/})).toBeDisabled();
    await panel.getByRole('button',{name:'Очистить'}).click();
    await expect(remote).toHaveCount(0);
    await expect(panel.getByRole('group',{name:'Корзины результатов'})).toHaveCount(0);
    await panel.getByRole('button',{name:'Добавить 3 D6'}).click();
    await panel.getByRole('button',{name:'Бросить',exact:true}).click();
    await expect(remote).toBeVisible();
    await expect(panel.getByText(/^Текущий бросок/)).toHaveCount(0);
    const buckets = panel.getByRole('group', { name: 'Корзины результатов' });
    const positions = await Promise.all([1, 2, 3, 4, 5, 6].map(face =>
      buckets.getByRole('button', { name: new RegExp('^Значение ' + face + ' ·') }).boundingBox()));
    expect(positions.slice(0, 3).map(box => box!.x)).toEqual(Array(3).fill(positions[0]!.x));
    expect(positions.slice(3).map(box => box!.x)).toEqual(Array(3).fill(positions[3]!.x));
    expect(positions[3]!.x).toBeGreaterThan(positions[0]!.x);
    expect(positions.map(box => box!.y).slice(0, 3)).toEqual(positions.map(box => box!.y).slice(3));
    const floating = player.getByRole('complementary', { name: 'Панель кубов' });
    const handle = floating.getByRole('button', { name: 'Переместить панель кубов' });
    async function verifyDiceClear() {
      await buckets.getByRole('button', { name: /^Значение 4 ·/ }).click();
      await expect(buckets.getByRole('button', { name: /^Значение 4 ·/ })).toHaveAttribute('aria-pressed', 'true');
    }
    await player.setViewportSize({ width: 650, height: 820 });
    await click(player, 'Моя армия');
    await click(player, 'Армия соперника');
    await expect(player.getByRole('complementary', { name: 'Моя армия' })).toBeVisible();
    await expect(player.getByRole('complementary', { name: 'Армия соперника' })).toBeVisible();
    await verifyDiceClear();
    const original = (await floating.boundingBox())!;
    const grip = (await handle.boundingBox())!;
    await player.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await player.mouse.down();
    await player.mouse.move(grip.x + grip.width / 2 - 90, grip.y + grip.height / 2 - 70, { steps: 6 });
    await player.mouse.up();
    expect((await floating.boundingBox())!.x).toBeCloseTo(original.x - 90);
    expect((await floating.boundingBox())!.y).toBeCloseTo(original.y - 70);
    await floating.getByRole('button', { name: 'Свернуть', exact: true }).click();
    await expect(buckets).toBeHidden();
    await floating.getByRole('button', { name: 'Развернуть', exact: true }).click();
    await expect(buckets).toBeVisible();
    await player.setViewportSize({ width: 900, height: 820 });
    await click(player, 'Показать профиль');
    await expect(player.getByRole('complementary', { name: 'Показать профиль' })).toBeVisible();
    await verifyDiceClear();
    await player.screenshot({path:info.outputPath('buckets-after-model-switch.png'),fullPage:true});
    console.log('Переброс и очистка прошлого пула работают после смены модели; второму игроку виден новый бросок.');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
