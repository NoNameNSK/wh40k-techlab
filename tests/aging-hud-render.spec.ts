import { readFileSync } from 'node:fs';
import { initial, layout, movementPhaseKey, type Snapshot } from '../packages/protocol/index.ts';
import { gunzipSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';

// Run against a local Vite server: see docs/aging-skirmish-improvements.md.
test('панель атаки, раздельные OC и закрепление, подсказка движения', async ({ page }) => {
  test.skip(!process.env.TECHLAB_HUD_FIXTURE, 'Требуется локальный Vite fixture, без подключения к PostgreSQL');
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/hud-check/');
  const board = page.getByLabel('Игровое поле');
  await expect(board.getByRole('img', { name: /Центр.*игрок 1 — 2.*игрок 2 — 2.*Спорная.*Закреплена/ })).toBeVisible();
  await expect(board.getByRole('img', { name: /Удалённая цель.*Пустая/ })).toBeVisible();
  await expect(page.locator('[data-movement-issue-model="1-0-0-0"]')).toHaveText('За пределами движения');
  await expect(page.getByLabel('Лимит движения')).toContainText('остаток 0.0″');
  await page.getByRole('button', { name: 'Измерения' }).click();
  await page.getByLabel('Фактура стола').check();
  await expect(board).toHaveClass(/hud-measure.*board-painted/);
  await page.getByRole('button', { name: 'Открыть атаку' }).click();
  const dialog = page.getByRole('dialog', { name: 'Стрельба' });
  await expect(dialog.getByLabel('Участники атаки')).toContainText('Гвардия');
  await expect(dialog.getByLabel('Участники атаки')).toContainText('Дозор · моделей: 1');
  await expect(dialog.getByLabel('Участники атаки')).toContainText('Прогноз недоступен');
  await dialog.getByRole('button', { name: 'Участники на карте' }).click();
  await expect(board.locator('[data-attack-participant=attacker]')).toHaveCount(1);
  await expect(board.locator('[data-attack-participant=target]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Открыть подтверждение' }).click();
  await dialog.getByRole('button', { name: 'Подтвердить', exact: true }).click();
  await expect(page.locator('[data-action]')).toHaveText('approve');
  await expect(board.locator('[data-attack-participant]')).toHaveCount(0);
  await page.setViewportSize({ width: 430, height: 800 });
  await expect(board.getByRole('img', { name: /Центр.*Спорная/ })).toBeVisible();
});

async function openStrategy(page: Page, seed: Snapshot, attackReview?: number, practice = false) {
  const actions: unknown[] = [];
  let pause: (version: number, reason: string) => void;
  const acknowledgements: number[] = [];
  let update: (snapshot: Snapshot, duplicate?: boolean) => void;
  await page.addInitScript(() => localStorage.setItem('techlab-session', JSON.stringify({ code: 'HUDTEST', seat: 1 })));
  const catalogue = { options: [], selected: [], invalid: [], ready: true };
  await page.route('**/api/rooms/HUDTEST/detachments', route => route.fulfill({ json: { 1: catalogue, 2: catalogue } }));
  await page.route('**/api/rooms/HUDTEST/layouts', route => route.fulfill({ json: [] }));
  await page.route('**/api/rooms/HUDTEST/mission-pack', route => route.fulfill({ json: {} }));
  await page.route('**/api/rooms/HUDTEST/army-reference/*', route =>
    route.fulfill({ json: { profiles: [], core: [], factions: [], detachments: [], unmatchedDetachments: [] } }));
  await page.routeWebSocket('**/api/rooms/HUDTEST/live', ws => {
    ws.onMessage(raw => {
      const message = JSON.parse(raw.toString());
      if (message.action) actions.push(message.action);
      if (message.type === 'acknowledgeAttackReview') acknowledgements.push(message.review);
    });
    pause = (version, reason) => ws.send(JSON.stringify({ type: 'practice-pause', version, reason }));
    let version = 0;
    update = (snapshot, duplicate) => ws.send(JSON.stringify({ type: 'state', room: {
      code: 'HUDTEST', version: duplicate ? version : ++version, seats: 2, events: [], snapshot, attackReview, practice: practice ? 'listhammer' : undefined
    } }));
    update(seed);
  });
  await page.goto('/');
  return { acknowledgements, actions, pause: (version: number, reason: string) => pause(version, reason),
    send: (snapshot: Snapshot, duplicate = false) => update(snapshot, duplicate) };
}

test('Решение игрока в ход бота заменяет индикатор ожидания до ответа', async ({ page }) => {
  const seed: Snapshot = { ...initial, active: 2, firstPlayer: 1, phase: 0, phaseOpening: '1:2:0',
    armies: { 1: [{ name: 'Fulgrim', models: [{ name: 'Fulgrim', count: 1, keywords: [], movement: 8,
      wounds: 4, oc: 2, rules: ['Daemon Primarch of Slaanesh'], footprint: { shape: 'round', diameter: 60 } }] }] },
    models: [{ id: '1-0-0-0', owner: 1, unit: 'Fulgrim', name: 'Fulgrim', position: { x: 10, y: 10 },
      movement: 8, diameter: 60, width: 60, length: 60, shape: 'round', wounds: 4, maxWounds: 4, oc: 2, keywords: [] }] };
  const { actions, send, pause } = await openStrategy(page, seed, undefined, true);
  const dialog = page.getByRole('dialog', { name: /Фулгрим/ });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Требуется ваше решение');
  await expect(page).toHaveTitle(/Ваше решение · Фулгрим/);
  await dialog.getByText('Свернуть').click();
  await expect(page.locator('.opponent-thinking')).toHaveCount(0);
  await page.getByText('Открыть окно выбора', { exact: true }).click();
  await page.screenshot({ path: 'test-results/strategy-bot-decision.png' });
  await dialog.getByRole('button', { name: 'Daemonic Speed' }).click();
  await expect.poll(() => actions).toContainEqual({ type: 'selectFulgrimMode', id: '1-0-0-0', mode: 'speed' });
  const done: Snapshot = { ...seed, fulgrimModes: { '1-0-0-0': { turn: 4, mode: 'speed' } } };
  send(done);
  await expect(page.locator('.opponent-thinking')).toBeVisible();
  pause(2, 'Выберите цель реакции');
  pause(1, 'Устаревшее решение');
  await expect(page.locator('.map-decision')).toContainText('Выберите цель реакции');
  await expect(page.locator('.opponent-thinking')).toHaveCount(0);
  send({ ...done, phase: 1, phaseOpening: undefined });
  await expect(page.locator('.map-decision')).toHaveCount(0);
  await expect(page.locator('.opponent-thinking')).toBeVisible();
  const second: Snapshot = { ...done, phase: 1, pending: { type: 'transition', approvals: [2], reaction: null } };
  send(second);
  send(second, true);
  const approval = page.getByRole('dialog', { name: 'Завершение фазы' });
  await expect(approval.locator('.decision-notice')).toBeVisible();
  await expect(page.locator('.opponent-thinking')).toHaveCount(0);
  await expect(page).toHaveTitle(/Ваше решение · Завершение фазы/);
  await approval.getByText('Свернуть').click();
  await expect(page.locator('.is-inline .decision-notice')).toBeVisible();
  expect(actions).toHaveLength(1);
  await page.getByText('Открыть подтверждение').click();
  await approval.getByRole('button', {name:'Подтвердить', exact:true}).click();
  await expect.poll(() => actions.length).toBe(2);
  expect(actions[1]).toMatchObject({type:'approve'});
  send({ ...done, phase: 2, phaseOpening: undefined });
  await expect(page.locator('.decision-notice')).toHaveCount(0);
  await expect(page.locator('.opponent-thinking')).toBeVisible();
});

test('Strategy · бот ждёт подтверждения итогов атаки', async ({ page }) => {
  const seed: Snapshot = JSON.parse(gunzipSync(readFileSync('tests/fixtures/ai-gather-intel-noncontributor.json.gz')).toString()).state;
  const { acknowledgements } = await openStrategy(page, seed, 7);
  const report = page.getByRole('dialog', { name: 'Результат атаки' });
  await expect(report.locator('.attack-report')).toBeVisible();
  expect(await report.evaluate(el => el.matches(':modal'))).toBe(true);
  expect(acknowledgements).toEqual([]);
  await report.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect.poll(() => acknowledgements).toEqual([7]);
  await expect(report).toBeHidden();
});

test('Strategy · выбор модели в длинном составе', async ({ page }) => {
  const seed: Snapshot = JSON.parse(gunzipSync(readFileSync('tests/fixtures/ai-gather-intel-noncontributor.json.gz')).toString()).state;
  await page.setViewportSize({ width: 1366, height: 768 });
  await openStrategy(page, seed);
  const roster = page.getByRole('complementary', { name: 'Моя армия' });
  const report = page.getByRole('dialog', { name: 'Результат атаки' });
  await expect(report.locator('.attack-overview b')).toHaveText(['5', '3']);
  expect(await report.evaluate(el => el.matches(':modal'))).toBe(true);
  for (const width of [390, 1366]) {
    await page.setViewportSize({ width, height: 768 });
    const rolls = report.locator('.attack-report');
    expect(await rolls.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await rolls.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(report.getByRole('button', { name: 'Закрыть', exact: true })).toBeInViewport();
    await rolls.evaluate(el => { el.scrollTop = 0; });
  }
  await page.screenshot({ path: 'test-results/strategy-result.png' });
  await expect(report.locator('.attack-report')).toBeVisible();
  await report.getByRole('button', { name: 'Закрыть', exact: true }).click();
  const search = roster.getByLabel('Поиск в составе');
  await expect(roster.getByText('Noise Marines №2', { exact: false }).first()).toBeVisible();
  await roster.getByRole('button', { name: 'Свернуть отряды' }).click();
  await expect(roster.locator('.strategy-group[aria-expanded=true]')).toHaveCount(0);
  await search.fill('Tormentors');
  await page.locator('[data-board-model="1-8-2-1"]').click();
  await expect(search).toHaveValue('');
  const row = roster.locator('[data-side][aria-pressed=true]');
  await expect(row).toHaveAttribute('title', /Noise Marines №2/);
  const box = (await row.boundingBox())!;
  const filters = (await roster.locator('.roster-filters').boundingBox())!;
  const panel = (await roster.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(filters.y + filters.height - 1);
  expect(box.y + box.height).toBeLessThanOrEqual(panel.y + panel.height + 1);
  await page.screenshot({ path: 'test-results/strategy-armies.png', fullPage: true });
  await page.setViewportSize({ width: 800, height: 768 });
  await roster.getByRole('button', { name: 'Свернуть отряды' }).click();
  await roster.getByRole('button', { name: 'Развернуть отряды' }).click();
  await expect(roster.locator('.strategy-group[aria-expanded=false]')).toHaveCount(0);
  await search.fill('Noise Marines');
  await expect(roster.locator('.strategy-group')).toHaveCount(2);
  await expect(roster.locator('.strategy-group').last()).toContainText('№2');
});

test('Развёртывание · счётчик, очередь и подтверждение отряда', async ({ page }) => {
  const field = layout.parse(JSON.parse(readFileSync('data/armageddon-layout-v1.4.json', 'utf8'))[0]);
  const unit = { name: 'Гвардия', models: [{ name: 'Модель', count: 2, movement: 6, wounds: 4,
    oc: 2, keywords: [], footprint: null }] };
  const models: NonNullable<Snapshot['models']> = ([1, 2] as const).flatMap(owner =>
    [0, 1, 2, 3].map(i => ({ id: [owner, Math.floor(i / 2), 0, i % 2].join('-'), owner,
      unit: unit.name, name: 'Модель', position: null, movement: 6, diameter: 60, width: 60,
      length: 60, shape: 'round' as const, wounds: 4, maxWounds: 4, oc: 2, keywords: [] })));
  const formation = { reserves: [1], passengers: [] };
  const setup: NonNullable<Snapshot['setup']> = { sideWinner: 1, defender: 2, ready: [1, 2], declared: [1, 2],
    formations: { 1: formation, 2: formation }, deployment: { next: 1, completed: [], skip: [] } };
  const seed: Snapshot = { ...initial, layout: field, armies: { 1: [unit, unit], 2: [unit, unit] }, models, setup };
  const { send } = await openStrategy(page, seed);
  const own = page.getByLabel('Модели вне поля');
  await expect(own).toContainText('На поле · 0/2');
  await own.locator('.deployment-card-grid').click();
  const board = page.locator('.battlefield');
  const bounds = (await board.boundingBox())!;
  await board.hover({ position: { x: bounds.width * .8, y: bounds.height * .25 } });
  const warning = page.locator('.deployment-feedback[data-invalid]');
  await expect(warning).toBeVisible();
  expect((await warning.boundingBox())!.y).toBeGreaterThanOrEqual(bounds.y + bounds.height - 1);
  await expect(page.locator('.zone.attacker')).toHaveAttribute('data-deployment-active', 'true');
  const placed = (count: number) => models.map((m,i) => i < count ? { ...m, position: { x: 5 + i * 3, y: 8 } } : m);
  const drafting = { ...setup, deployment: { ...setup.deployment!, drafting: '1-0' } };
  send({ ...seed, models: placed(1), setup: drafting });
  await expect(own).toContainText('Осталось выставить · 1');
  send({ ...seed, models: placed(2), setup: drafting });
  await expect(own.getByRole('button', { name: 'Завершить выставление отряда' })).toBeEnabled();
  send({ ...seed, models: placed(2), setup: { ...setup, deployment: { next: 2, completed: ['1-0'], skip: [] } } });
  await expect(own).toContainText('Развёрнут');
  await expect(page.locator('.zone.defender')).toHaveAttribute('data-deployment-active', 'true');
  await expect(page.getByLabel('Развёртывание соперника')).toContainText('Ход соперника');
  send({ ...seed, models: placed(2), setup: { ...setup, ready: [],
    deployment: { next: null, completed: ['1-0', '2-0'], skip: [] } } });
  const recap = page.getByLabel('Итог расстановки');
  await expect(recap.locator('div').first().locator('b')).toHaveText(['2', '2', '0']);
});

test('Strategy · выбор цели чарджа и готовность к ближнему бою', async ({ page }) => {
  const field = layout.parse(JSON.parse(readFileSync('data/armageddon-layout-v1.4.json', 'utf8'))[0]);
  const models: NonNullable<Snapshot['models']> = ([1, 2] as const).map(owner => ({
    id: owner + '-0-0-0', name: 'Модель ' + owner, unit: 'Отряд ' + owner, owner,
    position: { x: owner === 1 ? 20 : 28, y: 20 }, movement: 6, diameter: 60,
    width: 60, length: 60, shape: 'round', wounds: 4, maxWounds: 4, oc: 2, keywords: ['INFANTRY'],
  }));
  const seed: Snapshot = { ...initial, layout: { ...field, terrainAreas: [], terrain: [] }, models,
    firstPlayer: 1, active: 1, round: 2, phase: 3 };
  const { send } = await openStrategy(page, seed);
  const own = page.locator('[data-board-model="1-0-0-0"]');
  const rival = page.locator('[data-board-model="2-0-0-0"]');
  const badge = page.locator('.strategy-readiness');
  await own.click();
  await page.getByRole('button', { name: 'Чардж', exact: true }).click();
  await expect(badge).toHaveCount(0);
  await page.getByRole('button', { name: 'Бросить 2D6' }).click();
  send({ ...seed, charges: { '1-0': { phase: movementPhaseKey(seed), dice: [4, 5], moved: false } } });
  await expect(badge).toHaveText('Цель чарджа · 5.6″');
  await expect(page.locator('.combat-step')).toContainText('выбрано 0 из 1');
  await rival.click();
  await expect(badge).toContainText('Цель выбрана');
  await expect(page.locator('.combat-step')).toContainText('выбрано 1 из 1');
  await expect(page.locator('.combat-controls').getByRole('button', { name: 'Подтвердить цели (1)' })).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: 'test-results/strategy-charge-step.png' });
  await expect(rival).toHaveClass(/is-charge-target-selected/);
  const fight: Snapshot = { ...seed, phase: 4, models: [models[0], { ...models[1], position: { x: 23, y: 20 } }] };
  send(fight);
  await expect(badge).toHaveText('Сближение');
  await expect(page.locator('.combat-step')).toContainText('Сближение');
  await expect(own).toHaveClass(/is-fight-move-ready/);
  send({ ...fight, fightMovement: { phase: movementPhaseKey(fight),
    pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } });
  await expect(badge).toHaveText('Может сражаться');
  await expect(own).toHaveAttribute('data-fight-ready', 'true');
  send({ ...fight, fightMovement: { phase: movementPhaseKey(fight),
    pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [2], moved: [] } } });
  await expect(badge).toHaveText('Консолидация');
});

test('Strategy · состав, выбор и панели рядом со столом', async ({ page }) => {
  page.setDefaultTimeout(4000);
  await page.setViewportSize({ width: 1366, height: 768 });
  page.on('pageerror', error => { throw error; });
  const field = layout.parse(JSON.parse(readFileSync('data/armageddon-layout-v1.4.json', 'utf8'))[0]);
  const models: NonNullable<Snapshot['models']> = [];
  for (const owner of [1, 2] as const) {
    for (let index = 0; index < 8; index++) {
      const x = 8 + index % 3 * 4;
      const name = (owner === 1 ? 'Гвардеец' : 'Дозорный') + ' ' + (index + 1) +
        (owner === 2 && index === 0 ? ' · ОченьДлинноеНазваниеПодразделенияБезПробелов' : '');
      models.push({ id: [owner, Math.floor(index / 4), 0, index % 4].join('-'), name, owner, unit: owner === 1 ? 'Гвардия' : 'Дозор',
        position: { x: owner === 1 ? x : 60 - x, y: 6 + index * 4 }, movement: 6,
        diameter: 60, width: 60, length: 60, shape: 'round', wounds: 4 - index % 3, maxWounds: 4, oc: 2, keywords: ['INFANTRY'] });
    }
  }
  models[3].position = { x: 8, y: 9 };
  const seed: Snapshot = { ...initial, layout: field, models, firstPlayer: 1, active: 1, round: 2, phase: 2 };
  const { send } = await openStrategy(page, seed);
  await expect(page.locator('.strategy-phases [aria-current]')).toHaveText('Фаза стрельбы');
  const roster = page.getByRole('complementary', { name: 'Моя армия' });
  const summary = page.getByLabel('Сводка выбора');
  const token = page.locator('[data-board-model="2-0-0-0"]');
  const shooter = page.locator('[data-board-model="1-0-0-0"]');
  await shooter.hover();
  await page.mouse.down();
  await token.hover();
  const aim = page.locator('.strategy-aim');
  await expect(aim).toContainText('Дозорный 1');
  await expect(aim).toContainText('41.6″');
  const checkAim = async () => {
    const box = (await aim.boundingBox())!;
    expect(await page.locator('.model-token, .objective-marker, .unit-action-markers').evaluateAll((items, area) =>
      items.every(item => {
        const rect = item.getBoundingClientRect();
        return rect.right <= area.x || rect.left >= area.x + area.width ||
          rect.bottom <= area.y || rect.top >= area.y + area.height;
      }), box)).toBeTruthy();
  };
  await checkAim();
  await page.setViewportSize({ width: 390, height: 768 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await checkAim();
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(aim).toContainText('Дальность неизвестна');
  await expect(token).toHaveAttribute('data-aim', 'blocked');
  await page.locator('.battlefield').screenshot({ path: 'test-results/strategy-aim.png' });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(aim).toHaveCount(0);
  await expect(page.locator('.attack-drag-line')).toHaveCount(0);
  const clear = { ...seed, layout: { ...field, terrain: [], terrainAreas: [] } };
  const withRange = (range: number): Snapshot => ({ ...clear, spawnedProfiles: { '1-0-0-0': {
    name: 'Гвардеец', count: 1, movement: 6, oc: 2, wounds: 4, footprint: null, keywords: [],
    rangedWeaponDistances: [{ name: 'Демо', range }],
  } } });
  send(withRange(24));
  await shooter.hover();
  await page.mouse.down();
  await token.hover();
  await expect(token).toHaveAttribute('data-aim', 'visible');
  await expect(aim).toContainText('Цель видна');
  await expect(aim).toContainText('не хватает 17.6″');
  send(withRange(48));
  await expect(aim).toContainText('в пределах дальности');
  // Simulate a packed table with no gap large enough for the label.
  const dense = await page.addStyleTag({ content: '.battlefield .objective-marker { width: 200%; height: 200%; }' });
  send(withRange(36));
  await expect(aim).toContainText('До 36″');
  await expect(aim).toHaveCSS('position', 'static');
  const floor = (await page.locator('.board-scroll').boundingBox())!;
  expect((await aim.boundingBox())!.y).toBeGreaterThanOrEqual(floor.y + floor.height - 1);
  await dense.evaluate(el => el.parentNode?.removeChild(el));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  send(seed);
  await roster.hover();
  await token.hover();
  const tip = page.locator('.model-hover-name');
  await expect(tip).toHaveText(models[8].name);
  const labelBox = (await tip.boundingBox())!;
  const tokenBox = (await token.boundingBox())!;
  expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(1366);
  expect(labelBox.y + labelBox.height).toBeLessThanOrEqual(tokenBox.y);
  await roster.hover();
  await expect(tip).toHaveCount(0);
  // The fourth model is directly below the first in the same column.
  const crowded = page.locator('[data-board-model="1-0-0-3"]');
  await crowded.hover();
  await expect(tip).toBeVisible();
  const placed = (await tip.boundingBox())!;
  expect(await page.locator('.model-token, .objective-marker').evaluateAll((items, area) =>
    items.every(item => {
      const rect = item.getBoundingClientRect();
      return rect.right <= area.x || rect.left >= area.x + area.width ||
        rect.bottom <= area.y || rect.top >= area.y + area.height;
    }), placed)).toBeTruthy();
  await roster.hover();
  const opponent = page.getByRole('complementary', { name: 'Армия соперника' });
  await expect(opponent.locator('[data-side="2"]')).toHaveCount(8);
  await expect(roster.locator('[data-side="2"]')).toHaveCount(0);
  const squads = roster.locator('.strategy-group');
  await expect(squads).toHaveCount(2);
  await squads.first().click();
  await expect(roster.locator('[data-side]')).toHaveCount(4);
  await roster.getByLabel('Поиск в составе').fill('Гвардеец 2');
  await expect(roster.locator('[data-side]')).toHaveCount(1);
  await roster.getByLabel('Поиск в составе').clear();
  await squads.first().click();
  await squads.first().hover();
  await expect(page.locator('.model-token.is-unit-hovered')).toHaveCount(4);
  await expect(page.locator('.token-health')).toHaveCount(0);
  await expect(page.locator('.token-wounds').first()).toHaveText('1/4');
  await expect(page.getByRole('button', { name: 'Подсказки', exact: true })).toHaveCount(0);
  const extra = page.getByText('Прочие настройки', { exact: true });
  await expect(extra).toBeHidden();
  await page.locator('.strategy-options summary').click();
  await expect(extra).toBeVisible();
  await page.locator('.strategy-options summary').click();
  const divider = page.getByRole('separator', { name: 'Ширина состава' });
  await divider.press('ArrowRight');
  await expect(divider).toHaveAttribute('aria-valuenow', '244');
  await page.reload();
  await expect(divider).toHaveAttribute('aria-valuenow', '244');
  await page.locator('.strategy-options summary').click();
  await page.getByLabel('Масштаб интерфейса').press('ArrowRight');
  await expect(page.getByLabel('Масштаб интерфейса')).toHaveValue('105');
  await page.getByRole('button', { name: 'Сбросить компоновку' }).click();
  await expect(divider).toHaveAttribute('aria-valuenow', '232');
  await page.locator('.strategy-options summary').click();
  await page.getByRole('button', { name: 'Во весь экран' }).click();
  await expect(roster).toBeHidden();
  await page.getByRole('button', { name: 'Вернуть панели' }).click();
  await roster.locator('[data-side]').first().click();
  await expect(summary).toContainText('Гвардеец');
  const phase = summary.getByRole('group', { name: 'Действия фазы' });
  await expect(phase.getByRole('button', { name: 'Экшен' })).toBeVisible();
  const wounds = summary.getByRole('group', { name: 'Изменить раны' });
  await expect(wounds.getByLabel('+1 рана')).toBeDisabled();
  await wounds.getByLabel('−1 рана').click();
  send({ ...seed, models: models.map((m, i) => i ? m : { ...m, wounds: 3 }) });
  await expect(wounds).toContainText('3 / 4');
  await wounds.getByLabel('+1 рана').click();
  send(seed);
  await expect(wounds).toContainText('4 / 4');
  const boardRect = (await page.locator('.battlefield').boundingBox())!;
  await page.mouse.move(boardRect.x + boardRect.width * .4, boardRect.y + boardRect.height * .4);
  await page.keyboard.down('Tab');
  await page.mouse.move(boardRect.x + boardRect.width * .6, boardRect.y + boardRect.height * .4);
  const distance = page.locator('.map-tab-ruler span').first();
  await expect(distance).toHaveText('12.0″');
  await page.keyboard.up('Tab');
  await expect(distance).toBeVisible();
  const measures = summary.getByRole('group', { name: 'Профиль и измерения' });
  await measures.getByRole('button', { name: 'Аура +' }).click();
  await measures.getByRole('button', { name: 'Убрать ауры' }).click();
  await expect(measures.getByRole('button', { name: 'Аура −' })).toHaveCount(0);
  send({ ...seed, phase: 1 });
  await expect(page.locator('.strategy-phases [aria-current]')).toContainText('движения');
  const mover = page.locator('[data-board-model="1-0-0-0"]');
  const origin = (await mover.boundingBox())!;
  const cx = origin.x + origin.width / 2, cy = origin.y + origin.height / 2;
  const inch = (await page.locator('.battlefield').boundingBox())!.width / 60;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + inch * 2, cy, { steps: 5 });
  const hint = page.locator('.strategy-move-distance');
  await expect(hint).toBeVisible();
  await expect(page.locator('.phase-announcement')).toHaveCount(0);
  await expect(hint).toContainText('осталось');
  await expect(hint.locator('b')).toHaveText('2.0″');
  await expect(hint.locator('span')).toContainText('4.0″');
  await page.locator('.battlefield').screenshot({ path: 'test-results/strategy-movement.png' });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(hint).toHaveCount(0);
  send({ ...seed, phase: 0 });
  await expect(phase.getByRole('button', { name: 'Батлшок', exact: true })).toBeVisible();
  await expect(phase.getByRole('button', { name: 'Экшен' })).toHaveCount(0);
  send(seed);
  await expect(phase.getByRole('button', { name: 'Экшен' })).toBeVisible();
  await expect(phase.getByRole('button', { name: 'Батлшок', exact: true })).toHaveCount(0);
  const profile = summary.getByRole('button', { name: 'Профиль', exact: true });
  await profile.click();
  const ownSheet = page.locator('.strategy-profiles .model-datasheet.side-1');
  const otherSheet = page.locator('.strategy-profiles .model-datasheet.side-2');
  await expect(ownSheet).toBeVisible();
  await expect(roster).toBeHidden();
  await opponent.locator('[data-side]').first().click();
  await profile.click();
  await expect(otherSheet).toBeVisible();
  await expect(opponent).toBeHidden();
  const map = (await page.locator('.board-scroll').boundingBox())!;
  const ownBox = (await ownSheet.boundingBox())!;
  const otherBox = (await otherSheet.boundingBox())!;
  expect(ownBox.x + ownBox.width).toBeLessThanOrEqual(map.x + 1);
  expect(otherBox.x).toBeGreaterThanOrEqual(map.x + map.width - 1);
  expect(Math.abs(ownBox.y - otherBox.y)).toBeLessThan(2);
  await page.screenshot({ path: 'test-results/strategy-profiles.png', fullPage: true });
  for (const width of [800, 390]) {
    await page.setViewportSize({ width, height: 768 });
    const table = (await page.locator('.board-column').boundingBox())!;
    const a = (await ownSheet.boundingBox())!;
    const b = (await otherSheet.boundingBox())!;
    expect(a.x + a.width).toBeLessThanOrEqual(table.x + 1);
    expect(b.x).toBeGreaterThanOrEqual(table.x + table.width - 1);
    expect(Math.abs(table.y - a.y)).toBeLessThan(2);
    expect(Math.abs(table.y - b.y)).toBeLessThan(2);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await otherSheet.getByLabel('Закрыть профиль').click();
  await ownSheet.getByLabel('Закрыть профиль').click();
  await expect(roster).toBeVisible();
  await expect(opponent).toBeVisible();
  await page.getByRole('button', { name: '☰ Состав' }).click();
  await profile.click();
  await expect(otherSheet).toBeVisible();
  await otherSheet.getByLabel('Закрыть профиль').click();
  await page.getByRole('button', { name: '☰ Состав' }).click();
  await roster.locator('[data-side]').first().click();
  await expect(summary).toContainText('Гвардеец');
  const activeToken = page.locator('.model-token[aria-pressed=true]').first();
  await expect(activeToken).toBeVisible();
  // Exercise overlapping presentation states without changing the game snapshot.
  const styles = await activeToken.evaluate(el => {
    const before = el.getAttribute('class') ?? '';
    try {
      el.classList.add('is-unit-hovered', 'is-charge-target');
      const target = getComputedStyle(el).outlineStyle;
      el.classList.add('is-charge-invalid');
      return { target, invalid: getComputedStyle(el).outlineColor, corners: getComputedStyle(el, '::after').borderTopWidth };
    } finally { el.setAttribute('class', before); }
  });
  expect(styles).toEqual({ target: 'dashed', invalid: 'rgb(255, 84, 95)', corners: '2px' });
  await expect(summary.getByRole('button', { name: 'Профиль', exact: true })).toBeVisible();
  await expect(page.locator('.battlefield .unit-radial')).toHaveCount(0);
  const notes = page.getByLabel('Подсказки поля');
  await expect(page.locator('.strategy-table .strategy-notes')).toHaveCount(0);
  await expect(page.locator('.objective-marker')).toHaveCount(field.objectives.length);
  await expect(page.locator('.objective-hud')).toHaveCount(0);
  await expect(notes.locator('.model-nameplate')).toContainText('Гвардеец');
  await expect(notes.locator('.weapon-range-legend')).toBeVisible();
  await page.screenshot({ path: 'test-results/strategy.png' });
  await page.getByRole('button', { name: 'Увеличить масштаб' }).click();
  await expect(page.getByLabel('Область стола')).toHaveClass(/is-zoomed/);
  await expect(page.locator('.objective-hud')).toHaveCount(0);
  await page.getByRole('button', { name: 'Сбросить масштаб' }).click();
  await expect(page.getByRole('button', { name: 'Слои карты' })).toHaveCount(0);
  const tools = page.locator('.board-tools');
  const quarters = tools.getByRole('button', { name: 'Четверти' });
  await quarters.click();
  await expect(page.locator('.territory-quarters')).toBeVisible();
  await quarters.click();
  await expect(page.locator('.territory-quarters')).toHaveCount(0);
  const bar = (await tools.boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual((await page.locator('.board-scroll').boundingBox())!.y);
  await page.getByRole('button', { name: '☰ Состав' }).click();
  await expect(roster).toBeHidden();
  await expect(opponent).toBeHidden();
  await page.getByRole('button', { name: '☰ Состав' }).click();
  await expect(roster).toBeVisible();
  await expect(opponent).toBeVisible();
  const fieldBox = (await page.locator('.board-scroll').boundingBox())!;
  const left = (await roster.boundingBox())!;
  const right = (await opponent.boundingBox())!;
  expect(left.x + left.width).toBeLessThanOrEqual(fieldBox.x);
  expect(right.x).toBeGreaterThanOrEqual(fieldBox.x + fieldBox.width - 1);
  await opponent.locator('[data-side]').first().click();
  await expect(summary).toContainText('Дозорный');
  await expect(page.locator('[data-board-model]:focus')).toHaveCount(1);
  await page.getByRole('button', { name: 'Кубики', exact: true }).click();
  await expect(page.getByLabel('Панель кубов')).toBeVisible();
  await page.getByRole('button', { name: 'Журнал партии' }).click();
  await expect(page.getByLabel('Панель кубов')).toBeHidden();
  await expect(page.getByText('Событий пока нет')).toBeVisible();
  for (const width of [1366, 1920, 1100, 800, 390]) {
    await page.setViewportSize({ width, height: width === 1920 ? 1080 : 768 });
    const board = (await page.getByLabel('Игровое поле').boundingBox())!;
    const journal = (await page.locator('.strategy-journal').boundingBox())!;
    const info = (await notes.boundingBox())!;
    if (width === 800) await page.screenshot({ path: 'test-results/strategy-narrow.png', fullPage: true });
    await expect(notes.locator('.board-model')).toContainText('БезПробелов');
    expect(await notes.locator('.strategy-note').evaluateAll(items =>
      items.every(item => item.scrollWidth <= item.clientWidth + 1))).toBeTruthy();
    expect(info.y >= board.y + board.height - 1).toBeTruthy();
    expect(info.x + info.width).toBeLessThanOrEqual(width + 1);
    expect(await notes.evaluate(panel => panel.scrollWidth <= panel.clientWidth + 1)).toBeTruthy();
    expect(await notes.locator('.strategy-note').evaluateAll(items => {
      const boxes = items.map(item => item.getBoundingClientRect());
      return boxes.every((a, i) => a.height > 0 && boxes.slice(i + 1).every(b =>
        a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left));
    })).toBeTruthy();
    expect(board.width / board.height).toBeCloseTo(60 / 44, 2);
    expect(board.x + board.width <= journal.x || board.y + board.height <= journal.y).toBeTruthy();
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole('button', { name: 'Закрыть журнал' }).click();
  await page.getByRole('button', { name: 'Снять выбор' }).click();
  await expect(summary).toContainText('Выберите модель');
  await page.getByRole('button', { name: 'Интерфейс · Strategy' }).click();
  await expect(page.locator('.classic-stage')).toHaveCount(1);
  await expect(page.getByLabel('Игровое поле')).toBeVisible();
});

test('Strategy · время выбора модели из ста', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1366, height: 768 });
  const models: NonNullable<Snapshot['models']> = Array.from({ length: 100 }, (_, i) => ({
    id: '1-' + i + '-0-0', owner: 1, name: 'Model #' + i + '.', unit: 'Squad ' + i,
    position: { x: 5 + 5 * (i % 10), y: 4 + 4 * Math.floor(i / 10) },
    movement: 6, diameter: 32, width: 32, length: 32, shape: 'round', wounds: 2, maxWounds: 2, oc: 1, keywords: []
  }));
  await openStrategy(page, { ...initial, models, firstPlayer: 1, active: 1, round: 2, phase: 2 });
  const token = (i: number) => page.locator('[data-board-model="' + models[i].id + '"]');
  await token(0).click();
  await page.getByLabel('Сводка выбора').getByRole('button', { name: 'Профиль', exact: true }).click();
  const sheet = page.locator('.strategy-profiles .model-datasheet.side-1');
  await expect(sheet).toBeVisible();
  const samples: number[] = [];
  for (let n = 1; n <= 35; n++) {
    const i = n * 17 % 100;
    await token(i).evaluate(el => el.addEventListener('pointerdown', () => performance.mark('pick'), { once: true }));
    await token(i).click();
    await expect(sheet).toContainText(models[i].name);
    const time = await page.evaluate(() => new Promise<number>(resolve => requestAnimationFrame(() =>
      resolve(performance.measure('profile', 'pick').duration))));
    if (n > 5) samples.push(time);
  }
  samples.sort((a,b) => a-b);
  console.log('profile ms', { median: (samples[14]+samples[15])/2, p95: samples[28], samples });
});
