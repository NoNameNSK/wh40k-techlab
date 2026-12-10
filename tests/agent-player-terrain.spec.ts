import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { coherence, fitsZone, gridPositions, overlapsAt, replay, roster, validateTerrain } from '@techlab/protocol';

test('Скрытые настройки террейна раскрываются без смещения карты', async ({ browser, baseURL }, info) => {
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
    for (const [index,page] of [a,b].entries()) {
      const board=page.getByLabel('Игровое поле');
      const documentTop=()=>board.evaluate(node=>node.getBoundingClientRect().y+window.scrollY);
      const before=await documentTop();
      const options=page.getByText('Террейн и высоты',{exact:true});
      await expect(options).toBeVisible();
      const buttons=page.getByRole('button',{name:'Предложить высоту',exact:true});
      await expect(buttons).toHaveCount(0);
      await options.click();
      await expect(buttons.first()).toBeVisible();
      console.log('Игрок',index+1,'необязательных форм:',await buttons.count());
      expect(await documentTop()).toBeCloseTo(before,0);
      await options.click();
      await expect(buttons).toHaveCount(0);
      expect(await documentTop()).toBeCloseTo(before,0);
      await board.scrollIntoViewIfNeeded();
      await page.screenshot({path:info.outputPath('terrain-collapsed-'+index+'.png')});
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
