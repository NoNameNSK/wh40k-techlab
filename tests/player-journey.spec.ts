import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { baseDistance, roster, type Snapshot } from '@techlab/protocol';

test('два игрока проходят пять раундов через интерфейс и открывают скачанный повтор', async ({ browser, baseURL }) => {
  const files = process.env.TECHLAB_SAVED_ARMIES;
  test.skip(!files || process.env.TECHLAB_CONFIGURED_TEST !== '1', 'Нужны сохранённые ростеры и тестовый пак');
  test.setTimeout(120000);
  const saved: unknown[] = JSON.parse(await readFile(files!, 'utf8'));
  const armies = saved.map(army => roster.parse(army));
  const hunter = armies[0].find(unit => unit.name === 'The Red Terror')!.models[0];
  hunter.rules = [...new Set([...(hunter.rules ?? []), 'Subterranean Hunter', 'Deep Strike'])];
  if (process.env.TECHLAB_LIVE_REFERENCE === '1') {
    const tyrannofex = armies[0].find(unit => unit.name === 'Tyrannofex')!.models[0];
    tyrannofex.weapons = [{ name: 'Stinger salvoes', range: 24, attacks: 8, hit: 3,
      strength: 5, ap: 0, damage: 1, count: 1, keywords: [] }];
    tyrannofex.unresolvedWeapons = ['Acid spray'];
  }
  const leaderIndex = armies[0].findIndex(unit => unit.name === 'Hive Tyrant');
  const guardIndex = armies[0].findIndex(unit => unit.name === 'Tyrant Guard');
  const deployedArmies = [armies[0].flatMap((unit, index) => index === leaderIndex ? [] : [index === guardIndex
    ? { ...unit, models: [...unit.models, ...armies[0][leaderIndex].models] } : unit]), armies[1]];
  const contexts = await Promise.all([browser.newContext({ baseURL, viewport: { width: 1440, height: 1100 } }),
    browser.newContext({ baseURL, viewport: { width: 1440, height: 1100 } })]);
  const pages = await Promise.all(contexts.map(context => context.newPage()));
  const [a, b] = pages;
  const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
  const errors: string[] = [];
  for (const page of pages) page.on('pageerror', error => errors.push(error.message));
  try {
    await a.goto('/');
    await click(a, 'Создать комнату');
    await b.goto(await a.getByLabel('Ссылка для второго игрока').inputValue());
    await click(b, 'Присоединиться');
    for (const [index, page] of pages.entries()) {
      const dispositions = index ? ['Reconnaissance'] : ['Take and Hold', 'Reconnaissance', 'Priority Assets'];
      await page.getByLabel('Открыть JSON ростера', { exact: true }).setInputFiles({
        name: 'roster.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
          roster: armies[index], dispositions, detachments: index ? ["Slaanesh's Chosen"] : ['Synaptic Nexus'],
        })),
      });
      if (!index) await page.getByLabel('Присоединить Hive Tyrant к отряду', { exact: true }).selectOption(String(guardIndex));
      await click(page, 'Подтвердить ростер');
      await expect(page.getByLabel('Мой ростер')).toBeVisible();
      await expect(page.getByLabel('Игровое поле')).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Командная фаза', exact: true })).toHaveCount(0);
      await expect(page.getByRole('group', { name: 'Force Disposition', exact: true }).getByRole('radio'))
        .toHaveCount(dispositions.length);
      if (index) await expect(page.getByRole('radio', { name: 'Reconnaissance' })).toBeChecked();
      else await page.getByRole('radio', { name: 'Take and Hold' }).check();
      await click(page, 'Подтвердить Force Disposition');
    }
    await a.getByLabel('Раскладка').selectOption('test-board');
    await expect(a.getByLabel('Игровое поле')).toBeVisible();
    const left = a.getByRole('complementary', { name: 'Ростер игрока 1' });
    const right = a.getByRole('complementary', { name: 'Ростер игрока 2' });
    const table = a.getByLabel('Игровое поле');
    const collapseDecision = a.getByRole('dialog').getByRole('button', { name: 'Свернуть', exact: true });
    if (await collapseDecision.isVisible()) await collapseDecision.click();
    await click(a, 'Моя армия');
    await expect(left.locator('.army-unit-card').filter({ hasText: 'Лидер / поддержка · Hive Tyrant' })).toHaveCount(1);
    await expect(left.getByRole('button', { name: /^Hive Tyrant/ })).toHaveCount(0);
    const scores = a.getByLabel('Счёт на столе');
    const [fieldBounds, scoreBounds] = await Promise.all([table.boundingBox(), scores.boundingBox()]);
    expect(scoreBounds!.y).toBeLessThan(fieldBounds!.y);
    const unitCard = left.locator('.army-unit-card').first();
    await unitCard.hover();
    await expect(left.getByRole('tooltip')).toContainText('OC');
    await left.getByText('Правила армии', { exact: true }).hover();
    await expect(left.getByRole('tooltip')).toHaveCount(0);
    await unitCard.focus();
    await expect(left.getByRole('tooltip')).toContainText('Sv');
    await unitCard.press('Escape');
    await expect(left.getByRole('tooltip')).toHaveCount(0);
    if (process.env.TECHLAB_LIVE_REFERENCE === '1') {
      await click(a, 'Моя армия');
      await left.getByText('Правила армии', { exact: true }).click();
      await expect(left.getByRole('button', { name: 'Synapse', exact: true })).toBeVisible({ timeout: 25000 });
      await expect(left.getByText('Invasion Fleet', { exact: true })).toHaveCount(0);
      await left.getByText('Стратагемы', { exact: true }).click();
      await left.getByText('Основные', { exact: true }).click();
      await expect(left.getByRole('button', { name: /Command Re-roll/ })).toBeVisible();
      await left.getByText('Стратагемы', { exact: true }).click();
      await click(a, 'Закрыть реестр');
      await click(a, 'Армия соперника');
      await right.getByText('Правила армии', { exact: true }).click();
      await expect(right.getByRole('link', { name: 'Thrill Seekers', exact: true })).toBeVisible({ timeout: 25000 });
      await right.getByText('Стратагемы', { exact: true }).click();
      await right.getByText('Emperor’s Children · детачменты', { exact: true }).click();
      await expect(right.getByText('Frenzied Host', { exact: true })).toHaveCount(0);
      await right.getByText('Slaanesh’s Chosen', { exact: true }).last().click();
      await expect(right.getByRole('link', { name: /Devoted Duellists/ })).toBeVisible();
      await right.getByText('Стратагемы', { exact: true }).click();
      await right.getByText('Правила армии', { exact: true }).click();
      await click(a, 'Закрыть реестр');
      await click(a, 'Моя армия');
      await unitCard.hover();
      await expect(left.getByRole('tooltip').locator('dl div').filter({ hasText: /^T8$/ })).toBeVisible();
      await expect(left.getByRole('tooltip').locator('dl div').filter({ hasText: /^Ld8\+$/ })).toBeVisible();
      await expect(left.getByRole('tooltip')).toContainText('Swallow Whole');
      await a.screenshot({ path: test.info().outputPath('rules-and-stats.png') });
      await left.getByText('Правила армии', { exact: true }).click();
      await click(a, 'Закрыть реестр');
    }
    await expect(a.getByRole('heading', { name: 'Командная фаза', exact: true })).toHaveCount(0);
    await click(a, 'Ролл-офф за стороны');
    const defender = (await a.getByText(/Сторону выбирает игрок/).innerText()).endsWith('1') ? 0 : 1;
    await click(pages[defender], 'Выбрать защитника');
    for (const page of pages) await click(page, 'Подтвердить скрытый выбор');
    const formations = a.locator('form').filter({ has: a.getByRole('heading', { name: 'Скрытые формирования' }) });
    const fieldZone = formations.getByRole('group', { name: 'На развёртывание' });
    const reserveZone = formations.getByRole('group', { name: 'Резервы' });
    const tokenName = (await fieldZone.getByRole('button').first().innerText()).trim().replace(/\s+/g, ' ');
    await fieldZone.getByRole('button').first().dragTo(reserveZone);
    await expect(reserveZone.getByRole('button', { name: tokenName })).toBeVisible();
    await reserveZone.getByRole('button', { name: tokenName }).dragTo(fieldZone);
    await expect(reserveZone.locator('.tray-token')).toHaveCount(0);
    for (const page of pages) await click(page, 'Подтвердить формирования');
    const plans = deployedArmies.map((army, index) => {
      let x = 0.5;
      let y = 4;
      let row = 0;
      return army.flatMap((unit, unitIndex) => {
        if (unit.models.every(model => model.keywords.some(word => word.toUpperCase() === 'DEDICATED TRANSPORT'))) return [];
        const count = unit.models.reduce((sum, model) => sum + model.count, 0);
        const columns = Math.ceil(Math.sqrt(count));
        const max = (dimension: 'width' | 'length') => Math.max(...unit.models.map(model => {
          const base = model.footprint!;
          return (base.shape === 'round' ? base.diameter : base[dimension]) / 25.4;
        }));
        const width = (max('width') + 0.15) * columns;
        const height = (max('length') + 0.15) * Math.ceil(count / columns);
        if (x + width > 19.5) { x = 0.5; y += row + 0.4; row = 0; }
        const position = { x: (index === defender ? 0 : 40) + x + max('width') / 2, y: y + max('length') / 2 };
        x += width + 0.4;
        row = Math.max(row, height);
        return [{ id: (index + 1) + '-' + unitIndex + '-0-0', count, position }];
      });
    });
    let countPlaced = 0;
    let checkedGrid = false;
    let checkedSelection = false;
    while (plans.some(plan => plan.length)) {
      const next = Number((await a.getByText(/^Выставляет игрок /).innerText()).at(-1)) - 1;
      const index = next;
      const { id, count, position } = plans[index].shift()!;
      const page = pages[index];
      const trayToken = page.getByLabel('Модели вне поля').getByRole('button', { name: new RegExp(' ' + id + '$') });
      await trayToken.click();
      const grid = page.getByRole('button', { name: 'Расставить отряд сеткой', exact: true });
      if (count > 1 && await grid.getAttribute('aria-pressed') !== 'true') await grid.click();
      if (count > 1) await page.getByLabel('Моделей в ряду').fill(String(Math.ceil(Math.sqrt(count))));
      const board = page.getByLabel('Игровое поле');
      const bounds = (await board.boundingBox())!;
      if (countPlaced === 0) {
        await board.hover({ position: { x: bounds.width * position.x / 60, y: bounds.height * position.y / 44 } });
        const aim = board.locator('.deployment-preview').first();
        await expect(aim).toBeVisible();
        const leftPercent = await aim.evaluate(element => Number.parseFloat((element as HTMLElement).style.left));
        expect(leftPercent).toBeCloseTo(position.x / 60 * 100, 0);
        await expect(board.locator('[data-board-model]')).toHaveCount(0);
        await page.getByRole('group', { name: 'Масштаб поля', exact: true }).hover();
        await expect(aim).toHaveCount(0);
      }
      if (count > 1 && !checkedGrid) {
        await board.hover({ position: { x: bounds.width * position.x / 60, y: bounds.height * position.y / 44 } });
        await expect(board.locator('.deployment-preview')).toHaveCount(count);
        await board.click({ position: { x: bounds.width * 0.5, y: bounds.height * 0.25 } });
        await expect(page.getByRole('alert')).toBeVisible();
        await expect(board.locator('.model-token')).toHaveCount(countPlaced);
        checkedGrid = true;
      }
      const targetPosition = { x: bounds.width * position.x / 60, y: bounds.height * position.y / 44 };
      if (count === 1) await trayToken.dragTo(board, { targetPosition });
      else if (!checkedSelection) {
        const label = (await trayToken.getAttribute('aria-label'))!.split(' · ')[0];
        await page.getByRole('button', { name: 'Выставить весь отряд · ' + label, exact: true }).first()
          .dragTo(board, { targetPosition });
      }
      else await board.click({ position: targetPosition });
      countPlaced += count;
      await expect(board.locator('.model-token')).toHaveCount(countPlaced);
      await expect(a.getByLabel('Игровое поле').locator('.model-token')).toHaveCount(countPlaced);
      if (count > 1 && !checkedSelection) {
        checkedSelection = true;
        await expect(page.getByRole('button', { name: 'Выделение рамкой', exact: true })).toHaveCount(0);
        const pieces = board.getByRole('button', { name: new RegExp(' ' + id.split('-').slice(0, 2).join('-') + '-') });
        const first = pieces.nth(0);
        const second = pieces.nth(1);
        await first.scrollIntoViewIfNeeded();
        const [one, two] = await Promise.all([first.boundingBox(), second.boundingBox()]);
        const centers = [one!, two!].map(box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }));
        // Start between rows so the pointer lands on the board surface.
        const start = { x: Math.min(...centers.map(point => point.x)) - one!.width / 2 - 2,
          y: Math.min(...centers.map(point => point.y)) - one!.height / 2 - 2 };
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(Math.max(...centers.map(point => point.x)) + 2,
          Math.max(...centers.map(point => point.y)) + 2, { steps: 6 });
        await expect(board.locator('.selection-box')).toBeVisible();
        await page.mouse.up();
        await expect(board.locator('button.is-marked')).toHaveCount(2);
        await first.hover();
        await page.keyboard.press('e');
        await expect(board.locator('[data-draft-model]')).toHaveCount(2);
        const ghost = board.locator('[data-draft-model="' + id + '"]');
        await expect(ghost).toHaveAttribute('style', /rotate\(3deg\)/);
        await first.hover();
        await page.mouse.down();
        await page.keyboard.press('q');
        await page.mouse.up();
        await expect(ghost).toHaveAttribute('style', /rotate\(0deg\)/);
        const empty = (await board.boundingBox())!;
        await board.click({ position: { x: empty.width * .5, y: empty.height * .1 } });
        await expect(board.locator('[data-draft-model]')).toHaveCount(0);
        await expect(board.locator('.is-marked')).toHaveCount(0);
      }
      const previousEvents = await a.locator('.journal li').count();
      if (countPlaced === count) {
        await page.reload();
        const finish = page.getByRole('button', { name: 'Завершить выставление отряда', exact: true });
        await expect(finish).toBeVisible();
        expect((await finish.boundingBox())!.y).toBeLessThan((await board.boundingBox())!.y);
      }
      await click(page, 'Завершить выставление отряда');
      await expect(a.locator('.journal li')).toHaveCount(previousEvents + 1);
    }
    for (const index of [1 - defender, defender]) await click(pages[index], 'Пропустить передислокацию');
    for (const page of pages) await click(page, 'Подтвердить расстановку');
    const lead = (await a.getByText(/Первый ход · игрок/).innerText()).endsWith('1') ? 0 : 1;
    await click(pages[lead], 'Пропустить предбоевое действие');
    await click(pages[1 - lead], 'Пропустить предбоевое действие');
    for (const page of pages) await click(page, 'Управление счётом');
    await pages[lead].getByLabel('Количество D6').fill('5');
    await click(pages[lead], 'Бросить D6');
    await expect(pages[1 - lead].locator('.die')).toHaveCount(5);
    for (const page of pages) await click(page, 'Закрыть счёт');
    const advance = async (index: number) => {
      await click(pages[index], 'Завершить фазу');
      await expect(pages[index].getByText('Подтверждения 0/2')).toBeVisible();
      await click(pages[index], 'Подтвердить');
      await expect(pages[1 - index].getByText('Подтверждения 1/2')).toBeVisible();
      await click(pages[1 - index], 'Подтвердить');
      for (const page of pages) await expect(page.getByText(/^Подтверждения \d\/2$/)).toHaveCount(0);
    };
    await advance(lead);
    const playing = pages[lead];
    const waitingPlayer = pages[1 - lead];
    const waitingProfile = waitingPlayer.getByRole('button', { name: 'Закрыть профиль', exact: true });
    if (await waitingProfile.isVisible()) await waitingProfile.click();
    const waitingDice = waitingPlayer.getByRole('region', { name: 'Кубики на столе' });
    await waitingDice.getByRole('button', { name: 'Добавить 3 D6', exact: true }).click();
    await waitingDice.getByRole('button', { name: 'Бросить', exact: true }).click();
    const waitingResult = playing.getByRole('region', { name: 'Кубики соперника' });
    await expect(waitingResult.locator('.dice-bucket')).toHaveCount(6);
    await waitingDice.getByRole('button', { name: 'Перебросить все · 3', exact: true }).click();
    await expect(waitingDice.getByRole('button', { name: 'Перебросить все · 0', exact: true })).toBeDisabled();
    await waitingDice.getByRole('button', { name: 'Очистить', exact: true }).click();
    await expect(waitingResult).toHaveCount(0);
    await expect(playing.getByRole('heading', { name: 'Фаза движения', exact: true })).toBeVisible();
    const board = playing.getByLabel('Игровое поле');
    const rosterPanel = playing.getByRole('complementary', { name: 'Ростер игрока ' + (lead + 1) });
    const movingCard = rosterPanel.locator('.army-unit-card').first();
    const boardTop = () => board.evaluate(element => element.getBoundingClientRect().top + window.scrollY);
    const datasheet = playing.getByRole('region', { name: 'Профиль модели' });
    async function expectDatasheetWithoutMovingBoard(before: number) {
      await expect(datasheet).toBeVisible();
      expect(await boardTop()).toBeCloseTo(before, 0);
    }
    const topBeforeSelection = await boardTop();
    const groupCard = rosterPanel.getByRole('button', { name: lead === 0 ? /^Hormagaunts / : /^Infractors / }).first();
    await click(playing, 'Моя армия');
    await groupCard.click();
    const groupName = lead === 0 ? 'Hormagaunts' : 'Infractor';
    const groupTokens = board.getByRole('button', { name: new RegExp('^' + groupName + ' ' + (lead + 1) + '-') });
    await groupTokens.nth(0).click({ modifiers: ['Shift'] });
    await groupTokens.nth(1).click({ modifiers: ['Shift'] });
    await expect(board.getByLabel('Лимит движения')).toContainText('Группа ·');
    await expect(board.locator('button.is-marked')).toHaveCount(2);
    expect(await boardTop()).toBeCloseTo(topBeforeSelection, 0);
    const pivot = (await groupTokens.nth(0).boundingBox())!;
    await playing.mouse.move(pivot.x + pivot.width / 2, pivot.y + pivot.height / 2);
    await playing.mouse.down();
    await playing.mouse.move(pivot.x + pivot.width / 2 + 14, pivot.y + pivot.height / 2, { steps: 4 });
    await expect(board.locator('.movement-preview-token')).toHaveCount(2);
    await playing.screenshot({ path: test.info().outputPath('movement-guide.png') });
    await playing.mouse.up();
    await expect(board.locator('[data-draft-model]')).toHaveCount(2);
    await click(playing, 'Отменить черновик');
    await click(playing, 'Моя армия');
    await movingCard.click();
    await expect(rosterPanel).toBeHidden();
    await click(playing, 'Показать профиль');
    await expectDatasheetWithoutMovingBoard(topBeforeSelection);
    await click(playing, 'Закрыть профиль');
    const movementLimit = board.getByLabel('Лимит движения');
    await expect(movementLimit).toContainText('доступно');
    await expect(board.locator('.movement-area-anchor')).toBeVisible();
    const movementBounds = (await board.boundingBox())!;
    await board.hover({ position: { x: movementBounds.width / 2, y: movementBounds.height * .8 } });
    await expect(movementLimit).toContainText('За пределами движения');
    await expect(board.locator('.movement-preview-token')).toBeVisible();
    const enemyToken = board.getByRole('button', { name: new RegExp(' ' + (2 - lead) + '-0-0-0$') });
    const enemyName = (await enemyToken.getAttribute('aria-label'))!.replace(/ \d+-\d+-\d+-\d+$/, '');
    await enemyToken.hover();
    await expect(board.locator('.model-nameplate')).toContainText(enemyName);
    await enemyToken.click();
    await click(playing, 'Показать профиль');
    await expect(datasheet.getByRole('heading', { name: enemyName })).toBeVisible();
    await expectDatasheetWithoutMovingBoard(topBeforeSelection);
    await click(playing, 'Закрыть профиль');
    await expect(datasheet).toHaveCount(0);
    await click(playing, 'Линейка');
    await board.getByRole('button', { name: / 1-0-0-0$/ }).click();
    await board.getByRole('button', { name: / 2-0-0-0$/ }).click();
    await expect(playing.getByLabel('Замер линейкой')).toHaveText(/^\d+\.\d{2}″$/);
    await playing.locator('.match-workspace').evaluate(element => element.scrollIntoView({ block: 'start' }));
    await playing.screenshot({ path: test.info().outputPath('table.png') });
    await click(playing, 'Линейка');
    const moving = board.getByRole('button', { name: new RegExp(' ' + (lead + 1) + '-0-0-0$') });
    const remote = pages[1 - lead].getByLabel('Игровое поле').getByRole('button', { name: new RegExp(' ' + (lead + 1) + '-0-0-0$') });
    const previous = await remote.getAttribute('style');
    await moving.click();
    await expect(moving).toHaveAttribute('aria-pressed', 'true');
    await moving.scrollIntoViewIfNeeded();
    const box = (await moving.boundingBox())!;
    await playing.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await playing.mouse.down();
    await playing.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 18, { steps: 4 });
    await playing.mouse.up();
    await expect(remote).not.toHaveAttribute('style', previous!);
    await expect(movementLimit).toHaveCount(0);
    expect(await boardTop()).toBeCloseTo(topBeforeSelection, 0);
    await moving.click();
    await expect(moving).toHaveAttribute('aria-pressed', 'true');
    await moving.click();
    await expect(moving).toHaveAttribute('aria-pressed', 'false');
    expect(await boardTop()).toBeCloseTo(topBeforeSelection, 0);
    await moving.click();
    await expect(movementLimit).toContainText(/Модель · \d+\.\d″ доступно/);
    const moved = await remote.getAttribute('style');
    const field = (await board.boundingBox())!;
    await board.click({ position: { x: field.width * 0.35, y: field.height * 0.42 } });
    await expect(playing.getByLabel('Длина маршрута')).toBeVisible();
    await expect(remote).toHaveAttribute('style', moved!);
    await click(playing, 'Отменить перемещение');
    await advance(lead);
    await expect(playing.getByRole('heading', { name: 'Фаза стрельбы', level: 2, exact: true })).toBeVisible();
    if (process.env.TECHLAB_LIVE_REFERENCE === '1') {
      const closeProfile = a.getByRole('button', { name: 'Закрыть профиль', exact: true });
      if (await closeProfile.isVisible()) await closeProfile.click();
      await click(a, 'Моя армия');
      await a.getByRole('complementary', { name: 'Ростер игрока 1' }).getByRole('button', { name: /^Tyrannofex / }).click();
      const ranges = a.getByLabel('Дальность оружия');
      await expect(ranges).toContainText('18″ Acid spray');
      await expect(ranges).toContainText('24″ Stinger salvoes');
      await expect(ranges.locator('.weapon-range-ring')).toHaveCount(2);
      const tyrannofex = a.getByRole('region', { name: 'Профиль модели' });
      await click(a, 'Показать профиль');
      await expect(tyrannofex.getByText('Acid spray', { exact: true })).toBeVisible();
      await expect(tyrannofex.getByText('Torrent', { exact: true })).toBeVisible();
      await expect(tyrannofex.getByText('Resilient Organism', { exact: true })).toBeVisible();
      await expect(tyrannofex.getByText(/Once per battle, when an attack is allocated/)).toBeAttached();
      const profileContent = tyrannofex.getByRole('region', { name: 'Характеристики и правила' });
      const closeButton = tyrannofex.getByRole('button', { name: 'Закрыть профиль' });
      const viewport = a.viewportSize()!;
      await a.setViewportSize({ ...viewport, height: 420 });
      await closeButton.scrollIntoViewIfNeeded();
      await profileContent.hover({ position: { x: 40, y: 40 } });
      const headerTop = (await closeButton.boundingBox())!.y;
      await a.mouse.wheel(0, 160);
      await expect.poll(() => profileContent.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      expect((await closeButton.boundingBox())!.y).toBeCloseTo(headerTop, 0);
      await a.setViewportSize(viewport);
      const roller = a.getByRole('region', { name: 'Кубики выбранной модели' });
      await roller.getByRole('button', { name: 'Добавить 20 D6', exact: true }).click();
      await roller.getByRole('button', { name: 'Добавить 5 D6', exact: true }).click();
      await expect(roller.getByLabel('Кубиков к броску')).toHaveText('25 D6');
      await roller.getByRole('button', { name: 'Бросить', exact: true }).click();
      const buckets = roller.getByRole('group', { name: 'Корзины результатов' }).getByRole('button');
      await expect(buckets).toHaveCount(6);
      const counts = await buckets.evaluateAll(elements => elements.map(element =>
        Number(element.querySelector('strong')!.textContent!.slice(1))));
      expect(counts.reduce((sum, value) => sum + value, 0)).toBe(25);
      const opponentDice = b.getByRole('region', { name: 'Кубики соперника' });
      const opponentBuckets = opponentDice.locator('.dice-bucket');
      await expect(opponentDice.getByRole('heading')).toHaveText('Бросок соперника · Tyrannofex');
      await expect(opponentBuckets).toHaveCount(6);
      for (const [index, count] of counts.entries()) {
        const total = 'Сумма ' + (index + 1) * count;
        await expect(buckets.nth(index).getByText(total, { exact: true })).toBeVisible();
        await expect(opponentBuckets.nth(index).getByText(total, { exact: true })).toBeVisible();
      }
      await expect(opponentDice.getByRole('button')).toHaveCount(0);
      const chosen = counts.findIndex(count => count > 0);
      await buckets.nth(chosen).click();
      await expect(roller.getByRole('button', {
        name: 'Перебросить ' + (chosen + 1) + ' и меньше · ' + counts[chosen], exact: true,
      })).toBeEnabled();
      await expect(roller.getByRole('button', {
        name: 'Перебросить ' + (chosen + 1) + ' и больше · 25', exact: true,
      })).toBeVisible();
      await roller.getByRole('button', { name: 'Перебросить ' + (chosen + 1) + ' и меньше · ' + counts[chosen], exact: true }).click();
      await expect(b.locator('.journal li').filter({ hasText: /Tyrannofex · Переброс D6/ })).toHaveCount(1);
      if (counts[chosen] < 25) {
        await roller.getByRole('button', { name: 'Перебросить все · ' + (25 - counts[chosen]), exact: true }).click();
      }
      await expect(roller.getByRole('button', { name: 'Перебросить все · 0', exact: true })).toBeDisabled();
      await expect.poll(() => opponentBuckets.allTextContents()).toEqual(await buckets.allTextContents());
      const rerolledCounts = await buckets.evaluateAll(elements => elements.map(element =>
        Number(element.querySelector('strong')!.textContent!.slice(1))));
      const firstNonempty = rerolledCounts.findIndex(count => count > 0);
      const subsetCount = rerolledCounts[firstNonempty];
      await buckets.nth(firstNonempty).click();
      await expect(roller.getByRole('button', { name: 'Бросить ' + (firstNonempty + 1) + ' и больше · 25', exact: true })).toBeEnabled();
      await expect(roller.getByRole('button', { name: 'Бросить только ' + (firstNonempty + 1) + ' · ' + subsetCount, exact: true })).toBeEnabled();
      await roller.getByRole('button', { name: 'Бросить ' + (firstNonempty + 1) + ' и меньше · ' + subsetCount, exact: true }).click();
      await expect(roller.getByRole('button', { name: 'Перебросить все · ' + subsetCount, exact: true })).toBeEnabled();
      await expect.poll(() => opponentBuckets.allTextContents()).toEqual(await buckets.allTextContents());
      await roller.getByRole('button', { name: 'Очистить', exact: true }).click();
      await expect(roller.getByLabel('Кубиков к броску')).toHaveText('0 D6');
      await expect(buckets).toHaveCount(0);
      await expect(opponentDice).toHaveCount(0);
      await expect(b.locator('.journal li').filter({ hasText: /Tyrannofex · Переброс D6/ }).first()).toBeAttached();
      await expect(b.locator('.journal li').filter({ hasText: /Tyrannofex · Очистил корзины D6/ })).toHaveCount(1);
    }
    await expect(playing.getByLabel('Лимит движения')).toHaveCount(0);
    await moving.scrollIntoViewIfNeeded();
    const shootingBounds = (await moving.boundingBox())!;
    const center = { x: shootingBounds.x + shootingBounds.width / 2, y: shootingBounds.y + shootingBounds.height / 2 };
    await playing.mouse.move(center.x, center.y);
    await playing.mouse.down();
    await playing.mouse.move(center.x, center.y - 18, { steps: 4 });
    await playing.mouse.up();
    await expect(board.locator('.movement-ghost')).toHaveCount(0);
    await expect(remote).toHaveAttribute('style', moved!);
    await advance(lead);
    await expect(playing.getByRole('heading', { name: 'Фаза чарджа', exact: true })).toBeVisible();
    const chargeRing = board.getByLabel('Максимальная дальность чарджа').locator('[data-charge-range="12"]');
    if (await groupTokens.first().getAttribute('aria-pressed') === 'true') await groupTokens.first().click();
    await groupTokens.first().click();
    await expect(chargeRing).toHaveCount(1);
    await groupTokens.first().click({ modifiers: ['Shift'] });
    await groupTokens.nth(1).click({ modifiers: ['Shift'] });
    await expect(chargeRing).toHaveCount(2);
    const replayPath = (await playing.getByRole('link', { name: 'Скачать повтор' }).getAttribute('href'))!;
    const chargeState = (await (await playing.request.get(replayPath)).json()).events.at(-1).after as Snapshot;
    const chargeUnit = (await groupTokens.first().getAttribute('data-board-model'))!.split('-').slice(0, 2).join('-');
    const targetId = await enemyToken.getAttribute('data-board-model');
    const target = chargeState.models!.find(model => model.id === targetId)!;
    const expectedDistance = Math.min(...chargeState.models!.filter(model => model.id.startsWith(chargeUnit + '-') &&
      model.position && model.wounds > 0).map(model => baseDistance(model, target)));
    await enemyToken.hover();
    await expect(board.locator('.charge-distance')).toContainText('До отряда ' + expectedDistance.toFixed(2) + '″');
    if (expectedDistance > 12 + 1e-6) await expect(board.locator('.charge-distance')).toContainText('Вне 12″');
    await advance(lead);
    await expect(chargeRing).toHaveCount(0);
    const terror = a.getByLabel('Игровое поле').getByRole('button', { name: /^The Red Terror / });
    await expect(terror).toBeVisible();
    await click(playing, 'Завершить фазу');
    const fightEnd = a.getByRole('dialog', { name: 'Завершение фазы' });
    await expect(fightEnd.getByText('Subterranean Hunter', { exact: true })).toBeVisible();
    await fightEnd.getByRole('button', { name: 'В Deep Strike', exact: true }).click();
    await expect(terror).toHaveCount(0);
    await expect(b.getByLabel('Игровое поле').getByRole('button', { name: /^The Red Terror / })).toHaveCount(0);
    await expect(a.getByLabel('Модели вне поля').getByRole('group', { name: 'Deep Strike' })
      .getByRole('button', { name: /The Red Terror/ })).toBeVisible();
    for (const page of pages) await click(page, 'Подтвердить');
    for (let phase = 5; phase < 50; phase++) await advance(Math.floor(phase / 5) % 2 ? 1 - lead : lead);
    await expect(a.getByText(/Пятый раунд завершён/)).toBeVisible();
    await click(a, 'Предложить итоговый счёт');
    await expect(b.getByRole('dialog', { name: 'Завершение партии' })).toBeVisible();
    await click(b, 'Подтвердить');
    const download = b.waitForEvent('download');
    await b.getByRole('link', { name: 'Скачать повтор' }).click();
    const filename = test.info().outputPath('match.json');
    await (await download).saveAs(filename);
    const viewer = await contexts[0].newPage();
    await viewer.goto('/');
    await viewer.getByLabel('Открыть файл повтора').setInputFiles(filename);
    await viewer.getByRole('slider', { name: 'Событие повтора' }).press('End');
    await expect(viewer.getByText(/Раунд 5/)).toBeVisible();
    await expect(viewer.getByText(/Партия завершена: Завершено пять раундов/)).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
