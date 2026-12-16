import { expect, test, type Page } from '@playwright/test';
import { normalizeRoster } from '../apps/server/roster.ts';

test('сохраняет количество моделей и пропуски профиля при разборе YellowScribe', () => {
  const parsed = normalizeRoster({
    order: ['squad'],
    armyData: { squad: { name: 'Test Squad', keywords: ['INFANTRY'],
      models: { models: { main: { name: 'Test Model', number: 3 } }, totalNumberOfModels: 3 },
      modelProfiles: { 'Test Model': { m: '6"', w: '2', oc: '1' } },
    } },
  });
  expect(parsed[0].models[0]).toMatchObject({ count: 3, movement: 6, wounds: 2, oc: 1, footprint: null });
});

test('два одноимённых отряда сохраняют свои профили и стоимость при импорте JSON', async ({ request }) => {
  const created = await request.post('/api/create');
  expect(created.ok()).toBeTruthy();
  const { code } = await created.json();
  const mixedSquad = (points: number) => ({ name: 'Mixed patrol', points, keywords: ['INFANTRY'],
    models: { models: {
      gunner: { name: 'Trooper', number: 2, profileID: 'mobile', base: { shape: 'round', w: 32, h: 32 } },
      turret: { name: 'Turret', number: 1, profileID: 'static', keywords: ['FORTIFICATION'],
        base: { shape: 'oval', w: 50, h: 75 } },
    }, totalNumberOfModels: 3 },
    modelProfiles: { mobile: { m: '6"', w: '2', oc: '1' }, static: { m: '-', w: '4', oc: '–' } },
  });
  const response = await request.post('/api/rooms/' + code + '/roster-file', { data: {
    edition: '11e', order: ['second', 'first'], units: { first: mixedSquad(150), second: mixedSquad(160) },
  } });
  expect(response.ok()).toBeTruthy();
  const { roster } = await response.json();
  expect(roster.map((u: { points: number }) => u.points)).toEqual([160, 150]);
  expect(roster[0].models).toMatchObject([
    { name: 'Trooper', movement: 6, oc: 1, count: 2, keywords: ['INFANTRY'] },
    { name: 'Turret', movement: 0, oc: 0, count: 1, keywords: ['FORTIFICATION'],
      footprint: { shape: 'oval', width: 50, length: 75 } },
  ]);
});

async function enterRoster(page: Page, name: string, faction?: string) {
  if (process.env.TECHLAB_IMPORT_TEST === '1') {
    await page.getByLabel('Код YellowScribe').fill(name === 'Разведчик' ? '11aa0001' : '11aa0002');
    await page.getByRole('button', { name: 'Загрузить ростер' }).click();
    await expect(page.getByLabel('Модель', { exact: true })).toHaveValue(name);
    await expect(page.getByLabel('Движение, ″')).toHaveValue('6');
    await expect(page.getByLabel('Диаметр, мм')).toHaveValue('32');
    await page.getByRole('button', { name: 'Подтвердить ростер' }).click();
    await expect(page.getByLabel('Мой ростер')).toBeVisible();
    return;
  }
  await page.getByRole('button', { name: 'Ввести вручную' }).click();
  await page.getByRole('button', { name: 'Добавить отряд' }).click();
  await page.getByLabel('Название отряда').fill('Патруль');
  await page.getByRole('button', { name: 'Добавить профиль' }).click();
  await page.getByLabel('Модель', { exact: true }).fill(name);
  if (faction) await page.getByLabel('Ключевые слова').fill(faction);
  await page.getByLabel('Движение, ″').fill('6');
  await page.getByLabel('Раны', { exact: true }).fill('2');
  await page.getByLabel('OC', { exact: true }).fill('1');
  await page.getByLabel('Контур').selectOption('round');
  await page.getByLabel('Диаметр, мм').fill('32');
  await page.getByRole('button', { name: 'Подтвердить ростер' }).click();
  if (faction) {
    await page.getByRole('checkbox', { name: 'Invasion Fleet', exact: true }).check();
    await page.getByRole('button', { name: 'Сохранить детачменты' }).click();
  }
  await expect(page.getByLabel('Мой ростер')).toBeVisible();
}

test('размеры неизвестного корпуса можно заполнить после импорта файла', async ({ page, playwright, baseURL }) => {
  test.setTimeout(90000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Создать комнату' }).click();
  const heading = page.getByRole('heading', { name: /^Комната [A-F0-9]{10}$/ });
  await expect(heading).toBeVisible();
  const code = (await heading.innerText()).split(' ')[1];
  const second = await playwright.request.newContext({ baseURL });
  try {
    expect((await second.post('/api/join', { data: { code } })).ok()).toBeTruthy();
    const name = 'Kratos';
    const source = { units: { bunker: { name, models: { models: { bunker: { name, number: 1 } } },
      modelProfiles: { [name]: { m: '-', w: 10, oc: 0 } } } } };
    await page.getByLabel('Открыть JSON ростера', { exact: true }).setInputFiles({
      name: 'army.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(source)),
    });
    await expect(page.getByLabel('Контур')).toHaveValue('hull', { timeout: 70000 });
    const width = page.getByLabel('Ширина, мм');
    const length = page.getByLabel('Длина, мм');
    await expect(width).toHaveValue('');
    await expect(length).toHaveValue('');
    await width.fill('105');
    await length.fill('145');
    await page.getByRole('button', { name: 'Подтвердить ростер' }).click();
    await expect(page.getByLabel('Мой ростер')).toBeVisible();
    const response = await second.get(`/api/rooms/${code}/replay`);
    expect(response.ok()).toBeTruthy();
    const { events } = await response.json();
    expect(events.at(-1).after.models[0]).toMatchObject({ name, shape: 'hull', width: 105, length: 145 });
  } finally {
    await second.dispose();
  }
});

test('синхронизирует ростеры, развёртывание, раны, очки и завершение', async ({ browser, baseURL }) => {
  test.setTimeout(90000);
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  try {
    const a = await first.newPage();
    const b = await second.newPage();
    await a.goto('/');
    await a.getByRole('button', { name: 'Создать комнату' }).click();
    const heading = a.getByRole('heading', { name: /^Комната [A-F0-9]{10}$/ });
    await expect(heading).toBeVisible();
    await b.goto('/');
    await b.getByLabel('Код комнаты').fill((await heading.innerText()).split(' ')[1]);
    await b.getByRole('button', { name: 'Присоединиться' }).click();

    await enterRoster(a, 'Разведчик');
    await enterRoster(b, 'Страж');
    const download = a.waitForEvent('download');
    await a.getByRole('button', { name: 'Скачать свой ростер' }).click();
    await a.getByText('Импорт ростера', { exact: true }).click();
    await a.getByLabel('Открыть JSON ростера', { exact: true }).setInputFiles((await (await download).path())!);
    await expect(a.getByLabel('Модель', { exact: true }).filter({ visible: true }).first()).toHaveValue('Разведчик');
    await a.getByRole('button', { name: 'Подтвердить ростер' }).click();
    const configured = process.env.TECHLAB_CONFIGURED_TEST === '1';
    if (configured) {
      await a.getByRole('radio', { name: 'Take and Hold' }).check();
      await a.getByRole('button', { name: 'Подтвердить Force Disposition' }).click();
      await expect(b.getByText('Подтвердили 1/2')).toBeVisible();
      await expect(b.getByText(/Основные миссии · игрок 1/)).toHaveCount(0);
      const roomCode = (await heading.innerText()).split(' ')[1];
      const document = await second.request.get('/api/rooms/' + roomCode + '/replay');
      expect(await document.text()).not.toContain('privateDispositions');
      await b.getByRole('radio', { name: 'Reconnaissance' }).check();
      await b.getByRole('button', { name: 'Подтвердить Force Disposition' }).click();
      await expect(a.getByText(/Основные миссии · игрок 1: Удержание/)).toBeVisible();
      await a.getByLabel('Раскладка').selectOption('test-board');
      await expect(b.getByLabel('Раскладка')).toHaveValue('test-board');
      const heightLabel = 'Руины без замера · высота, ″';
      await a.getByLabel(heightLabel).fill('2');
      await a.getByLabel(heightLabel).press('Enter');
      await expect(b.getByText('Руины без замера · предложенная высота 2″')).toBeVisible();
      await expect(b.getByLabel(heightLabel)).toBeVisible();
      await b.getByRole('button', { name: 'Подтвердить', exact: true }).click();
      await expect(a.getByLabel(heightLabel)).toHaveCount(0);
      await expect(b.getByLabel(heightLabel)).toHaveCount(0);
      const measured = await second.request.get(`/api/rooms/${roomCode}/replay`);
      expect(measured.ok()).toBeTruthy();
      const { events } = await measured.json();
      expect(events.at(-1).after.layout.terrain).toContainEqual(expect.objectContaining({ name: 'Руины без замера', height: 2 }));
      const proposal = events.at(-2).version;
      await expect(a.getByLabel('События партии')).toBeHidden();
      await a.getByText('Журнал партии', { exact: true }).click();
      await b.getByText('Журнал партии', { exact: true }).click();
      await a.getByRole('button', { name: `Откатить до №${proposal}`, exact: true }).click();
      await expect(b.getByText(new RegExp('Игрок 1 · откат к событию ' + proposal))).toBeVisible();
      await expect(a.getByLabel(heightLabel)).toBeVisible();
      await expect(b.getByLabel(heightLabel)).toBeVisible();
      const reverted = await second.request.get(`/api/rooms/${roomCode}/replay`);
      expect(reverted.ok()).toBeTruthy();
      const replay = await reverted.json();
      expect(replay.events).toContainEqual(expect.objectContaining({ version: events.at(-1).version, voided: true }));
      expect(replay.events.at(-1).after.layout.terrain).toContainEqual(expect.objectContaining({ name: 'Руины без замера', height: null }));
      const platformLabel = 'Руины без замера · площадка 1 · уточнить высоту, ″';
      await expect(a.getByLabel(platformLabel)).toBeHidden();
      await a.getByText('Террейн и высоты', { exact: true }).click();
      await b.getByText('Террейн и высоты', { exact: true }).click();
      await expect(a.getByLabel(platformLabel)).toHaveValue('3');
      await a.getByLabel(platformLabel).fill('4');
      await a.getByLabel(platformLabel).press('Enter');
      await expect(b.getByText('Руины без замера · площадка 1 · предложенная высота 4″')).toBeVisible();
      await b.getByRole('button', { name: 'Подтвердить', exact: true }).click();
      await expect(a.getByLabel(platformLabel)).toHaveCount(0);
      await expect(b.getByLabel(platformLabel)).toHaveCount(0);
      const platformReplay = await second.request.get(`/api/rooms/${roomCode}/replay`);
      expect(platformReplay.ok()).toBeTruthy();
      const afterApproval = (await platformReplay.json()).events.at(-1).after.layout.terrain[1];
      expect(afterApproval.height).toBeNull();
      expect(afterApproval.platforms[0].height).toBe(4);
      expect(afterApproval.platforms[0].estimated).toBeUndefined();
      const wallNotice = b.getByText(/Проверка маршрута использует приблизительные высоты стен/);
      await expect(wallNotice).toContainText('Стена · секция 1');
      const wallBottom = 'Стена · стена 1 · нижняя отметка, ″';
      const wallTop = 'Стена · стена 1 · уточнить высоту, ″';
      await a.getByLabel(wallBottom).fill('0');
      await a.getByLabel(wallTop).fill('3.25');
      await a.getByLabel(wallTop).press('Enter');
      await expect(b.getByRole('dialog', { name: 'Высота террейна' }))
        .toContainText(/стена 1, нижняя отметка 0″.*предложенная высота 3\.25″/i);
      await b.getByRole('button', { name: 'Подтвердить', exact: true }).click();
      await expect(a.getByLabel(wallTop)).toHaveCount(0);
      await expect(b.getByLabel(wallTop)).toHaveCount(0);
      await expect(wallNotice).toHaveCount(0);
      const wallReplay = await second.request.get(`/api/rooms/${roomCode}/replay`);
      expect(wallReplay.ok()).toBeTruthy();
      const measuredWall = (await wallReplay.json()).events;
      const section = measuredWall.at(-1).after.layout.terrain[0].solids[0];
      expect(section).toMatchObject({ bottom: 0, top: 3.25 });
      expect(section.estimated).toBeUndefined();
      const wallProposal = measuredWall.at(-2).version;
      await a.getByRole('button', { name: 'Откатить до №' + wallProposal, exact: true }).click();
      await expect(b.getByText(new RegExp('Игрок 1 · откат к событию ' + wallProposal))).toBeVisible();
      await expect(a.getByLabel(wallTop)).toHaveValue('3');
      await expect(b.getByLabel(wallTop)).toHaveValue('3');
      await expect(wallNotice).toContainText('Стена · секция 1');
      const restoredWall = await second.request.get('/api/rooms/' + roomCode + '/replay');
      expect(restoredWall.ok()).toBeTruthy();
      const history = (await restoredWall.json()).events;
      expect(history).toContainEqual(expect.objectContaining({ version: measuredWall.at(-1).version, voided: true }));
      expect(history.at(-1).after.layout.terrain[0].solids[0]).toMatchObject({ bottom: 0, top: 3, estimated: true });
      await expect(a.getByRole('button', { name: 'Подтвердить скрытый выбор' })).toHaveCount(0);
    }
    await a.getByRole('button', { name: 'Ролл-офф за стороны' }).click();
    const choice = a.getByText(/Сторону выбирает игрок/);
    await expect(choice).toBeVisible();
    const winner = (await choice.innerText()).endsWith('1') ? a : b;
    await winner.getByRole('button', { name: 'Выбрать защитника' }).click();
    if (configured) {
      await a.getByRole('button', { name: 'Подтвердить скрытый выбор' }).click();
      await expect(b.getByText('Подтвердили 1/2')).toBeVisible();
      await expect(b.getByRole('button', { name: 'Подтвердить формирования' })).toHaveCount(0);
      const roomCode = (await heading.innerText()).split(' ')[1];
      expect(await (await second.request.get('/api/rooms/' + roomCode + '/replay')).text()).not.toContain('privateChoices');
      await b.getByRole('button', { name: 'Подтвердить скрытый выбор' }).click();
      await expect(a.getByLabel('Счёт на столе').getByText('Игрок 1 · Удержание')).toBeVisible();
      await a.getByRole('button', { name: 'Подтвердить формирования' }).click();
      await expect(b.getByText('Подтвердили 1/2')).toBeVisible();
      await b.getByRole('button', { name: 'Подтвердить формирования' }).click();
      const ordered = winner === a ? [[a, 1], [b, 2]] as const : [[b, 2], [a, 1]] as const;
      for (const [index, [page, seat]] of ordered.entries()) {
        await expect(page.getByText('Выставляет игрок ' + seat)).toBeVisible();
        await page.getByLabel('Модели вне поля').getByRole('button', { name: new RegExp(seat + '-0-0-0$') }).click();
        const field = page.getByLabel('Игровое поле');
        const bounds = await field.boundingBox();
        await field.click({ position: { x: bounds!.width * (index ? 5 / 6 : 1 / 6), y: bounds!.height / 2 } });
        await page.getByRole('button', { name: 'Завершить выставление отряда' }).click();
      }
      await expect(a.getByText('Выставление завершено')).toBeVisible();
      const attacker = winner === a ? b : a;
      await expect(winner.getByRole('button', { name: 'Пропустить передислокацию' })).toHaveCount(0);
      await expect(attacker.getByRole('button', { name: 'Подтвердить расстановку' })).toHaveCount(0);
      await attacker.getByRole('button', { name: 'Пропустить передислокацию' }).click();
      await winner.getByRole('button', { name: 'Пропустить передислокацию' }).click();
    } else {
      await a.getByLabel('Модели вне поля').getByRole('button', { name: /1-0-0-0$/ }).click();
      await a.getByLabel('Игровое поле').click();
    }
    await expect(b.getByRole('button', { name: 'Разведчик 1-0-0-0' })).toBeVisible();
    await a.getByRole('button', { name: 'Увеличить масштаб' }).click();
    await expect(a.getByRole('button', { name: 'Сбросить масштаб' })).toHaveText('125%');
    await expect(b.getByRole('button', { name: 'Сбросить масштаб' })).toHaveText('100%');
    await a.getByRole('button', { name: 'Сбросить масштаб' }).click();
    if (await a.locator('.strategy-options').count()) await a.locator('.strategy-options summary').click();
    await a.locator('.map-action-panel summary').first().click();
    await a.getByRole('button', { name: 'Измерения', exact: true }).click();
    await expect(a.getByRole('button', { name: 'Измерения', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await a.getByLabel('Фактура стола').check();
    await expect(a.getByLabel('Игровое поле')).toHaveClass(/hud-measure.*board-painted/);
    await expect(b.getByLabel('Игровое поле')).not.toHaveClass(/board-painted/);
    await a.locator('.map-action-panel summary').first().click();
    if (await a.locator('.strategy-options').count()) await a.locator('.strategy-options summary').click();
    if (configured) {
      for (const page of [a, b]) {
        const level = page.getByLabel('Уровень поля');
        await expect(level.locator('option[value="4"]')).toHaveCount(1);
        await expect(level.locator('option[value="3"]')).toHaveCount(0);
      }
    }
    await a.getByRole('button', { name: 'Подтвердить расстановку' }).click();
    await expect(b.getByText('Расстановка подтверждена игроком 1', { exact: false })).toBeVisible();
    await b.getByRole('button', { name: 'Подтвердить расстановку' }).click();
    await expect(a.getByText(/Первый ход · игрок/)).toBeVisible();
    if (configured) {
      await expect(a.getByRole('img', { name: /OC: игрок 1.*игрок 2/ }).first()).toBeVisible();
      await expect(a.getByText(/^Задача (alpha|beta|gamma|delta)$/)).toHaveCount(0);
      const lead = (await a.getByText(/Первый ход · игрок/).innerText()).endsWith('1') ? a : b;
      const follower = lead === a ? b : a;
      await expect(follower.getByRole('button', { name: 'Пропустить предбоевое действие' })).toHaveCount(0);
      await lead.getByLabel('Выполненное действие').fill('Предбоевое перемещение завершено');
      await lead.getByRole('button', { name: 'Записать и передать очередь' }).click();
      await follower.getByRole('button', { name: 'Пропустить предбоевое действие' }).click();
      await lead.getByRole('button', { name: 'Пропустить предбоевое действие' }).click();
      await expect(a.getByRole('heading', { name: 'Командная фаза' })).toBeVisible();
      await expect(a.getByText(/^Задача (alpha|beta|gamma|delta)$/)).toHaveCount(2);
    }
    await a.getByRole('button', { name: 'Управление счётом', exact: true }).click();
    await b.getByRole('button', { name: 'Управление счётом', exact: true }).click();
    await a.getByLabel('Количество D6').fill('3');
    await a.getByRole('button', { name: 'Бросить D6' }).click();
    const dice = b.getByLabel('Последний бросок').locator('.die');
    await expect(dice).toHaveText([/^[1-6]$/, /^[1-6]$/, /^[1-6]$/]);
    await expect(a.getByLabel('Последний бросок').locator('.die')).toHaveText(await dice.allTextContents());
    for (const page of [a, b]) await page.getByRole('button', { name: 'Закрыть счёт', exact: true }).click();
    async function nextPhase() {
      const actor = (await a.locator('.room-turn-panel p').innerText()).endsWith('1') ? a : b;
      const other = actor === a ? b : a;
      await actor.getByRole('button', { name: 'Завершить фазу' }).click();
      await actor.getByRole('button', { name: 'Подтвердить', exact: true }).click();
      await expect(other.getByText('Подтверждения 1/2')).toBeVisible();
      await other.getByRole('button', { name: 'Подтвердить', exact: true }).click();
      await expect(a.getByText(/^Подтверждения \d\/2$/)).toHaveCount(0);
    }
    for (let step = 0; step < 6; step++) {
      if ((await a.locator('.room-turn-panel h2').innerText()) === 'Фаза движения' &&
          (await a.locator('.room-turn-panel p').innerText()).endsWith('1')) break;
      await nextPhase();
    }
    await expect(a.locator('.room-turn-panel')).toContainText('Фаза движения');
    await expect(a.locator('.room-turn-panel')).toContainText('ход игрока 1');
    const token = a.getByRole('button', { name: 'Разведчик 1-0-0-0' });
    const remoteToken = b.getByRole('button', { name: 'Разведчик 1-0-0-0' });
    const initialPosition = await remoteToken.getAttribute('style');
    if (configured) {
      const enemy = a.getByRole('button', { name: 'Страж 2-0-0-0' });
      await a.getByRole('button', { name: 'Линейка' }).click();
      await token.click();
      await enemy.click();
      await expect(a.getByLabel('Замер линейкой')).toHaveText(/^3[89]\.\d{2}″$/);
      await expect(b.getByLabel('Замер линейкой')).toHaveCount(0);
      await expect(remoteToken).toHaveAttribute('style', initialPosition!);
      await a.getByRole('button', { name: 'Линейка' }).click();
      await expect(a.getByLabel('Замер линейкой')).toHaveCount(0);
    }
    await token.scrollIntoViewIfNeeded();
    if (configured) {
      const group = a.getByLabel('Перенести весь отряд');
      await group.check();
      await token.scrollIntoViewIfNeeded();
      const currentToken = (await token.boundingBox())!;
      const field = (await a.getByLabel('Игровое поле').boundingBox())!;
      await a.mouse.move(currentToken.x + currentToken.width / 2, currentToken.y + currentToken.height / 2);
      await a.mouse.down();
      await a.mouse.move(field.x + field.width * 29 / 60, field.y + field.height / 2, { steps: 5 });
      await a.mouse.up();
      await expect(a.getByRole('status').filter({ hasText: /Разведчик.*твёрдую секцию/ })).toBeVisible();
      await expect(remoteToken).toHaveAttribute('style', initialPosition!);
      await a.getByRole('button', { name: 'Отменить перемещение' }).click();
      await group.uncheck();
      await token.scrollIntoViewIfNeeded();
    }
    const board = a.getByLabel('Игровое поле');
    const originalWidth = (await board.boundingBox())!.width;
    await a.getByRole('button', { name: 'Увеличить масштаб поля' }).click();
    await expect(a.getByRole('button', { name: 'Сбросить масштаб поля' })).toHaveText('125%');
    await token.scrollIntoViewIfNeeded();
    const tokenBounds = (await token.boundingBox())!;
    const zoomedWidth = (await board.boundingBox())!.width;
    expect(zoomedWidth / originalWidth).toBeCloseTo(1.25, 1);
    const x = tokenBounds.x + tokenBounds.width / 2;
    const y = tokenBounds.y + tokenBounds.height / 2;
    await a.mouse.move(x, y);
    await a.mouse.down();
    await a.mouse.move(x + zoomedWidth / 30, y, { steps: 5 });
    await a.mouse.up();
    await expect(remoteToken).not.toHaveAttribute('style', initialPosition!);
    await expect(a.locator('.route-segment')).toHaveCount(0);
    await expect(token).toHaveAttribute('aria-pressed', 'false');
    await a.getByRole('button', { name: 'Сбросить масштаб поля' }).click();
    const boardBounds = (await board.boundingBox())!;
    const confirmedPosition = await remoteToken.getAttribute('style');
    await token.click();
    await a.getByRole('button', { name: 'Перестроить отряд' }).click();
    await token.scrollIntoViewIfNeeded();
    const reformBounds = (await token.boundingBox())!;
    await a.mouse.move(reformBounds.x + reformBounds.width / 2, reformBounds.y + reformBounds.height / 2);
    await a.mouse.down();
    await a.mouse.move(reformBounds.x + reformBounds.width / 2 - boardBounds.width / 30,
      reformBounds.y + reformBounds.height / 2, { steps: 5 });
    await a.mouse.up();
    await expect(remoteToken).toHaveAttribute('style', confirmedPosition!);
    await a.getByRole('button', { name: 'Применить перестроение' }).click();
    await expect(remoteToken).not.toHaveAttribute('style', confirmedPosition!);
    await expect(token).toHaveAttribute('aria-pressed', 'false');
    await token.click();
    const shock = a.getByLabel('Боевой шок отряда');
    await shock.click();
    await expect(shock).toBeChecked();
    await expect(remoteToken).toHaveAttribute('aria-description', 'Боевой шок, 0 OC');
    await expect(remoteToken).toHaveClass(/battle-shocked/);
    await shock.click();
    await expect(shock).not.toBeChecked();
    await expect(remoteToken).not.toHaveClass(/battle-shocked/);
    await a.getByRole('button', { name: '− рана' }).click();
    await expect(a.getByLabel('Осталось ран')).toHaveValue('1');
    await a.getByRole('button', { name: '− рана' }).click();
    await expect(b.getByRole('button', { name: 'Разведчик 1-0-0-0' })).toHaveCount(0);

    await a.getByRole('button', { name: 'Управление счётом', exact: true }).click();
    await a.getByRole('button', { name: 'Основная миссия +1 VP' }).click();
    await a.getByRole('button', { name: 'Записать VP' }).first().click();
    await expect(b.locator('.score-card.side-1').getByText('1 VP', { exact: true })).toBeVisible();
    const remoteScore = b.locator('.score-card.side-1');
    const cp = Number.parseInt(await remoteScore.getByText(/^\d+ CP$/).innerText(), 10);
    await a.getByRole('button', { name: '+1 CP', exact: true }).click();
    await expect(remoteScore.getByText((cp + 1) + ' CP', { exact: true })).toBeVisible();
    const undo = a.getByRole('button', { name: 'Откатить последнее действие', exact: true });
    await expect(undo).toHaveAttribute('title', /CP/);
    await a.getByRole('button', { name: 'Закрыть счёт', exact: true }).click();
    await undo.click();
    await expect(remoteScore.getByText(cp + ' CP', { exact: true })).toBeVisible();
    await expect(undo).toHaveAttribute('title', /VP/);
    const firstScore = a.locator('.score-card.side-1');
    await expect(firstScore.getByText('1 VP', { exact: true })).toBeVisible();
    await expect(firstScore.getByText(/1 основных/)).toBeVisible();

    if (process.env.TECHLAB_FULL_TEST === '1') {
      for (let phase = 0; phase < 50; phase++) {
        if (await a.getByText(/^Пятый раунд завершён/).isVisible() ||
            await a.getByText('Партия завершена · Завершено пять раундов', { exact: true }).isVisible()) break;
        await nextPhase();
      }
      if (configured) {
        await a.getByRole('button', { name: 'Начислить Battle Ready (+10 VP)' }).click();
        await expect(remoteScore.getByText(/Battle Ready: 10/)).toBeVisible();
        await a.getByRole('button', { name: 'Предложить итоговый счёт' }).click();
        await b.getByRole('button', { name: 'Подтвердить', exact: true }).click();
        await expect(a.getByText('Победил игрок 1')).toBeVisible();
      }
      await expect(a.getByText('Партия завершена · Завершено пять раундов')).toBeVisible();
      const download = a.waitForEvent('download');
      await a.getByRole('link', { name: 'Скачать повтор' }).click();
      expect((await download).suggestedFilename()).toMatch(/^techlab-.*\.json$/);
      return;
    }
    await a.getByRole('button', { name: 'Управление счётом', exact: true }).click();
    await a.getByLabel('Причина завершения').fill('По согласию игроков');
    await a.getByRole('button', { name: 'Предложить завершение' }).click();
    await b.getByRole('button', { name: 'Подтвердить', exact: true }).click();
    await expect(a.getByText('Партия завершена · По согласию игроков')).toBeVisible();
  } finally {
    await Promise.all([first.close(), second.close()]);
  }
});

test('Strategy · два игрока проходят пять раундов без миссий', async ({ browser, baseURL }) => {
  test.skip(process.env.TECHLAB_FULL_TEST !== '1' || !!process.env.TECHLAB_CONFIGURED_TEST, 'Нужен свободный стол');
  test.setTimeout(150000);
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ baseURL })));
  const pages = await Promise.all(contexts.map(c => c.newPage()));
  const [a, b] = pages;
  const errors: string[] = [];
  for (const page of pages) {
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
  }
  const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
  try {
    await a.goto('/');
    await a.screenshot({ path: 'test-results/strategy-lobby.png' });
    await click(a, 'Играть против человека');
    const code = (await a.getByRole('heading', { name: /^Комната [A-F0-9]{10}$/ }).innerText()).split(' ')[1];
    await b.goto('/');
    const invite = await a.locator('.room-invite').inputValue();
    expect(new URL(invite).hash).toBe('#join=' + code);
    const field = b.getByLabel('Код комнаты');
    await field.fill(invite);
    await expect(field).toHaveValue(code);
    await click(b, 'Присоединиться');
    await enterRoster(a, 'Разведчик', 'TYRANIDS');
    await enterRoster(b, 'Страж', 'TYRANIDS');
    await click(a, 'Ролл-офф за стороны');
    await expect(a.getByText(/^Выбор стороны/)).toBeVisible();
    const winner = (await a.getByText(/^Выбор стороны/).innerText()).endsWith('Я') ? a : b;
    await click(winner, 'Выбрать защитника');
    for (const [index, page] of pages.entries()) {
      await page.getByRole('dialog', { name: 'Подтвердите расстановку' }).getByRole('button', { name: 'Свернуть' }).click();
      await page.getByLabel('Модели вне поля').getByRole('button', { name: new RegExp((index + 1) + '-0-0-0$') }).click();
      const field = page.getByLabel('Игровое поле');
      const box = (await field.boundingBox())!;
      await field.click({ position: { x: box.width * (index ? .8 : .2), y: box.height / 2 } });
    }
    for (const page of pages) {
      await expect(page.getByLabel('Игровое поле').locator('[data-board-model]')).toHaveCount(2);
      await click(page, 'Открыть окно выбора');
      await click(page, 'Подтвердить расстановку');
    }
    // На свободном столе нет отдельного этапа расстановки по зонам.
    await expect(a.locator('.strategy-stage')).toBeVisible();
    for (const page of pages) {
      const choice = page.getByRole('button', { name: /^Swarming Instincts/ });
      await choice.click();
      await expect(choice).toHaveCount(0);
    }
    await a.screenshot({ path: 'test-results/strategy-live.png' });
    for (let i = 0; i < 50; i++) {
      await expect(a.locator('.room-turn-panel p')).toContainText('Раунд ' + (1 + Math.floor(i / 10)));
      const actor = (await a.locator('.room-turn-panel p').innerText()).includes('Мой ход') ? a : b;
      await click(actor, 'Завершить фазу');
      await click(actor, 'Подтвердить');
      await click(actor === a ? b : a, 'Подтвердить');
      if (i < 49) await expect(a.locator('.strategy-phases [aria-current]')).toHaveText(
        ['Командная фаза', 'Фаза движения', 'Фаза стрельбы', 'Фаза чарджа', 'Фаза боя'][(i + 1) % 5]);
    }
    for (const page of pages) {
      await expect(page.locator('.match-outcome')).toContainText('Завершено пять раундов');
      await expect(page.locator('.room-turn-panel')).toHaveCount(0);
    }
    const download = a.waitForEvent('download');
    await a.getByRole('link', { name: 'Сохранить повтор' }).click();
    const replay = await download;
    const viewer = await browser.newPage({ baseURL });
    contexts.push(viewer.context());
    viewer.setDefaultTimeout(7000);
    viewer.on('pageerror', e => errors.push(e.message));
    await viewer.goto('/');
    await viewer.getByLabel('Открыть файл повтора').setInputFiles((await replay.path())!);
    await click(viewer, 'К итогу');
    await expect(viewer.locator('.replay-result')).toContainText('Ничья');
    await expect(viewer.locator('.replay-map .model-token.side-1')).toHaveCSS('background-color', 'rgb(212, 165, 116)');
    await expect(viewer.locator('.replay-map .model-token.side-2')).toHaveCSS('background-color', 'rgb(131, 182, 216)');
    await viewer.screenshot({ path: 'test-results/strategy-replay.png' });
    await click(viewer, 'К началу');
    await expect(viewer.locator('.replay-event')).toContainText('Начало');
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
