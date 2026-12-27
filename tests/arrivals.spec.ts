import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { coherence, disembarkIssues, enemyWithin, fitsZone, gridPositions, overlapsAt, replay, roster, touchesZone, validateTerrain, whollyNear, withinTableEdge, type Command, type Roster, type Seat } from '@techlab/protocol';
import { monitor, type Step } from './gameplay-progress.ts';
import { connect } from './room-client';

const savedArmies = process.env.TECHLAB_SAVED_ARMIES;
const standard = process.env.TECHLAB_ARMAGEDDON_TEST === '1';
for (const scenario of ['tactical', 'rapid', 'oversized', 'saved-roster', 'preparation'] as const) {
const preparation = scenario === 'preparation';
const mode = preparation || scenario === 'saved-roster' || scenario === 'oversized' ? 'tactical' : scenario;
test(preparation ? 'Strategy · миссии, резервы, предбоевые действия и итог пяти раундов' : 'выставление резерва и высадка ' + scenario + ' сохраняются в сетевом повторе', async ({ playwright, browser, baseURL }) => {
  test.skip(preparation && (standard || process.env.TECHLAB_CONFIGURED_TEST !== '1'), 'Нужен тестовый пак');
  test.skip(scenario === 'saved-roster' && !savedArmies, 'Нужны сохранённые ростеры');
  test.setTimeout(60000);
  const first = await playwright.request.newContext({ baseURL });
  const second = await playwright.request.newContext({ baseURL });
  const created = await first.post('/api/create');
  expect(created.ok()).toBeTruthy();
  const { code } = await created.json();
  expect((await second.post('/api/join', { data: { code } })).ok()).toBeTruthy();
  const prefix = '/api/rooms/' + code;
  const players = [await connect(first, baseURL!, code), await connect(second, baseURL!, code)];
  const state = () => players[0].current().snapshot;
  const steps: Step[] = [];
  const watch = monitor(scenario, steps, 4000);
  async function send(seat: Seat, action: Command['action'], error?: RegExp) {
    const version = Math.max(...players.map(player => player.current().version));
    steps.push({ actor: seat, action });
    watch(state(), version, true, undefined, performance.now());
    await players[seat - 1].send(action, version, error);
    if (!error) {
      watch(state(), version, false, undefined, performance.now());
      await expect.poll(() => {
        const received = Math.min(...players.map(player => player.current().version));
        watch(state(), received, false, undefined, performance.now());
        return received;
      }, { timeout: 6000, intervals: [10, 20, 50] }).toBe(version + 1);
    }
  }
  const squad = (name: string): Roster[number] => ({ name, points: 100, models: [{ name, count: 1, movement: 6,
    wounds: 1, oc: 1, keywords: ['INFANTRY', "EMPEROR'S CHILDREN"], footprint: { shape: 'round', diameter: 25.4 } }] });
  const host = squad('Транспорт');
  host.models[0].keywords = ['TRANSPORT', "EMPEROR'S CHILDREN"];
  host.models[0].transport = { capacity: 2, accepts: ['INFANTRY'] };
  let attackers = [host, squad('Десант'), squad('Резерв')];
  let defenders = [squad('Защитники')];
  if (scenario === 'saved-roster') {
    const records: unknown[] = JSON.parse(await readFile(savedArmies!, 'utf8'));
    const [tyranids, children] = records.map(record => roster.parse(record));
    const rhino = children.find(unit => unit.name === 'Chaos Rhino')!;
    const infractors = children.find(unit => unit.name === 'Infractors')!;
    attackers = [rhino, infractors, squad('Резерв')];
    defenders = [tyranids.find(unit => unit.name === 'Neurolictor')!];
  }
  if (scenario === 'oversized') {
    // Core §03.02.02: an oversized passenger uses the 1″ gap exception, not forced Combat.
    attackers[1].models[0].footprint = { shape: 'round', diameter: 82 };
    attackers[1].models[0].wounds = 2;
  }
  const deepStrike = standard && mode === 'rapid';
  if (deepStrike) attackers[2].models[0].keywords.push('Deep Strike');
  const points = Array.from({ length: 232 }, (_, x) =>
    Array.from({ length: 168 }, (_, y) => ({ x: 1 + x / 4, y: 1 + y / 4 }))).flat();
  const validPoint = (model: NonNullable<ReturnType<typeof state>['models']>[number], position: { x: number; y: number }) =>
    !overlapsAt(model, position, 0, state().models!) && !validateTerrain(state().layout!, model, position, 0, []).length;
  async function openSeat(seat: Seat) {
    const context = await browser.newContext({ baseURL, storageState: await (seat === 1 ? first : second).storageState() });
    await context.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), { code, seat });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto('/');
    return page;
  }
  try {
    await send(1, { type: 'setRoster', roster: attackers, detachments: ['Elegant Brutes'], dispositions: standard ? ['Take and Hold'] : preparation ? ['Purge the Foe'] : undefined });
    await send(2, { type: 'setRoster', roster: defenders,
      detachments: [scenario === 'saved-roster' ? 'Talons of the Norn Queen' : 'Elegant Brutes'],
      dispositions: standard ? ['Reconnaissance'] : undefined });
    if (standard) {
      await send(1, { type: 'chooseDisposition', disposition: 'Take and Hold' });
      await send(2, { type: 'chooseDisposition', disposition: 'Reconnaissance' });
      await send(1, { type: 'chooseLayout', id: 'armageddon-v1.3-p18' });
    } else if (process.env.TECHLAB_CONFIGURED_TEST === '1') {
      await send(2, { type: 'chooseDisposition', disposition: 'Take and Hold' });
      if (preparation) {
        const page = await openSeat(1);
        try {
          const prompt = page.getByRole('dialog', { name: 'Выберите Force Disposition' });
          await expect(prompt).toContainText('Purge the Foe');
          await prompt.getByRole('radio', { name: 'Take and Hold' }).check();
          await page.screenshot({ path: 'test-results/strategy-disposition.png' });
          await prompt.getByRole('button', { name: 'Заменить диспозиции в ростере' }).click();
          await prompt.getByRole('button', { name: 'Подтвердить Force Disposition' }).click();
          await expect.poll(() => state().missions?.dispositions).toEqual({ 1: 'Take and Hold', 2: 'Take and Hold' });
          await expect(page.getByRole('dialog', { name: 'Выберите раскладку' })).toBeVisible();
        } finally { await page.context().close(); }
      } else await send(1, { type: 'chooseDisposition', disposition: 'Take and Hold' });
      await send(1, { type: 'chooseLayout', id: 'test-board' });
    }
    await send(1, { type: 'rollSides' });
    const winner = state().setup!.sideWinner;
    await send(winner, { type: 'chooseRole', role: winner === 1 ? 'defender' : 'attacker' });
    if (standard || process.env.TECHLAB_CONFIGURED_TEST === '1') {
      if (preparation) {
        const page = await openSeat(1);
        try {
          const picker = page.locator('.mission-picker');
          await picker.getByLabel('Вторичные миссии').selectOption('fixed');
          await picker.getByRole('checkbox').first().check();
          await expect(picker.getByRole('button', { name: 'Подтвердить скрытый выбор' })).toBeDisabled();
          await picker.getByRole('checkbox').nth(1).check();
          await expect(picker.getByRole('button', { name: 'Подтвердить скрытый выбор' })).toBeEnabled();
          await expect(picker.getByRole('checkbox').nth(2)).toBeDisabled();
          await page.screenshot({ path: 'test-results/strategy-missions.png' });
          await picker.getByLabel('Вторичные миссии').selectOption('tactical');
          await picker.getByRole('button', { name: 'Подтвердить скрытый выбор' }).click();
          await expect.poll(() => players[1].current().snapshot.missions?.queued).toContain(1);
        } finally { await page.context().close(); }
      }
      for (const seat of (preparation ? [2] as const : [1, 2] as const)) await send(seat, { type: 'chooseMissions', choice: {
        disposition: standard && seat === 2 ? 'Reconnaissance' : 'Take and Hold',
        mode: standard ? 'fixed' : 'tactical', fixed: standard ? ['assassination','engage-on-all-fronts'] : [],
      } });
    }
    if (scenario === 'saved-roster') {
      expect(state().armies?.[1]?.[0].models[0].transport).toMatchObject({
        capacity: 12, requires: ["EMPEROR'S CHILDREN", 'INFANTRY'], excludes: ['TERMINATOR', 'FLAWLESS BLADE'],
      });
      await send(1, { type: 'declareFormation', formation: {
        reserves: [], passengers: [{ unit: 2, transport: '1-0-0-0' }],
      } }, /ключевым словам/);
    }
    if (scenario === 'tactical' || preparation) {
      const context = await browser.newContext({ baseURL, storageState: await first.storageState() });
      try {
        await context.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), { code, seat: 1 });
        const page = await context.newPage();
        await page.goto('/');
        const formations = page.getByRole('dialog', { name: 'Подтвердите формирования' });
        await formations.getByRole('button', { name: /Десант/ }).click();
        await formations.getByRole('group', { name: /1-0-0-0/ }).getByRole('button', { name: 'Поместить сюда' }).click();
        await formations.getByRole('button', { name: /^Резерв/ }).click();
        await formations.getByRole('group', { name: 'Резервы', exact: true }).getByRole('button', { name: 'Поместить сюда' }).click();
        await formations.getByRole('button', { name: 'Подтвердить формирования' }).click();
        const warning = page.getByRole('dialog', { name: /Не удалось проверить лимиты очков резерва/ });
        await expect(warning).toBeVisible();
        await warning.getByRole('button', { name: 'Назад' }).click();
        await expect(formations.getByRole('group', { name: 'Резервы', exact: true }).getByRole('button', { name: /^Резерв/ })).toBeVisible();
        if (preparation) await page.screenshot({ path: 'test-results/strategy-formations.png' });
        expect(state().setup?.declared ?? []).not.toContain(1);
        await formations.getByRole('button', { name: 'Подтвердить формирования' }).click();
        await warning.getByRole('button', { name: 'Да, продолжить' }).click();
        await expect.poll(() => state().setup?.declared ?? []).toContain(1);
      } finally {
        await context.close();
      }
    } else {
      await send(1, { type: 'declareFormation', formation: { reserves: [2], deepStrike: deepStrike ? [2] : undefined,
        passengers: [{ unit: 1, transport: '1-0-0-0' }], pointLimit: 400 } });
    }
    expect(players[1].current().snapshot.setup?.privateFormations).toBeUndefined();
    await send(2, { type: 'declareFormation', formation: { reserves: [], passengers: [] } });
    for (const seat of [1, 2] as const) {
      const id = seat + '-0-0-0';
      const model = state().models!.find(model => model.id === id)!;
      const zone = seat === 1 ? state().layout?.zones?.defender : state().layout?.zones?.attacker;
      const position = standard ? points.find(point => point.x > 3 && point.x < 57 && point.y > 3 && point.y < 41 &&
        fitsZone(model, point, 0, zone!) && validPoint(model, point)) : { x: seat === 1 ? 4 : 50, y: 12 };
      expect(position).toBeDefined();
      await send(seat, { type: 'placeModel', id, position: position! });
      await send(seat, { type: 'completeDeployment', id });
    }
    for (let next = state().setup?.redeployment?.next; next; next = state().setup?.redeployment?.next) {
      await send(next, { type: 'passRedeploy' });
    }
    await send(1, { type: 'readyForFirstTurn' });
    await send(2, { type: 'readyForFirstTurn' });
    if (preparation) {
      expect(state().preBattle).toBeDefined();
      for (let i = 0; i < 2; i++) {
        const seat = state().preBattle!.next;
        const page = await openSeat(seat);
        try {
          const dialog = page.getByRole('dialog', { name: 'Предбоевые действия' });
          await expect(dialog).toBeVisible();
          if (!i) await page.screenshot({ path: 'test-results/strategy-prebattle.png' });
          await dialog.getByRole('button', { name: 'Пропустить предбоевое действие' }).click();
          await expect.poll(() => state().preBattle?.next).not.toBe(seat);
          if (i) await expect(page.locator('.strategy-stage')).toBeVisible();
        } finally { await page.context().close(); }
      }
      expect(state().preBattle).toBeUndefined();
      for (let vote = 0; vote < 65 && !state().finalScoring; vote++) {
        const active = state().active;
        if (!state().pending) await send(active, { type: 'request' });
        await send(active, { type: 'approve' });
        await send(active === 1 ? 2 : 1, { type: 'approve' });
      }
      expect(state().round).toBe(5);
      expect(state().finalScoring).toBeTruthy();
      const final = await openSeat(1);
      try {
        const finish = final.getByRole('button', { name: 'Предложить итоговый счёт' });
        await expect(finish).toBeVisible();
        await expect(final.locator('.room-turn-panel')).toHaveCount(0);
        await final.getByRole('button', { name: /Начислить Battle Ready/ }).click();
        await expect.poll(() => players[1].current().snapshot.scores?.[1]?.battleReady).toBe(10);
        await finish.click();
        await expect.poll(() => players[1].current().snapshot.pending?.type).toBe('finish');
        await send(2, { type: 'approve' });
        await expect(final.locator('.match-outcome')).toContainText('Завершено пять раундов');
        await expect(final.locator('.outcome-score')).toContainText('Я · 10 VP / Оппонент · 0 VP');
        await final.screenshot({ path: 'test-results/strategy-final.png' });
        const record = replay.parse(await (await second.get(prefix + '/replay')).json());
        expect(record.events.at(-1)?.after.scores).toEqual(state().scores);
        expect(record.events.at(-1)?.after.finished).toEqual(state().finished);
      } finally { await final.context().close(); }
      return;
    }
    for (let step = state().preBattle; step; step = state().preBattle) await send(step.next, { type: 'passPreBattle' });

    async function toMovement(round: number) {
      while (state().active !== 1 || state().phase !== 1 || state().round !== round) {
        const active = state().active;
        // Settling missions can open the end-of-turn vote automatically.
        if (!state().pending) await send(active, { type: 'request' });
        await send(active, { type: 'approve' });
        await send(active === 1 ? 2 : 1, { type: 'approve' });
      }
    }
    await toMovement(1);
    const carrier = () => state().models!.find(model => model.id === '1-0-0-0')!;
    if (mode === 'rapid') {
      const h = carrier();
      const position = standard ? [{ x: .75, y: 0 }, { x: -.75, y: 0 }, { x: 0, y: .75 }, { x: 0, y: -.75 }]
        .map(({ x, y }) => ({ x: h.position!.x + x, y: h.position!.y + y }))
        .find(point => validPoint(h, point)) : { x: 5, y: 12 };
      expect(position).toBeDefined();
      await send(1, { type: 'placeModel', id: h.id, position: position! });
    }
    const passenger = '1-1-0-0';
    const disembarking = state().models!.filter(model => model.id.startsWith('1-1-'));
    const carrierModel = carrier();
    const squadPositions = standard ? points.filter(point => Math.hypot(point.x - carrierModel.position!.x,
      point.y - carrierModel.position!.y) < 7).map(point => gridPositions(disembarking, point, 2)).find(positions =>
      coherence(disembarking.map((model, index) => ({ ...model, position: positions[index] }))) &&
      disembarking.every((model, index) => validPoint(model, positions[index]) &&
        (scenario === 'oversized' ? !disembarkIssues(model, positions[index], 0, carrierModel, 'tactical', state().models!).length :
          whollyNear(model, positions[index], 0, carrierModel, scenario === 'tactical' ? 2.75 : 3)) &&
        !enemyWithin(model, positions[index], 0, state().models!, 2, 5))) : undefined;
    if (standard) expect(squadPositions).toBeDefined();
    const placements = disembarking.map((model, index) => ({ id: model.id, position: squadPositions?.[index] ?? {
      x: scenario === 'saved-roster' ? 7.3 + (index % 2) * 1.3 : 7,
      y: scenario === 'saved-roster' ? 10.7 + Math.floor(index / 2) * 1.3 : 12,
    } }));
    if (scenario === 'tactical') {
      const context = await browser.newContext({ baseURL, storageState: await first.storageState() });
      try {
        await context.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), { code, seat: 1 });
        const page = await context.newPage();
        await page.goto('/');
        await page.getByRole('button', { name: /1-1-0-0$/ }).click();
        const board = page.getByLabel('Игровое поле');
        await expect(board.locator('.disembark-area')).toBeVisible();
        const carrierToken = board.locator('[data-board-model="1-0-0-0"]');
        await carrierToken.hover();
        await expect(board.locator('.placement-invalid')).toBeVisible();
        await carrierToken.click();
        const collision = page.getByRole('dialog', { name: 'Ошибка игры' });
        await expect(collision).toContainText('Позиция пересекается');
        await collision.getByRole('button', { name: 'Понятно' }).click();
        await expect(page.getByRole('button', { name: 'Подтвердить высадку', exact: true })).toHaveCount(0);
        const box = (await board.boundingBox())!;
        const position = { x: placements[0].position.x * box.width / 60, y: placements[0].position.y * box.height / 44 };
        await board.hover({ position });
        await expect(board.locator('.deployment-preview:not(.placement-invalid)')).toBeVisible();
        await board.click({ position });
        await expect.poll(() => players[1].current().snapshot.arrivals?.['1-1']?.method).toBe('transport');
        await expect(board.getByRole('img', { name: 'Высадился из транспорта' })).toBeVisible();
        await carrierToken.click();
        const aura = page.getByLabel('Лимит движения');
        await expect(aura).toContainText(carrierModel.movement.toFixed(1) + '″');
        await page.getByRole('button', { name: 'Advance · D6', exact: true }).click();
        await expect.poll(() => players[1].current().snapshot.advances?.['1-0']?.roll).toBeGreaterThan(0);
        const bonus = players[1].current().snapshot.advances!['1-0'].roll;
        await expect(aura).toContainText((carrierModel.movement + bonus).toFixed(1) + '″');
        await expect(page.getByRole('button', { name: 'Advance · D6', exact: true, disabled: false })).toHaveCount(0);
        await expect(board.getByRole('img', { name: 'Advance +' + bonus + '″' })).toBeVisible();
        await send(1, { type: 'rollback', target: players[0].current().version });
        await expect(board.getByRole('img', { name: 'Advance +' + bonus + '″' })).toHaveCount(0);
        await expect(board.getByRole('img', { name: 'Высадился из транспорта' })).toBeVisible();
        await carrierToken.hover();
        const single = (await carrierToken.boundingBox())!;
        const cursor = { x: Math.round(single.x + single.width / 2 - 22), y: Math.round(single.y + single.height / 2 + 17) };
        await page.mouse.down();
        await page.mouse.move(cursor.x, cursor.y);
        const movingCarrier = board.locator('[data-preview-model="1-0-0-0"]');
        await page.keyboard.press('KeyQ');
        await expect(movingCarrier).toHaveAttribute('style', /rotate\(357deg\)/);
        const singlePreview = (await movingCarrier.boundingBox())!;
        expect(singlePreview.x + singlePreview.width / 2).toBeCloseTo(cursor.x, 0);
        expect(singlePreview.y + singlePreview.height / 2).toBeCloseTo(cursor.y, 0);
        const dragBox = (await board.boundingBox())!;
        await page.mouse.up();
        await page.mouse.move(cursor.x + 12, cursor.y + 8);
        await expect(movingCarrier).toHaveCount(0);
        const remoteCarrier = () => players[1].current().snapshot.models!.find(model => model.id === carrierModel.id)!;
        await expect.poll(() => remoteCarrier().angle).toBe(357);
        const drop = remoteCarrier().position!;
        expect(drop.x).toBeCloseTo((cursor.x - dragBox.x) * 60 / dragBox.width, 1);
        expect(drop.y).toBeCloseTo((cursor.y - dragBox.y) * 44 / dragBox.height, 1);
        await send(1, { type: 'rollback', target: players[0].current().version });
        await expect.poll(() => carrier().angle).toBe(carrierModel.angle);
        await carrierToken.click({ modifiers: ['Shift'] });
        const tops = await board.evaluate(async field => {
          const samples: number[] = [];
          for (let frame = 0; frame < 5; frame++) {
            await new Promise(requestAnimationFrame);
            samples.push(field.getBoundingClientRect().top);
          }
          return samples;
        });
        expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
        await board.locator('[data-board-model="1-1-0-0"]').click({ modifiers: ['Shift'] });
        await expect(board.locator('.is-marked')).toHaveCount(2);
        await carrierToken.hover();
        const token = (await carrierToken.boundingBox())!;
        const pivot = { x: token.x + token.width / 2 + 8, y: token.y + token.height / 2 + 5 };
        const beforeCrossUnitVersion = players[0].current().version;
        await page.mouse.down();
        await page.mouse.move(pivot.x, pivot.y);
        const movingPassenger = board.locator('[data-preview-model="1-1-0-0"]');
        await expect(movingPassenger).toBeVisible();
        const before = await movingPassenger.getAttribute('style');
        await page.keyboard.down('KeyE');
        const rotation = () => movingCarrier.evaluate(element => {
          const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
          return (Math.round(Math.atan2(matrix.b, matrix.a) * 180 / Math.PI) + 360) % 360;
        });
        await expect.poll(rotation, { timeout: 4000 }).toBeGreaterThanOrEqual(30);
        await page.keyboard.up('KeyE');
        // A multi-unit draft may be capped or re-centred. This is not a legal
        // single normal move, so do not assert its exact cursor pivot.
        expect(await movingPassenger.getAttribute('style')).not.toBe(before);
        await page.mouse.up();
        await page.mouse.move(pivot.x + 10, pivot.y + 10);
        await expect(movingCarrier).toHaveCount(0);
        await expect(movingPassenger).toHaveCount(0);
        // A normal movement action may not move the transport and its disembarked passenger as two units.
        const rejected = page.getByRole('dialog', { name: 'Ошибка игры' });
        await expect(rejected).toContainText('Сначала завершите движение одного отряда');
        expect(players[0].current().version).toBe(beforeCrossUnitVersion);
        expect(remoteCarrier().angle).toBe(carrierModel.angle);
        await rejected.getByRole('button',{name:'Понятно'}).click();
      } finally {
        await context.close();
      }
    } else {
      if (scenario === 'oversized') {
        await send(1, { type: 'rollCombatDisembark', id: passenger }, /найдено место.*Tactical/);
        const page = await openSeat(1);
        try {
          await page.getByRole('button', { name: /1-1-0-0$/ }).click();
          const options = await page.getByLabel('Режим высадки').locator('option').evaluateAll(es => es.map(e => (e as HTMLOptionElement).value));
          expect(options).not.toContain('combat');
        } finally { await page.context().close(); }
      }
      await send(1, { type: 'arriveUnit', id: passenger, mode, placements });
    }
    const remote = players[1].current().snapshot;
    expect(!!remote.arrivals?.['1-1']?.rapid).toBe(mode === 'rapid');
    expect(!!remote.arrivals?.['1-1']?.combat).toBe(false);
    expect(!!remote.models?.find(model => model.id === passenger)?.battleShocked).toBe(false);
    const reserveModel = state().models!.find(model => model.id === '1-2-0-0')!;
    const reservePoint = standard ? points.find(point => validPoint(reserveModel, point) &&
      !enemyWithin(reserveModel, point, 0, state().models!, 8) &&
      (deepStrike ? !withinTableEdge(reserveModel, point, 0, 6) :
        withinTableEdge(reserveModel, point, 0, 6) && !touchesZone(reserveModel, point, 0, state().layout!.zones!.attacker))) : { x: 4, y: 30 };
    expect(reservePoint).toBeDefined();
    const reserve: Command['action'] = { type: 'arriveUnit', id: reserveModel.id,
      placements: [{ id: reserveModel.id, position: reservePoint! }] };
    await send(1, reserve, /со второго раунда/);
    if (mode !== 'tactical') {
      for (let step = 0; step < 2; step++) {
        await send(1, { type: 'request' });
        await send(1, { type: 'approve' });
        await send(2, { type: 'approve' });
      }
      expect(state().phase).toBe(3);
      await send(1, { type: 'placeModel', id: passenger, position: { x: 10, y: 12 } }, /высадки/);
    }
    await toMovement(2);
    if (scenario === 'rapid') {
      const context = await browser.newContext({ baseURL, storageState: await first.storageState() });
      try {
        await context.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), { code, seat: 1 });
        const page = await context.newPage();
        await page.goto('/');
        const trayToken = page.locator('.tray-token').filter({ hasText: reserveModel.name });
        await trayToken.click();
        const field = page.locator('.battlefield');
        const bounds = (await field.boundingBox())!;
        await field.click({ position: { x: reservePoint!.x / 60 * bounds.width, y: reservePoint!.y / 44 * bounds.height } });
        const confirm = page.getByRole('button', { name: 'Подтвердить выход из резерва' });
        await expect(confirm).toBeEnabled();
        await expect(page.locator('.arrival-summary')).toContainText('1/1');
        await expect(confirm).toBeInViewport({ ratio: 1 });
        await page.screenshot({ path: 'test-results/strategy-reserve-arrival.png' });
        await expect(trayToken).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(trayToken).toBeVisible();
        await expect(field.locator('[data-board-model="' + reserveModel.id + '"]')).toHaveCount(0);
        await expect(confirm).toHaveCount(0);
        await trayToken.click();
        await field.click({ position: { x: reservePoint!.x / 60 * bounds.width, y: reservePoint!.y / 44 * bounds.height } });
        await confirm.click();
        await expect.poll(() => players[1].current().snapshot.arrivals?.['1-2']?.method).toBe('reserve');
      } finally {
        await context.close();
      }
    } else {
      await send(1, reserve);
    }
    const target = players[0].current().version;
    expect(players[1].current().snapshot.arrivals?.['1-2']?.method).toBe('reserve');
    expect(players[1].current().events.at(-1)).not.toHaveProperty('after');
    await send(1, { type: 'rollback', target });
    expect(players[1].current().snapshot.arrivals?.['1-2']).toBeUndefined();
    const response = await second.get(prefix + '/replay');
    expect(response.ok()).toBeTruthy();
    const file = replay.parse(await response.json());
    expect(file.events.find(event => event.version === target)?.voided).toBe(true);
    expect(file.events.find(event => event.version === target)?.after.arrivals?.['1-2']?.method).toBe('reserve');
    if (deepStrike) expect(file.events.find(event => event.version === target)?.label).toContain('Deep Strike');
    expect(file.events.at(-1)?.after.arrivals?.['1-1']?.method).toBe('transport');
    for (const { id, position } of placements) {
      const replayed = file.events.at(-1)?.after.models?.find(model => model.id === id)?.position;
      if (scenario === 'tactical') {
        expect(replayed).toEqual(remote.models?.find(model => model.id === id)?.position);
        const landed = file.events.find(event => !event.voided && event.after.arrivals?.['1-1']?.method === 'transport')
          ?.after.models?.find(model => model.id === id)?.position;
        expect(landed).toBeTruthy();
        expect(Math.hypot(landed!.x - position.x, landed!.y - position.y)).toBeLessThan(0.15);
        expect(replayed).toEqual(landed);
      } else {
        expect(replayed).toEqual(position);
      }
    }
    expect(!!file.events.at(-1)?.after.models?.find(model => model.id === passenger)?.battleShocked).toBe(false);
    expect(file.events.at(-1)?.after.models?.find(model => model.id === '1-2-0-0')?.position).toBeNull();
  } finally {
    players.forEach(player => player.close());
    await Promise.all([first.dispose(), second.dispose()]);
  }
});
}
