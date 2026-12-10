import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { coherence, fitsZone, gridPositions, overlapsAt, replay, roster, validateTerrain } from '@techlab/protocol';

test('два реальных ростера проходят пять раундов на Armageddon и открывают повтор', async ({ browser, baseURL }, info) => {
  const file = process.env.TECHLAB_SAVED_ARMIES;
  test.skip(!file || process.env.TECHLAB_ARMAGEDDON_TEST !== '1', 'Нужны сохранённые ростеры и конфигурация Armageddon');
  test.setTimeout(180000);
  const armies = (JSON.parse(await readFile(file!, 'utf8')) as unknown[]).map(value => roster.parse(value));
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ baseURL, viewport: { width: 1440, height: 1100 } })));
  for (const context of contexts) context.setDefaultTimeout(10_000);
  const [a, b] = await Promise.all(contexts.map(context => context.newPage()));
  const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
  const expectFacing = (token: Locator, degrees: number) => expect.poll(() => token.evaluate(element => {
    const transform = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return Math.round(Math.atan2(transform.b, transform.a) * 180 / Math.PI);
  })).toBe(degrees);
  try {
    await a.goto('/');
    await click(a, 'Создать комнату');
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
      await click(page, 'Подтвердить Force Disposition');
    }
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
    for (const page of [a, b]) await click(page, 'Подтвердить скрытый выбор');
    for (const page of [a, b]) await click(page, 'Подтвердить формирования');
    await expect(a.getByText(/^Выставляет игрок /)).toBeVisible();
    const href = (await a.getByRole('link', { name: 'Скачать повтор' }).getAttribute('href'))!;
    const readReplay = async () => {
      const response = await a.request.get(href);
      expect(response.ok()).toBeTruthy();
      return replay.parse(await response.json());
    };
    let exported = await readReplay();
    let snapshot = exported.events.at(-1)!.after;
    expect(snapshot.layout).toMatchObject({ id, source: { version: '1.3' } });
    expect(snapshot.models?.map(model => model.owner)).toEqual(expect.arrayContaining([1, 2]));
    expect(snapshot.setup?.deployment?.next).toBe(snapshot.setup?.defender);
    const map = snapshot.layout!;
    const placements = Array.from({ length: 116 }, (_, x) =>
      Array.from({ length: 84 }, (_, y) => ({ x: 1 + x / 2, y: 1 + y / 2 }))).flat();
    let adjustedModel = false;
    let rotatedGrid = false;
    let rotatedSingle = false;
    while (snapshot.setup?.deployment?.next) {
      const owner = snapshot.setup.deployment.next;
      const deploying = owner === 1 ? a : b;
      const zone = owner === snapshot.setup.defender ? map.zones!.defender : map.zones!.attacker;
      const models = snapshot.models!;
      const units = new Map<string, typeof models>();
      for (const model of models.filter(model => model.owner === owner && model.wounds > 0 && !model.position)) {
        const key = model.id.split('-').slice(0, 2).join('-');
        const unit = units.get(key);
        if (unit) unit.push(model);
        else units.set(key, [model]);
      }
      const ordered = [...units.values()].sort((a, b) =>
        b.reduce((sum, model) => sum + model.width * model.length, 0) - a.reduce((sum, model) => sum + model.width * model.length, 0));
      const members = ordered[0];
      const anchor = members[0];
      const facing = (members.length > 1 ? !rotatedGrid : !rotatedSingle) ? 3 : 0;
      const columns = [...new Set([Math.ceil(Math.sqrt(members.length)), 2, 3, 4, 5, 1, members.length])]
        .filter(count => count <= members.length);
      let candidate: { point: { x: number; y: number }; columns: number } | undefined;
      for (const count of columns) {
        const origin = placements.find(point => {
          const positions = gridPositions(members, point, count, facing);
          return members.every((model, index) => {
            const position = positions[index];
            const clearance = { ...model, width: model.width + 4, length: model.length + 4 };
            return fitsZone(clearance, position, facing, zone) && !overlapsAt(clearance, position, facing, models) &&
              !validateTerrain(map, clearance, position, facing, []).length;
          }) &&
            coherence(members.map((model, index) => ({ ...model, position: positions[index], angle: facing })));
        });
        if (origin) { candidate = { point: origin, columns: count }; break; }
      }
      expect(candidate, 'Позиция для ' + anchor.unit + ', игрок ' + owner).toBeDefined();
      await deploying.getByLabel('Модели вне поля').getByRole('button', { name: new RegExp(' ' + anchor.id + '$') }).click();
      if (members.length > 1) {
        const grid = deploying.getByRole('button', { name: 'Расставить отряд сеткой', exact: true });
        if (await grid.getAttribute('aria-pressed') !== 'true') await grid.click();
        await deploying.getByLabel('Моделей в ряду').fill(String(candidate!.columns));
      }
      const field = deploying.getByLabel('Игровое поле');
      const bounds = (await field.boundingBox())!;
      const position = candidate!.point;
      const point = { x: position.x / 60 * bounds.width, y: position.y / 44 * bounds.height };
      if (!snapshot.setup.deployment.completed.length) {
        const outOfBounds = { x: 1, y: 1 };
        const invalid = field.locator('.deployment-preview.placement-invalid');
        await field.hover({ position: outOfBounds });
        await expect(invalid.first()).toBeVisible();
        await expect(field.getByText(/за границы поля/)).toBeVisible();
        const version = exported.events.at(-1)?.version;
        await field.click({ position: outOfBounds });
        expect((await readReplay()).events.at(-1)?.version).toBe(version);
        await field.hover({ position: point });
        await expect(invalid).toHaveCount(0);
      }
      if (facing) {
        if (members.length > 1) await deploying.getByLabel('Моделей в ряду').blur();
        await field.hover({ position: point });
        await deploying.keyboard.press('KeyE');
        await expectFacing(field.locator('.deployment-preview').first(), 3);
        await deploying.keyboard.press('KeyQ');
        await expectFacing(field.locator('.deployment-preview').first(), 0);
        await deploying.keyboard.press('KeyE');
      }
      await field.click({ position: point });
      await expect(field.locator('[data-board-model="' + anchor.id + '"]')).toBeVisible({ timeout: 3000 });
      if (facing) {
        await expectFacing(field.locator('[data-board-model="' + anchor.id + '"]'), 3);
        if (members.length > 1) rotatedGrid = true;
        else rotatedSingle = true;
      }
      if (members.length > 1) {
        await expect(deploying.getByRole('button', { name: 'Расставить отряд сеткой' })).toHaveAttribute('aria-pressed', 'false');
      }
      if (members.length > 1 && !adjustedModel) {
        const placed = (await readReplay()).events.at(-1)!.after.models!;
        const squad = placed.filter(model => members.some(member => member.id === model.id));
        const adjustment = squad.filter(model => model.id !== anchor.id && model.position).flatMap(model => {
          const dx = model.width / 50.8 + .35, dy = model.length / 50.8 + .35;
          return [[dx, 0], [-dx, 0], [0, dy], [0, -dy]].map(([x, y]) => ({
            model, to: { x: model.position!.x + x, y: model.position!.y + y },
          }));
        }).map(entry => ({ ...entry, angle: ((entry.model.angle ?? 0) + 3) % 360 }))
          .find(({ model, to, angle }) => fitsZone(model, to, angle, zone) && !overlapsAt(model, to, angle, placed) &&
          !validateTerrain(map, model, to, angle, []).length &&
          coherence(squad.map(other => other.id === model.id ? { ...other, position: to, angle } : other)));
        if (adjustment) {
          const token = field.locator('[data-board-model="' + adjustment.model.id + '"]');
          await token.click();
          await expect(token).toHaveAttribute('aria-pressed', 'true');
          await expect(field.locator('[data-board-model="' + anchor.id + '"]')).toHaveAttribute('aria-pressed', 'false');
          await deploying.keyboard.press('KeyE');
          const box = (await field.boundingBox())!;
          await field.click({ position: { x: adjustment.to.x / 60 * box.width, y: adjustment.to.y / 44 * box.height } });
          const moved = () => readReplay().then(record => record.events.at(-1)!.after.models!);
          await expect.poll(async () => (await moved()).find(model => model.id === adjustment.model.id)?.position).not.toEqual(adjustment.model.position);
          expect((await moved()).find(model => model.id === adjustment.model.id)?.angle).toBe(adjustment.angle);
          expect((await moved()).find(model => model.id === anchor.id)?.position).toEqual(placed.find(model => model.id === anchor.id)?.position);
          adjustedModel = true;
        }
      }
      await click(deploying, 'Завершить выставление отряда');
      await expect.poll(async () => {
        exported = await readReplay();
        return exported.events.at(-1)!.after.setup?.deployment?.completed.length;
      }).toBe(snapshot.setup.deployment.completed.length + 1);
      if (!snapshot.setup.deployment.completed.length) {
        await expect(field.getByRole('img', { name: 'Развёрнут', exact: true })).toHaveCSS('pointer-events', 'none');
      }
      snapshot = exported.events.at(-1)!.after;
    }
    expect(adjustedModel).toBeTruthy();
    expect(rotatedGrid).toBeTruthy();
    expect(rotatedSingle).toBeTruthy();
    const live = snapshot.models!.filter(model => model.wounds > 0);
    expect(live.every(model => model.position !== null)).toBeTruthy();
    for (const page of [a, b]) {
      await expect(page.getByLabel('Игровое поле').locator('[data-board-model]')).toHaveCount(live.length);
    }
    const defender = snapshot.setup!.defender!;
    for (const page of defender === 1 ? [b, a] : [a, b]) await click(page, 'Пропустить передислокацию');
    await click(a, 'Подтвердить расстановку');
    await expect.poll(async () => (await readReplay()).events.at(-1)?.after.setup?.ready).toContain(1);
    await click(b, 'Подтвердить расстановку');
    const first = (await a.getByText(/Первый ход · игрок/).innerText()).endsWith('1') ? a : b;
    const second = first === a ? b : a;
    for (const page of [first, second]) await click(page, 'Пропустить предбоевое действие');
    await first.getByRole('button', { name: 'Заменить за 1 CP', exact: true }).first().click();
    await click(first, 'Завершить фазу');
    await click(second, 'У меня реакция');
    await click(second, 'Завершить реакцию');
    await click(first, 'Подтвердить');
    await click(second, 'Подтвердить');
    await expect(first.getByRole('heading', { name: 'Фаза движения', exact: true })).toBeVisible();
    const owner = first === a ? 1 : 2;
    const moving = live.filter(model => model.owner === owner).flatMap(model => {
      const angle = model.angle ?? 0;
      const dx = model.width / 50.8 + 0.3, dy = model.length / 50.8 + 0.3;
      return [[dx, 0], [-dx, 0], [0, dy], [0, -dy]].map(([x, y]) => ({
        model, point: { x: model.position!.x + x, y: model.position!.y + y },
      })).filter(entry => !overlapsAt(model, entry.point, angle, live) &&
        !validateTerrain(map, model, entry.point, angle, []).length &&
        coherence(live.filter(other => other.id.startsWith(model.id.split('-').slice(0, 2).join('-') + '-'))
          .map(other => other.id === model.id ? { ...other, position: entry.point } : other)));
    }).find(({ point }) => point.x > 1 && point.x < 59 && point.y > 1 && point.y < 43);
    expect(moving).toBeDefined();
    const field = first.getByLabel('Игровое поле');
    const token = field.locator('[data-board-model="' + moving!.model.id + '"]');
    const remote = second.getByLabel('Игровое поле').locator('[data-board-model="' + moving!.model.id + '"]');
    const original = await remote.getAttribute('style');
    if (await token.getAttribute('aria-pressed') !== 'true') await token.click();
    await token.scrollIntoViewIfNeeded();
    const tokenBounds = (await token.boundingBox())!;
    const bounds = (await field.boundingBox())!;
    await first.mouse.move(tokenBounds.x + tokenBounds.width / 2, tokenBounds.y + tokenBounds.height / 2);
    await first.mouse.down();
    await first.mouse.move(bounds.x + moving!.point.x / 60 * bounds.width,
      bounds.y + moving!.point.y / 44 * bounds.height, { steps: 4 });
    await first.mouse.up();
    await expect(remote).not.toHaveAttribute('style', original!);
    await click(first, 'Откатить последнее действие');
    await expect(remote).toHaveAttribute('style', original!);
    await second.reload();
    await expect(second.getByText(/На связи/)).toBeVisible();
    await expect(second.getByRole('heading', { name: 'Фаза движения', exact: true })).toBeVisible();
    await expect(remote).toHaveAttribute('style', original!);
    const boardPosition = (await field.boundingBox())!;
    await click(first, 'Моя армия');
    const ownArmy = first.getByRole('complementary', { name: 'Моя армия' });
    await expect(ownArmy).toBeVisible();
    await ownArmy.getByText('Стратагемы', { exact: true }).click();
    await ownArmy.getByText('Основные', { exact: true }).click();
    await expect(ownArmy.getByRole('button', { name: /Command Re-roll/ })).toBeVisible();
    expect((await field.boundingBox())!.y).toBeCloseTo(boardPosition.y);
    expect((await field.boundingBox())!.width).toBeCloseTo(boardPosition.width);
    const opponentArmy = first.getByRole('button', { name: 'Армия соперника', exact: true });
    await opponentArmy.click();
    const opponentRoster = first.getByRole('complementary', { name: 'Армия соперника' });
    await expect(opponentRoster).toBeVisible();
    await expect(ownArmy).toBeVisible();
    const ownArmyTrigger = first.getByRole('button', { name: 'Моя армия', exact: true });
    await ownArmyTrigger.focus();
    await first.keyboard.press('Escape');
    await expect(opponentRoster).toBeHidden();
    await expect(ownArmy).toBeVisible();
    await expect(opponentArmy).toBeFocused();
    await ownArmyTrigger.click();
    await expect(ownArmy).toBeHidden();
    expect((await field.boundingBox())!.y).toBeCloseTo(boardPosition.y);
    expect((await field.boundingBox())!.width).toBeCloseTo(boardPosition.width);
    await click(first, 'Журнал партии');
    await expect(first.getByLabel('События партии')).toBeVisible();
    expect((await field.boundingBox())!.y).toBeCloseTo(boardPosition.y);
    await click(first, 'Закрыть журнал');
    await expect(first.getByLabel('События партии')).toBeHidden();
    await click(first, 'Управление счётом');
    const score = first.getByRole('complementary', { name: 'Управление счётом' });
    await expect(score).toBeVisible();
    await score.getByLabel('Основная миссия', { exact: true }).fill('3');
    await first.getByRole('button', { name: 'Записать VP', exact: true }).first().click();
    await expect(second.getByLabel('Счёт на столе').getByText(/3 основных/)).toBeVisible();
    expect((await field.boundingBox())!.y).toBeCloseTo(boardPosition.y);
    await click(first, 'Закрыть счёт');
    await expect(score).toBeHidden();
    for (let phase = 1; phase < 50; phase++) {
      const [active, opponent] = Math.floor(phase / 5) % 2 ? [second, first] : [first, second];
      await click(active, 'Завершить фазу');
      if (phase === 9) {
        const dialog = opponent.getByRole('dialog', { name: 'Завершение фазы' });
        await expect(dialog).toContainText('конец боевого раунда');
        await dialog.getByText('Записать способность', { exact: true }).click();
        await dialog.getByLabel('Способность', { exact: true }).fill('Проверка конца раунда');
        await dialog.getByLabel('Эффект', { exact: true }).fill('Эффект разыгран игроками');
        await dialog.getByRole('button', { name: 'Записать в журнал' }).click();
        await expect.poll(async () => (await readReplay()).events.at(-1)?.label)
          .toContain('Конец раунда 1');
      }
      await click(active, 'Подтвердить');
      await click(opponent, 'Подтвердить');
      await expect(active.getByText(/^Подтверждения \d\/2$/)).toHaveCount(0);
    }
    await expect(a.getByText(/Пятый раунд завершён/)).toBeVisible();
    await click(a, 'Предложить итоговый счёт');
    await click(b, 'Подтвердить');
    await expect.poll(async () => {
      exported = await readReplay();
      return exported.events.at(-1)?.after.finished;
    }).toEqual(expect.any(String));
    expect(exported.events.at(-1)?.after).toMatchObject({ round: 5, layout: { id }, finished: expect.any(String) });
    expect(exported.events.some(event => event.label.includes('Проверка конца раунда'))).toBeTruthy();
    await info.attach('armageddon-preparation.json', { body: JSON.stringify(exported), contentType: 'application/json' });
    await a.screenshot({ path: info.outputPath('armageddon-preparation.png') });
    const files = await Promise.all([a, b].map(async (page, index) => {
      const download = page.waitForEvent('download');
      await page.getByRole('link', { name: 'Скачать повтор' }).click();
      const output = info.outputPath('armageddon-replay-player-' + (index + 1) + '.json');
      await (await download).saveAs(output);
      return output;
    }));
    const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
    const hashes = await Promise.all(files.map(async file => hash(await readFile(file))));
    expect(hashes[0]).toBe(hashes[1]);
    await info.attach('armageddon-evidence.json', { contentType: 'application/json', body: JSON.stringify({
      layout: id, round: 5, liveModels: live.length, events: exported.events.length,
      layoutSha256: hash(JSON.stringify(exported.events.at(-1)!.after.layout)),
      missionsSha256: hash(JSON.stringify(exported.events.at(-1)!.after.missions?.pack)),
      replaySha256: hashes[0],
    }, null, 2) });
    const viewer = await contexts[0].newPage();
    await viewer.goto('/');
    await viewer.getByLabel('Открыть файл повтора').setInputFiles(files[1]);
    await viewer.getByRole('slider', { name: 'Событие повтора' }).press('End');
    await expect(viewer.getByText(/Партия завершена/)).toBeVisible();
    await expect(viewer.getByLabel('Игровое поле').locator('.terrain-dense')).not.toHaveCount(0);
    await expect(viewer.getByLabel('Игровое поле').locator('[data-board-model]')).toHaveCount(live.length);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
