import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { coherence, fitsZone, gridPositions, overlapsAt, replay, roster, validateTerrain } from '@techlab/protocol';

test('Контур отличает допустимое выставление от запрещённого', async ({ browser, baseURL }, info) => {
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
      const phase = page.getByRole('status', { name: 'Состояние развёртывания' });
      await expect(phase.getByRole('heading', { name: 'Развёртывание' })).toBeVisible();
      await expect(phase.getByText(/^Выставляет игрок /)).toBeVisible();
      await expect(page.getByText('Состояние изменилось. Проверьте обновление и повторите действие', { exact: true })).toHaveCount(0);
    }
    const owner = (await a.getByText(/^Выставляет игрок /).textContent())?.includes('игрок 1') ? a : b;
    await owner.setViewportSize({width:900,height:900});
    const phase = owner.getByRole('status', { name: 'Состояние развёртывания' });
    await expect(phase.getByText(/^Выберите модель или весь отряд/)).toBeVisible();
    await expect.poll(async () => {
      const box = await phase.boundingBox();
      return box ? Math.abs(box.x + box.width / 2 - 450) : Infinity;
    }).toBeLessThan(2);
    expect((await phase.boundingBox())!.y).toBeLessThan(30);
    const field = owner.getByLabel('Игровое поле');
    const ownArmy = owner.getByRole('button', { name: 'Моя армия', exact: true });
    const opposingArmy = owner.getByRole('button', { name: 'Армия соперника', exact: true });
    const ownButton = (await ownArmy.boundingBox())!;
    const opposingButton = (await opposingArmy.boundingBox())!;
    expect(ownButton.x).toBeLessThan(12);
    expect(900 - opposingButton.x - opposingButton.width).toBeLessThan(12);
    const fieldBefore = await field.boundingBox();
    await ownArmy.click();
    await expect(owner.getByRole('complementary', { name: 'Моя армия' })).toBeVisible();
    await opposingArmy.click();
    await expect(owner.getByRole('complementary', { name: 'Армия соперника' })).toBeVisible();
    await expect(owner.getByRole('complementary', { name: 'Моя армия' })).toBeVisible();
    await owner.setViewportSize({ width: 650, height: 900 });
    const ownPanel = (await owner.getByRole('complementary', { name: 'Моя армия' }).boundingBox())!;
    const opposingPanel = (await owner.getByRole('complementary', { name: 'Армия соперника' }).boundingBox())!;
    expect(ownPanel.x + ownPanel.width).toBeLessThan(opposingPanel.x);
    await owner.setViewportSize({ width: 900, height: 900 });
    await ownArmy.click();
    await expect(owner.getByRole('complementary', { name: 'Моя армия' })).toBeHidden();
    await expect(owner.getByRole('complementary', { name: 'Армия соперника' })).toBeVisible();
    await owner.keyboard.press('Escape');
    await expect(opposingArmy).toBeFocused();
    expect(await field.boundingBox()).toEqual(fieldBefore);
    const left = owner.locator('.deployment-card-rail.side-1');
    const right = owner.locator('.deployment-card-rail.side-2');
    await expect(left.locator('.deployment-unit-card').first()).toBeVisible();
    await expect(right.locator('.deployment-unit-card').first()).toBeVisible();
    const [leftBounds, fieldBounds, rightBounds] = await Promise.all([left.boundingBox(), field.boundingBox(), right.boundingBox()]);
    expect(leftBounds!.x + leftBounds!.width).toBeLessThan(fieldBounds!.x);
    expect(rightBounds!.x).toBeGreaterThan(fieldBounds!.x + fieldBounds!.width);
    const href = (await owner.getByRole('link',{name:'Скачать повтор'}).getAttribute('href'))!;
    const snapshot = replay.parse(await (await owner.request.get(href)).json()).events.at(-1)!.after;
    const current = snapshot.setup!.deployment!.next;
    const chosen = snapshot.models!.find(model=> model.owner === current && model.wounds>0)!;
    await owner.getByLabel('Модели вне поля').getByRole('button',{name:new RegExp(' '+chosen.id+'$')}).click();
    const layout=snapshot.layout!;
    const zones = layout.zones!;
    const [ownZone,enemyZone] = current===snapshot.setup!.defender ? [zones.defender,zones.attacker] : [zones.attacker,zones.defender];
    const points=Array.from({length:110},(_,x)=>Array.from({length:78},(_,y)=>({x:2.5+x*.5,y:2.5+y*.5}))).flat();
    const clearance = { ...chosen, width: chosen.width + 5, length: chosen.length + 5 };
    const candidate = (zone: typeof ownZone) => points.find(p=>fitsZone(clearance,p,0,zone) && !validateTerrain(layout,clearance,p,0,[]).length)!;
    const legal=candidate(ownZone);
    const rejected=candidate(enemyZone);
    expect(legal && rejected).toBeTruthy();
    const bounds=(await field.boundingBox())!;
    const relative=(p:{x:number;y:number})=>({x:p.x/60*bounds.width,y:p.y/44*bounds.height});
    const preview=field.locator('.deployment-preview').first();
    await field.hover({position:relative(legal)});
    await expect(preview).toBeVisible();
    await field.hover({position:relative(rejected)});
    await expect(preview).toHaveClass(/placement-invalid/);
    await expect(field.getByText(/зоны развёртывания/i)).toBeVisible();
    await owner.screenshot({path:info.outputPath('invalid-opponent-zone-preview.png')});
    await field.click({position:relative(rejected)});
    await expect(field.locator('[data-board-model="'+chosen.id+'"]')).toHaveCount(0);
    await expect(owner.getByRole('alert').filter({hasText:/зоны развёртывания/})).toHaveCount(0);
    await field.hover({position:relative(legal)});
    await expect(preview).not.toHaveClass(/placement-invalid/);
    await field.click({position:relative(legal)});
    await expect(field.locator('[data-board-model="'+chosen.id+'"]')).toBeVisible();
    await owner.screenshot({path:info.outputPath('valid-placement-after-rejection.png')});
    console.log('Запрещённый контур красный и без отправки; допустимая постановка прошла:',chosen.id,legal,rejected);
    await click(owner, 'Журнал партии');
    const entries = owner.getByRole('list', { name: 'События партии' }).getByRole('listitem');
    const versions = (await entries.allTextContents()).map(text => Number(/^№([0-9]+)/.exec(text)?.[1]));
    expect(versions.every(Number.isInteger)).toBe(true);
    expect(versions.length).toBeGreaterThan(1);
    expect(versions).toEqual([...versions].sort((left, right) => right - left));
    await entries.first().getByRole('button', { name: 'Откатить до №' + versions[0] }).click();
    await expect(field.locator('[data-board-model="' + chosen.id + '"]')).toHaveCount(0);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
