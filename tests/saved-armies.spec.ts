import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { fitsZone, matchesMissionPair, missionPack, overlapsAt, phases, replay, roster, validateTerrain, type Command, type Layout, type Seat, type Snapshot } from '@techlab/protocol';
import { loadConfiguration } from '../apps/server/configuration.ts';
import { connect } from './room-client';

const rosterFile = process.env.TECHLAB_SAVED_ARMIES;
const playersList = [1, 2] as const;
type Model = NonNullable<Snapshot['models']>[number];

function planDeployment(models: Model[], defender: Seat, layout: Layout) {
  const plan = new Map<string, { id: string; position: { x: number; y: number } }[]>();
  for (const owner of playersList) {
    const units = new Map<string, Model[]>();
    for (const model of models.filter(model => model.owner === owner)) {
      const id = model.id.split('-').slice(0, 2).join('-');
      const members = units.get(id) ?? [];
      members.push(model);
      units.set(id, members);
    }
    const zone = layout.zones?.[owner === defender ? 'defender' : 'attacker'];
    if (!zone) throw Error('В раскладке отсутствует зона развёртывания игрока ' + owner);
    const occupied: { x: number; y: number; width: number; height: number }[] = [];
    for (const [id, members] of units) {
      const columns = Math.ceil(Math.sqrt(members.length));
      const points = [];
      let height = 0;
      let width = 0;
      for (let i = 0; i < members.length; i += columns) {
        const row = members.slice(i, i + columns);
        let edge = 0;
        for (const model of row) {
          points.push({ id: model.id, x: edge + model.width / 50.8, y: height + model.length / 50.8 });
          edge += model.width / 25.4 + 0.13;
        }
        width = Math.max(width, edge);
        height += Math.max(...row.map(model => model.length / 25.4)) + 0.13;
      }
      let origin: { x: number; y: number } | undefined;
      for (let y = 0.25; y + height < 44 && !origin; y += 0.25) {
        for (let x = 0.25; x + width < 60 && !origin; x += 0.25) {
          if (occupied.some(other => x < other.x + other.width + 0.13 && x + width + 0.13 > other.x &&
              y < other.y + other.height + 0.13 && y + height + 0.13 > other.y)) continue;
          if (points.every((point, index) => {
            const position = { x: point.x + x, y: point.y + y };
            return fitsZone(members[index], position, 0, zone) &&
              !validateTerrain(layout, members[index], position, 0, []).length;
          })) origin = { x, y };
        }
      }
      if (!origin) throw Error('Автоматическая расстановка не нашла позиции для отряда ' + id);
      const { x, y } = origin;
      occupied.push({ x, y, width, height });
      plan.set(id, points.map(point => ({ id: point.id, position: {
        x: point.x + x, y: point.y + y,
      } })));
    }
  }
  return plan;
}

test('пять раундов с сохранёнными армиями, сетевой откат и просмотр повтора', async ({ playwright, browser, baseURL, page }) => {
  test.skip(!rosterFile, 'Для проверки нужны два сохранённых нормализованных ростера');
  test.setTimeout(90000);
  const records: unknown = JSON.parse(await readFile(rosterFile!, 'utf8'));
  if (!Array.isArray(records) || records.length !== 2) throw Error('Файл должен содержать ровно два ростера');
  const armies = records.map(record => roster.parse(record));
  const unitCount = armies.reduce((total, army) => total + army.length, 0);
  const modelCount = armies.flat().reduce((total, unit) =>
    total + unit.models.reduce((count, model) => count + model.count, 0), 0);
  const first = await playwright.request.newContext({ baseURL });
  const second = await playwright.request.newContext({ baseURL });
  const created = await first.post('/api/create');
  expect(created.ok()).toBeTruthy();
  const { code } = await created.json();
  expect((await second.post('/api/join', { data: { code } })).ok()).toBeTruthy();
  const clients = [await connect(first, baseURL!, code), await connect(second, baseURL!, code)];
  const state = () => clients[0].current().snapshot;
  async function send(actor: Seat, action: Command['action']) {
    const version = Math.max(...clients.map(client => client.current().version));
    await clients[actor - 1].send(action, version);
    await expect.poll(() => Math.min(...clients.map(client => client.current().version)),
      { intervals: [10, 20, 50] }).toBe(version + 1);
  }
  try {
    const layoutId = process.env.TECHLAB_SAVED_ARMIES_LAYOUT ?? 'test-board';
    const [packResponse, layoutsResponse] = await Promise.all([
      first.get(`/api/rooms/${code}/mission-pack`), first.get(`/api/rooms/${code}/layouts`),
    ]);
    expect(packResponse.ok()).toBeTruthy();
    expect(layoutsResponse.ok()).toBeTruthy();
    const pack = missionPack.parse((await packResponse.json()).pack);
    const maps: Pick<Layout, 'id' | 'missionPair'>[] = await layoutsResponse.json();
    const battlefield = maps.find(map => map.id === layoutId);
    if (!battlefield || !pack.stagedSelection) throw Error('Нужны выбранная раскладка и пак с раздельным выбором миссий');
    const expected = await loadConfiguration(process.env.TECHLAB_LAYOUTS_FILE, process.env.TECHLAB_MISSIONS_FILE);
    if (expected.missions) expect(pack).toEqual(expected.missions);
    const expectedLayout = expected.layouts.find(map => map.id === layoutId);
    if (process.env.TECHLAB_LAYOUTS_FILE) expect(expectedLayout).toBeDefined();
    const dispositions = pack.dispositions.flatMap(a => pack.dispositions.map(b => [a, b] as const))
      .find(([a, b]) => matchesMissionPair(battlefield.missionPair, [pack.primary[a][b], pack.primary[b][a]]));
    if (!dispositions) throw Error('В паке нет пары основных миссий для раскладки ' + layoutId);
    const [a, b] = dispositions;
    const fixed = pack.secondary.filter(card => card.fixed).slice(0, 2).map(card => card.id);
    if (fixed.length !== 2) throw Error('Для проверки Fixed нужны две карты');
    for (const actor of playersList) {
      await send(actor, { type: 'setRoster', roster: armies[actor - 1] });
      const catalogue = await (await first.get(`/api/rooms/${code}/detachments`)).json();
      await send(actor, { type: 'setRosterDetachments', detachments: [catalogue[actor].options[0]] });
    }
    await send(1, { type: 'chooseDisposition', disposition: a });
    await send(2, { type: 'chooseDisposition', disposition: b });
    await send(1, { type: 'chooseLayout', id: layoutId });
    const selectedLayout = state().layout;
    expect(selectedLayout?.id).toBe(layoutId);
    if (expectedLayout) expect(selectedLayout).toEqual(expectedLayout);
    await send(1, { type: 'rollSides' });
    const defender = state().setup!.sideWinner;
    await send(defender, { type: 'chooseRole', role: 'defender' });
    await send(1, { type: 'chooseMissions', choice: { disposition: a, mode: 'tactical', fixed: [] } });
    await send(2, { type: 'chooseMissions', choice: { disposition: b, mode: 'fixed', fixed } });
    const formationBrowser = await browser.newContext({ baseURL, storageState: await second.storageState() });
    try {
      await formationBrowser.addInitScript(session => {
        localStorage.setItem('techlab-session', JSON.stringify(session));
      }, { code, seat: 2 });
      const formationPage = await formationBrowser.newPage();
      await formationPage.goto('/');
      const warning = formationPage.getByText(/Пустые Dedicated Transport будут уничтожены/);
      await expect(warning).toContainText('Chaos Rhino');
      const field = formationPage.getByRole('group', { name: 'На развёртывание' });
      const rhino = formationPage.getByRole('group', { name: /Транспорт · Chaos Rhino/ });
      await field.getByRole('button', { name: /^Infractors/ }).first().dragTo(rhino);
      await expect(warning).not.toBeVisible();
      await rhino.getByRole('button', { name: /^Infractors/ }).dragTo(field);
      await expect(warning).toContainText('Chaos Rhino');
    } finally {
      await formationBrowser.close();
    }
    for (const actor of playersList) {
      await send(actor, { type: 'declareFormation', formation: { reserves: [], passengers: [] } });
    }
    const emptyTransports = state().models!.filter(model =>
      model.keywords?.some(word => word.trim().toUpperCase() === 'DEDICATED TRANSPORT'));
    expect(emptyTransports.some(model => model.name === 'Chaos Rhino')).toBeTruthy();
    expect(emptyTransports.every(model => model.wounds === 0 && !model.position)).toBeTruthy();
    const revealedFormation = clients[0].current().version;
    await send(2, { type: 'rollback', target: revealedFormation });
    for (const client of clients) {
      const restored = client.current().snapshot;
      expect(restored.setup?.formations).toBeUndefined();
      for (const transport of emptyTransports) {
        expect(restored.models?.find(model => model.id === transport.id)?.wounds).toBe(transport.maxWounds);
      }
    }
    await send(2, { type: 'declareFormation', formation: { reserves: [], passengers: [] } });
    const livingModels = state().models!.filter(model => model.wounds > 0);
    const positions = planDeployment(livingModels, defender, state().layout!);
    for (let actor = state().setup!.deployment!.next; actor; actor = state().setup!.deployment!.next) {
      const selected = [...positions].find(([id]) => id.startsWith(actor + '-') &&
        !state().setup!.deployment!.completed.includes(id));
      if (!selected) throw Error('Ожидаемый отряд отсутствует в тестовой расстановке');
      for (const position of selected[1]) await send(actor, { type: 'placeModel', ...position });
      await send(actor, { type: 'completeDeployment', id: selected[1][0].id });
    }
    expect(state().models).toHaveLength(modelCount);
    expect(state().models!.filter(model => model.position)).toHaveLength(livingModels.length);
    expect(state().setup!.deployment!.completed).toHaveLength(positions.size);
    for (let next = state().setup?.redeployment?.next; next; next = state().setup?.redeployment?.next) {
      await send(next, { type: 'passRedeploy' });
    }
    await send(1, { type: 'readyForFirstTurn' });
    await send(2, { type: 'readyForFirstTurn' });
    for (let step = state().preBattle; step; step = state().preBattle) await send(step.next, { type: 'passPreBattle' });

    const active = state().active;
    await send(active, { type: 'roll', count: 2 });
    const undone = clients[0].current().version;
    await send(active, { type: 'rollback', target: undone });
    let movedVersion: number | undefined;
    for (let step = 0; step < 50; step++) {
      const actor = state().active;
      const opponent = actor === 1 ? 2 : 1;
      if (step === 1) {
        expect(state().phase).toBe(1);
        const pieces = state().models!;
        const board = state().layout!;
        const moves = pieces.flatMap(model => {
          if (model.owner !== actor || !model.position || model.movement < 0.1) return [];
          const { x, y } = model.position;
          return [{ x: x + 0.1, y }, { x: x - 0.1, y }, { x, y: y + 0.1 }, { x, y: y - 0.1 }]
            .filter(position => position.x >= model.width / 50.8 && position.x <= 60 - model.width / 50.8 &&
              position.y >= model.length / 50.8 && position.y <= 44 - model.length / 50.8 &&
              !overlapsAt(model, position, 0, pieces) && !validateTerrain(board, model, position, 0, []).length)
            .map(position => ({ model, position }));
        });
        const move = moves[0];
        if (!move) throw Error('Не найден допустимый маршрут для проверки движения');
        const { model, position } = move;
        await send(actor, { type: 'placeModel', id: model.id, position });
        movedVersion = clients[0].current().version;
        const remoteModel = () => clients[opponent - 1].current().snapshot.models!.find(piece => piece.id === model.id);
        expect(remoteModel()?.position).toEqual(position);
        await send(actor, { type: 'rollback', target: movedVersion });
        expect(remoteModel()?.position).toEqual(model.position);
      }
      if (state().round === 1 && actor === 1 && state().phase === 0) {
        const cards = state().missions!.players![1];
        expect(cards.active).toHaveLength(2);
        if (pack.secondary.length > 2) {
          const original = cards.active[0];
          const cp = state().scores![1]!.cp;
          await send(1, { type: 'replaceSecondary', card: original });
          expect(state().missions!.players![1].spent).toContain(original);
          expect(state().scores![1]!.cp).toBe(cp - 1);
        }
      }
      if (step === 3) {
        await send(1, { type: 'proposeScore', category: 'primary', value: 3 });
      }
      if (state().round === 1 && state().phase === phases.length - 1) {
        const [card] = state().missions!.players![actor].active;
        await send(actor, { type: 'scoreSecondary', card, points: 1 });
        expect(state().missions!.players![actor].earned[card]).toBe(1);
      }
      await send(actor, { type: 'request' });
      await send(actor, { type: 'approve' });
      await send(actor === 1 ? 2 : 1, { type: 'approve' });
      const closing = state().pending;
      if (closing?.type === 'transition' && closing.endTurn) {
        if (state().round === 1 && actor === 1) {
          const [remaining] = state().missions!.players![1].active;
          const cp = state().scores![1]!.cp;
          await send(1, { type: 'discardSecondaries', cards: [remaining] });
          expect(state().missions!.players![1].spent).toContain(remaining);
          expect(state().scores![1]!.cp).toBe(cp + 1);
        }
        await send(actor, { type: 'approve' });
        await send(actor === 1 ? 2 : 1, { type: 'approve' });
      }
    }
    if (pack.scoring?.endOfBattleScoring) {
      expect(clients[1].current().snapshot.finalScoring).toBe(true);
      await send(1, { type: 'endMatch', reason: 'Завершено пять раундов' });
      await send(2, { type: 'approve' });
    }
    expect(clients[1].current().snapshot.finished).toBe('Завершено пять раундов');
    const response = await second.get('/api/rooms/' + code + '/replay');
    expect(response.ok()).toBeTruthy();
    const content = await response.body();
    const file = replay.parse(JSON.parse(content.toString('utf8')));
    expect(file.events.find(event => event.version === revealedFormation)?.voided).toBe(true);
    expect(file.events.find(event => event.version === undone)?.voided).toBe(true);
    expect(movedVersion).toBeDefined();
    expect(file.events.find(event => event.version === movedVersion)?.voided).toBe(true);
    expect(file.events.at(-1)?.after.models).toHaveLength(modelCount);
    expect(file.events.at(-1)?.after.layout).toEqual(selectedLayout);
    expect(file.events.at(-1)?.after.missions?.pack).toEqual(pack);
    await page.goto('/');
    await page.getByLabel('Открыть файл повтора').setInputFiles({ name: 'replay.json', mimeType: 'application/json', buffer: content });
    const seek = page.getByRole('slider', { name: 'Событие повтора' });
    await seek.press('End');
    await expect(page.getByText(/Раунд 5/)).toBeVisible();
    await expect(page.getByText(/Игрок 1: 4 VP/)).toBeVisible();
    const digest = (value: unknown) =>
      createHash('sha256').update(JSON.stringify(value)).digest('hex');
    await test.info().attach('match-inputs', {
      contentType: 'application/json',
      body: JSON.stringify({
        models: modelCount,
        units: unitCount,
        layout: { id: layoutId, sha256: digest(selectedLayout) },
        missionPack: { sha256: digest(pack) },
        replay: { sha256: createHash('sha256').update(content).digest('hex') },
      }, null, 2),
    });
  } finally {
    clients.forEach(client => client.close());
    await Promise.all([first.dispose(), second.dispose()]);
  }
});
