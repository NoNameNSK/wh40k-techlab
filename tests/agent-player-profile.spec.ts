import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { coherence, fitsZone, gridPositions, overlapsAt, replay, roster, validateTerrain } from '@techlab/protocol';

test('Профиль и журнал сохраняют контекст карты на широком и узком экране', async ({ browser, baseURL }, info) => {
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
    const owner = (await a.getByText(/^Выставляет игрок /).textContent())?.includes('игрок 1') ? a : b;
    const field = owner.getByLabel('Игровое поле');
    const firstModel = owner.getByLabel('Модели вне поля').getByRole('button').first();
    const location = () => field.evaluate(node=>({ y:node.getBoundingClientRect().y + window.scrollY, width:node.getBoundingClientRect().width, top:node.getBoundingClientRect().y, scroll:window.scrollY }));
    for (const width of [1440,900]) {
      await owner.setViewportSize({width,height:900});
      await field.scrollIntoViewIfNeeded();
      const before=await location();
      await firstModel.click();
      const profile=owner.getByRole('region',{name:'Профиль модели'});
      if (width <= 930) await owner.getByRole('button',{name:'Показать профиль',exact:true}).click();
      await expect(profile).toBeVisible();
      await field.hover({position:{x:Math.round(before.width*.45),y:Math.round(before.width*.3)}});
      await expect(field.locator('.deployment-preview').first()).toBeVisible();
      const open=await location();
      const profileBounds=await profile.boundingBox();
      expect(profileBounds!.y).toBeGreaterThanOrEqual(0);
      expect(profileBounds!.y + profileBounds!.height).toBeLessThanOrEqual(900);
      await profile.getByRole('button',{name:'Закрыть профиль'}).click();
      await expect(profile).toHaveCount(0);
      await field.hover({position:{x:Math.round(before.width*.45),y:Math.round(before.width*.3)}});
      await expect(field.locator('.deployment-preview').first()).toBeVisible();
      await expect(firstModel).toHaveAttribute('aria-pressed','true');
      const closed=await location();
      const reopen=owner.getByRole('button',{name:'Показать профиль',exact:true});
      await reopen.scrollIntoViewIfNeeded();
      const beforeReopen=await location();
      await reopen.click();
      await expect(profile).toBeVisible();
      const reopened=await location();
      expect(reopened).toEqual(beforeReopen);
      await profile.getByRole('button',{name:'Закрыть профиль'}).click();
      const army=owner.locator('.roster-column.own-roster').getByText('Правила армии',{exact:true});
      await army.click();
      const rules=await location();
      await army.click();
      const summary=owner.getByRole('button',{name:'Журнал партии',exact:true});
      await summary.scrollIntoViewIfNeeded();
      const beforeJournal=await location();
      await summary.click();
      const drawer=owner.getByRole('complementary',{name:'Журнал партии',exact:true});
      await expect(drawer).toBeVisible();
      const journal=await location();
      expect(journal).toEqual(beforeJournal);
      await owner.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(summary).toBeFocused();
      expect(await location()).toEqual(beforeJournal);
      console.log('Панели',width,JSON.stringify({before,open,closed,beforeReopen,reopened,profileBounds,rules,beforeJournal,journal}));
      await field.scrollIntoViewIfNeeded();
      await owner.screenshot({path:info.outputPath('panel-geometry-'+width+'.png')});
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
