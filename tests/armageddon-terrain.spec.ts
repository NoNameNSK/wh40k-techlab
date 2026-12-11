import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { fitsZone, initial, inside, layout, missionTerritory, objectiveAreas, replay, roster, routeLength, solidTerrainAt, touchesZone, validateTerrain, type Piece } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { loadConfiguration, withCurrentTerrain } from '../apps/server/configuration.ts';

test('Armageddon v1.4 exposes all updated boards for mission selection', async () => {
  const { layouts, missions, report } = await loadConfiguration('data/armageddon-layout-v1.4.json', 'data/armageddon-mission-pack-2026-27.json');
  const updated = layouts.filter(board => board.source?.version === '1.4');
  expect(layouts).toHaveLength(45);
  expect(updated).toHaveLength(26);
  expect(report.missingVariants).toEqual([]);
  for (const board of updated) {
    expect(board.terrainAreas).toHaveLength(16);
    expect(board.objectives.every(objective => objectiveAreas(objective).length)).toBe(true);
    for (const role of ['attacker', 'defender'] as const) {
      const home = board.objectives.find(objective => objective.name.startsWith(role === 'attacker' ?
        'Домашняя цель атакующего' : 'Домашняя цель защитника'));
      expect(inside(home!.marker!, board.zones![role])).toBe(true);
      expect(missionTerritory({ ...initial, layout: board, setup: { defender: 2, sideWinner: 2, ready: [] } },
        role === 'defender' ? 2 : 1)).toBeDefined();
    }
  }
  const board = updated.find(board => board.id === 'armageddon-v1.4-p10')!;
  const corner = board.terrain.find(feature => feature.category === 'light' && feature.name.startsWith('Small L'))!;
  const turns = corner.polygon.map((a, index, points) => {
    const b = points[(index + 1) % points.length], c = points[(index + 2) % points.length];
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  });
  expect(turns.some(turn => turn > 0) && turns.some(turn => turn < 0)).toBe(true);
  expect(corner.solids).toHaveLength(2);
  expect(withCurrentTerrain({ ...initial, layout: { ...board, terrainRevision: 1 } }, board).layout?.terrainRevision).toBe(2);
  const deployedMissions = { ...initial, missions: { pack: missions!, queued: [],
    dispositions: { 1: 'Take and Hold', 2: 'Take and Hold' } } };
  const selected = applyAction(deployedMissions, [], 1, { type: 'chooseLayout', id: board.id }, layouts).state.layout;
  expect(selected).toEqual(board);
  expect(selected?.objectives.find(objective => objective.name.startsWith('Центральная'))?.areas).toHaveLength(2);
});

test('Armageddon 52 B показывает все подложки террейна при просмотре повтора', async ({ page }) => {
  const pack = JSON.parse(await readFile('data/armageddon-layout-provisional-v1.3.json', 'utf8')) as unknown[];
  const layouts = pack.map(entry => layout.parse(entry));
  expect(layouts.every(entry => entry.terrainAreas?.length === 16)).toBeTruthy();
  const map = layouts.find(entry => entry.id === 'armageddon-v1.3-p52')!;
  expect(map.terrainRevision).toBe(3);
  const legacy = { ...map, terrainRevision: undefined, terrain: [], terrainAreas: [] };
  const refreshed = withCurrentTerrain({ ...initial, layout: legacy }, map);
  expect(refreshed.layout?.terrain).toEqual(map.terrain);
  expect(refreshed.layout?.terrainAreas).toEqual(map.terrainAreas);
  const triangle = map.terrainAreas![0];
  expect(Math.min(...triangle.map(point => point.y))).toBeCloseTo(20.9, 1);
  expect(Math.max(...triangle.map(point => point.y))).toBeCloseTo(34.97, 1);
  const rail = map.terrain.find(feature => feature.name === 'gwLightRailShort · 3')!;
  const area = map.terrainAreas![7];
  const clearance = Math.min(...rail.polygon.flatMap(point => area.map((start, index) => {
    const end = area[(index + 1) % area.length], dx = end.x - start.x, dy = end.y - start.y;
    const fraction = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx ** 2 + dy ** 2)));
    return Math.hypot(point.x - start.x - fraction * dx, point.y - start.y - fraction * dy);
  })));
  expect(clearance * 25.4).toBeCloseTo(2, 2);
  const models = [{ id: '1-0-0-0', unit: 'Проверочный отряд', name: 'Модель', owner: 1, position: null,
    movement: 6, diameter: 32, width: 52, length: 32, shape: 'oval', wounds: 1, maxWounds: 1, oc: 1 }]
    .map(model => ({ ...model, position: { x: 30, y: 22 }, angle: 45 }));
  await page.goto('/');
  await page.getByLabel('Открыть файл повтора').setInputFiles({
    name: 'armageddon-52.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 1, initial: { ...initial, layout: map, models }, events: [] })),
  });
  const field = page.getByLabel('Игровое поле');
  await expect(field.locator('.terrain-area')).toHaveCount(16);
  await expect(field.locator('.objective-area')).toHaveCount(6);
  const boardBounds = (await field.boundingBox())!;
  const tokenBounds = (await field.locator('[data-board-model]').boundingBox())!;
  expect(tokenBounds.x + tokenBounds.width / 2).toBeCloseTo(boardBounds.x + boardBounds.width / 2, 1);
  expect(tokenBounds.y + tokenBounds.height / 2).toBeCloseTo(boardBounds.y + boardBounds.height / 2, 1);
  await expect(field.locator('.terrain-area').first()).toHaveCSS('background-color', 'rgba(144, 133, 108, 0.47)');
});

test('Armageddon ruins allow ground movement beneath an upper floor while walls still block vehicles', async () => {
  const pack = JSON.parse(await readFile('data/armageddon-layout-provisional-v1.3.json', 'utf8')) as unknown[];
  const actual = pack.map(entry => layout.parse(entry)).find(entry => entry.id === 'armageddon-v1.3-p52')!;
  const ruin = actual.terrain.find(feature => feature.measurementGroup === 'gwDenseRuinLTallA')!;
  const map = { ...actual, terrain: [ruin] };
  const floor = ruin.platforms[0];
  expect(floor.height).toBeGreaterThan(5);
  const vehicle: Piece = { id: 'v', owner: 1, name: 'Vehicle',
    width: 25.4, length: 25.4, shape: 'round', wounds: 1, oc: 1, keywords: ['VEHICLE'], position: null };
  const corners = floor.polygon;
  const minX = Math.min(...corners.map(p => p.x)), minY = Math.min(...corners.map(p => p.y));
  const maxX = Math.max(...corners.map(p => p.x)), maxY = Math.max(...corners.map(p => p.y));
  const candidates = Array.from({ length: Math.ceil((maxX - minX) * 10) }, (_, x) =>
    Array.from({ length: Math.ceil((maxY - minY) * 10) }, (_, y) => ({ x: minX + x / 10, y: minY + y / 10 }))).flat();
  const clear = candidates.find(position => fitsZone(vehicle, position, 0, corners) &&
    !validateTerrain(map, vehicle, position, 0, []).length);
  expect(clear).toBeDefined();
  expect(validateTerrain(map, { ...vehicle, position: clear! }, { ...clear!, x: clear!.x + 0.01 }, 0, [])).toEqual([]);
  const wall = ruin.solids![0].polygon;
  const center = wall.reduce((sum, p) => ({ x: sum.x + p.x / wall.length, y: sum.y + p.y / wall.length }), { x: 0, y: 0 });
  expect(validateTerrain(map, { ...vehicle, position: clear! }, center, 0, [])).not.toEqual([]);
});

test('реальный контур Armageddon различает проход пехоты и техники после подтверждения высоты', async () => {
  const pack = JSON.parse(await readFile('data/armageddon-layout-provisional-v1.3.json', 'utf8')) as unknown[];
  const map = pack.map(entry => layout.parse(entry)).find(entry => entry.id === 'armageddon-v1.3-p18')!;
  const index = map.terrain.findIndex(feature => feature.name.startsWith('gwDenseGenerator'));
  const feature = map.terrain[index];
  expect(feature.height).toBeNull();
  const center = feature.polygon.reduce((sum, point) => ({
    x: sum.x + point.x / feature.polygon.length, y: sum.y + point.y / feature.polygon.length,
  }), { x: 0, y: 0 });
  const candidates = Array.from({ length: 16 }, (_, step) => {
    const angle = step * Math.PI / 16;
    const x = 3.5 * Math.cos(angle), y = 3.5 * Math.sin(angle);
    return { begin: { x: center.x - x, y: center.y - y }, end: { x: center.x + x, y: center.y + y } };
  });
  const model: Piece = { id: '1-0-0-0', owner: 1, name: 'Контрольная модель',
    width: 25.4, length: 25.4, shape: 'round', wounds: 1, oc: 1, keywords: ['VEHICLE'], position: null };
  const route = candidates.find(({ begin, end }) =>
    [begin, end].every(p => p.x >= 1 && p.x <= 59 && p.y >= 1 && p.y <= 43) &&
    !validateTerrain(map, model, begin, 0, []).length &&
    validateTerrain(map, { ...model, position: begin }, end, 0, []).join() ===
      'Участок 1: нужна высота элемента ' + feature.name);
  expect(route).toBeDefined();
  const vehicle = { ...model, position: route!.begin };
  const state = { ...initial, layout: map };
  const measure = (height: number) => {
    const proposed = applyAction(state, [], 1, { type: 'proposeTerrainHeight', index, height }).state;
    expect(proposed.layout!.terrain[index].height).toBeNull();
    const accepted = applyAction(proposed, [], 2, { type: 'approve' }).state;
    expect(accepted.layout!.terrain[index].height).toBe(height);
    return accepted.layout!;
  };
  const low = measure(2), tall = measure(3);
  expect(validateTerrain(low, vehicle, route!.end, 0, [])).toEqual([]);
  expect(validateTerrain(tall, vehicle, route!.end, 0, [])).toEqual([
    'Участок 1: маршрут пересекает твёрдое препятствие · ' + feature.name,
  ]);
  expect(validateTerrain(tall, { ...vehicle, keywords: ['INFANTRY'] }, route!.end, 0, [])).toEqual([]);
});

test('Дефайлер может закончить чардж у подложки после обхода трубы', async () => {
  const { layouts } = await loadConfiguration('data/armageddon-layout-provisional-v1.3.json', 'data/armageddon-mission-pack-2026-27.json');
  const map = layouts.find(entry => entry.id === 'armageddon-v1.3-p51')!;
  const defiler: Piece = { id: '1-8-0-0', name: 'Defiler', owner: 1, shape: 'round', width: 160, length: 160,
    wounds: 18, oc: 5, keywords: ['Vehicle'], position: { x: 36.99717644, y: 20.54585342 } };
  const destination = { x: 33.6, y: 28.2 };
  const corner = { x: 36.375, y: 24.25 };
  expect(map.terrainAreas?.some(area => touchesZone(defiler, destination, 0, area))).toBe(true);
  expect(solidTerrainAt(map, defiler, destination, 0)).toEqual([]);
  expect(validateTerrain(map, defiler, destination, 0, [])).toEqual([
    'Участок 1: маршрут пересекает твёрдое препятствие · gwDensePipeEnd · 27',
  ]);
  expect(validateTerrain(map, defiler, destination, 0, [corner])).toEqual([]);
  expect(routeLength(defiler.position!, [corner, destination])).toBeLessThan(9);
});

test('высоты Armageddon применяются без ввода и сохраняются в повторе', async ({ browser, baseURL }, info) => {
  const saved = process.env.TECHLAB_SAVED_ARMIES;
  test.skip(!saved || process.env.TECHLAB_ARMAGEDDON_TEST !== '1', 'Нужны сохранённые ростеры и сервер Armageddon');
  const armies = (JSON.parse(await readFile(saved!, 'utf8')) as unknown[]).map(value => roster.parse(value));
  const contexts = await Promise.all([1, 2].map(() => browser.newContext({ baseURL })));
  const [a, b] = await Promise.all(contexts.map(context => context.newPage()));
  const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
  try {
    await a.goto('/');
    await click(a, 'Создать комнату');
    await b.goto(await a.getByLabel('Ссылка для второго игрока').inputValue());
    await click(b, 'Присоединиться');
    for (const [index, page] of [a, b].entries()) {
      await page.getByLabel('Открыть JSON ростера', { exact: true }).setInputFiles({
        name: 'roster.json', mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ roster: armies[index], dispositions: [index ? 'Reconnaissance' : 'Take and Hold'] })),
      });
      await click(page, 'Подтвердить ростер');
      await click(page, 'Подтвердить Force Disposition');
    }
    await a.getByLabel('Раскладка').selectOption('armageddon-v1.3-p18');
    for (const page of [a, b]) {
      await page.getByRole('dialog', { name: 'Бросьте кубики за стороны' })
        .getByRole('button', { name: 'Свернуть', exact: true }).click();
      await expect(page.getByLabel('Игровое поле').locator('.terrain-dense').first()).toBeVisible();
      await expect(page.getByLabel('Игровое поле').locator('.terrain-area')).toHaveCount(16);
      const field = page.getByLabel('Игровое поле');
      const documentTop = () => field.evaluate(element => element.getBoundingClientRect().top + window.scrollY);
      const topBefore = await documentTop();
      const measurements = page.getByText('Террейн и высоты', { exact: true });
      await expect(measurements).toBeVisible();
      await expect(page.getByRole('button', { name: 'Предложить высоту', exact: true })).toHaveCount(0);
      await measurements.click();
      await expect(page.getByRole('button', { name: 'Предложить высоту', exact: true }).first()).toBeVisible();
      expect(await documentTop()).toBeCloseTo(topBefore);
      await measurements.click();
      await expect(page.getByRole('dialog', { name: 'Высота террейна' })).toHaveCount(0);
    }
    const href = (await a.getByRole('link', { name: 'Скачать повтор' }).getAttribute('href'))!;
    const readReplay = async () => replay.parse(await (await a.request.get(href)).json());
    const selected = await readReplay();
    const snapshot = selected.events.at(-1)!.after;
    const terrain = snapshot.layout!.terrain;
    expect(terrain.filter(item => item.category === 'dense').map(item => item.height)).toContain(3);
    expect(terrain.filter(item => item.category === 'light').map(item => item.height)).toContain(1.5);
    for (const item of terrain) expect(item.height).toBe(item.platforms[0]?.height ?? (item.category === 'dense' ? 3 : 1.5));
    expect(snapshot.pending).toBeNull();
    await info.attach('armageddon-default-heights-replay.json', { body: JSON.stringify(selected), contentType: 'application/json' });
    await click(a, 'Ролл-офф за стороны');
    const aChooses = a.getByRole('dialog', { name: 'Выберите сторону', exact: true });
    const bChooses = b.getByRole('dialog', { name: 'Выберите сторону', exact: true });
    await expect.poll(async () => (await aChooses.isVisible()) || (await bChooses.isVisible())).toBe(true);
    await click(await aChooses.isVisible() ? a : b, 'Выбрать защитника');
    const aMissions = a.getByRole('dialog', { name: 'Выберите Tactical или Fixed' });
    const bMissions = b.getByRole('dialog', { name: 'Выберите Tactical или Fixed' });
    await expect(aMissions).toBeVisible();
    await expect(bMissions).toBeVisible();
    await aMissions.getByLabel('Вторичные миссии').selectOption('fixed');
    await aMissions.getByRole('checkbox').first().check();
    await aMissions.getByRole('button', { name: 'Свернуть', exact: true }).click();
    await expect(aMissions).toHaveCount(0);
    await click(a, 'Открыть окно выбора');
    await expect(aMissions.getByRole('checkbox').first()).toBeChecked();
    await aMissions.getByRole('checkbox').nth(1).check();
    await click(a, 'Подтвердить скрытый выбор');
    await expect(aMissions).toHaveCount(0);
    await expect(bMissions).toBeVisible();
    await click(b, 'Подтвердить скрытый выбор');
    for (const page of [a, b]) await expect(page.getByRole('dialog', { name: 'Подтвердите формирования' })).toBeVisible();
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
