import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { coherence, fitsZone, gridPositions, overlapsAt, replay, roster, validateTerrain } from '@techlab/protocol';

test('Выбор модели не закрывает легальную точку поля на узком экране', async ({ browser, baseURL }, info) => {
  const file = process.env.TECHLAB_SAVED_ARMIES;
  test.skip(!file || process.env.TECHLAB_ARMAGEDDON_TEST !== '1', 'Нужны сохранённые ростеры и конфигурация Armageddon');
  test.setTimeout(180000);
  const armies = (JSON.parse(await readFile(file!, 'utf8')) as unknown[]).map(value => roster.parse(value));
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ baseURL, viewport: { width: 1440, height: 1100 } })));
  const [a, b] = await Promise.all(contexts.map(context => context.newPage()));
  const placeCommands: unknown[] = [];
  for (const page of [a,b]) page.on('websocket', socket => socket.on('framesent', ({payload}) => {
    try {
      const packet = JSON.parse(payload.toString());
      if (packet.action?.type === 'placeModel') placeCommands.push(packet.action);
    } catch {}
  }));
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
    await owner.setViewportSize({width:900,height:900});
    const href = (await owner.getByRole('link',{name:'Скачать повтор'}).getAttribute('href'))!;
    const exported = replay.parse(await (await owner.request.get(href)).json());
    const snapshot = exported.events.at(-1)!.after;
    const current = snapshot.setup!.deployment!.next;
    const chosen = snapshot.models!.find(model=> model.owner === current && model.wounds>0)!;
    await owner.getByLabel('Модели вне поля').getByRole('button',{name:new RegExp(' '+chosen.id+'$')}).click();
    const profile=owner.getByRole('region',{name:'Профиль модели'});
    const trigger=owner.getByRole('button',{name:'Показать профиль',exact:true});
    await expect(profile).toHaveCount(0);
    await trigger.click();
    await expect(profile).toBeVisible();
    await field.scrollIntoViewIfNeeded();
    await owner.mouse.wheel(0,230);
    await expect.poll(()=>field.evaluate(e=>e.getBoundingClientRect().top)).toBeLessThan(180);
    const board=(await field.boundingBox())!;
    const panel=(await profile.boundingBox())!;
    const layout=snapshot.layout!;
    const zone = current===snapshot.setup!.defender ? layout.zones!.defender : layout.zones!.attacker;
    const points=Array.from({length:112},(_,x)=>Array.from({length:82},(_,y)=>({x:2+x*.5,y:2+y*.5}))).flat();
    const point=points.find(p=>{
      const x=board.x+p.x/60*board.width, y=board.y+p.y/44*board.height;
      const clearance = { ...chosen, width: chosen.width + 6, length: chosen.length + 6 };
      return x>panel.x+12 && x<panel.x+panel.width-12 && y>panel.y+12 && y<panel.y+panel.height-12 &&
        fitsZone(clearance,p,0,zone) && !validateTerrain(layout,clearance,p,0,[]).length;
    });
    expect(point).toBeDefined();
    const x=board.x+point!.x/60*board.width, y=board.y+point!.y/44*board.height;
    const hit=await owner.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('.model-datasheet'),{x,y});
    expect(hit).toBeTruthy();
    await profile.getByRole('button',{name:'Закрыть профиль'}).click();
    await expect(profile).toHaveCount(0);
    const currentBoard=(await field.boundingBox())!;
    const screen = { x: currentBoard.x + point!.x/60*currentBoard.width, y: currentBoard.y + point!.y/44*currentBoard.height };
    await owner.mouse.move(screen.x,screen.y);
    await expect(field.locator('.deployment-preview').first()).toBeVisible();
    await owner.mouse.click(screen.x,screen.y);
    console.log('Планируемая точка:',point,'отправлено:',placeCommands);
    const piece=field.locator('[data-board-model="'+chosen.id+'"]');
    await expect(piece).toBeVisible();
    await owner.screenshot({path:info.outputPath('profile-narrow-placement.png')});
    await owner.setViewportSize({width:1440,height:900});
    if (await piece.getAttribute('aria-pressed') === 'true') await piece.click();
    await piece.click();
    await expect(profile).toBeVisible();
    console.log('Узкая карта позволяет поставить',chosen.id,'в прежней перекрытой точке',point,'; широкий экран сохраняет автооткрытие.');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
