import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { duelPositions, moveForDuel, chargeForDuel, fightDuel } from './agent-player-combat-actions';
import { competitiveArmies, deploymentPriority, playCompetitive } from './agent-player-competitive-actions';
import { realArmies, realDetachments } from './agent-player-real-rosters';
import { leaguePair } from './agent-player-listhammer';
import { observeMatch } from './agent-player-live-replay';
import { baseDistance, coherence, fitsZone, gridPositions, overlapsAt, replay, roster, validateTerrain, type Roster } from '@techlab/protocol';

const testProfilesEnabled = process.env.TECHLAB_PLAYER_TEST_PROFILES === '1';
const realProfilesEnabled = process.env.TECHLAB_PLAYER_REAL_ROSTERS === '1';
const leagueEnabled = process.env.TECHLAB_PLAYER_LEAGUE === '1';

test((testProfilesEnabled ? 'два экипированных TEST-ростера' : 'два реальных ростера') +
  ' проходят пять раундов на Armageddon и открывают повтор', async ({ browser, baseURL }, info) => {
  const file = process.env.TECHLAB_SAVED_ARMIES;
  test.skip(!file || process.env.TECHLAB_ARMAGEDDON_TEST !== '1', 'Нужны сохранённые ростеры и конфигурация Armageddon');
  test.setTimeout(180000);
  const series = process.env.TECHLAB_PLAYER_SERIES === '1';
  const variant = Number(process.env.TECHLAB_PLAYER_VARIANT ?? (series ? info.repeatEachIndex % 3 : 0));
  const testProfiles = testProfilesEnabled;
  const duel = testProfiles && process.env.TECHLAB_PLAYER_DUEL === '1';
  const testRoster = (faction: string): Roster => [2, 1].map((count, index) => ({
    name: 'TEST ' + faction + ' Patrol ' + index, models: [{ name: 'TEST Trooper ' + faction, count, movement: 6, wounds: 2,
      oc: 1, toughness: 4, save: 7, footprint: { shape: 'round', diameter: 32 },
      keywords: duel && index === 1 ? ['INFANTRY', 'Infiltrators'] : ['INFANTRY'], weapons: [
        { name: 'Short', count: 1, range: 2, attacks: 1, hit: 2, strength: 8, ap: 0, damage: 2, keywords: [] },
        { name: 'Long', count: 1, range: 60, attacks: 12, hit: 3, strength: 8, ap: 0, damage: 2,
          keywords: ['Lethal Hits', 'Sustained Hits 1', 'Twin-linked', 'Heavy', 'One Shot'] },
        { name: 'Blade', count: 1, range: null, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] },
      ] }],
  }));
  const competitive = leagueEnabled || realProfilesEnabled || process.env.TECHLAB_PLAYER_COMPETITIVE === '1';
  if (competitive) test.setTimeout(leagueEnabled ? 1_800_000 : 540000);
  const league = leagueEnabled ? leaguePair() : undefined;
  const armies = league ? league.map(row=>row.roster) : realProfilesEnabled ? realArmies() : competitive ? competitiveArmies() : testProfiles ? [testRoster('A'), testRoster('B')] :
    (JSON.parse(await readFile(file!, 'utf8')) as unknown[]).map(value => roster.parse(value));
  if (process.env.TECHLAB_PLAYER_SWAP === '1' || (series && info.repeatEachIndex % 2 === 1)) armies.reverse();
  const detachments = !testProfiles && process.env.TECHLAB_PLAYER_PROBE_DETACHMENTS === '1' ? armies.map(army =>
    army.some(unit => unit.name === 'Tyrannofex')
      ? {faction:'Tyranids', name:'Synaptic Nexus', stratagem:'Synaptic Channelling', excluded:['Ambush Predators','Counterpredation']}
      : {faction:'Emperor’s Children', name:'Slaanesh’s Chosen', stratagem:'Devoted Duellists', excluded:['Frenzied Host','Agonised Cacophony']}) : undefined;
  const width = Number(process.env.TECHLAB_PLAYER_VIEWPORT ?? (series && info.repeatEachIndex % 2 === 1 ? 900 : 1440));
  const resume = competitive && process.env.TECHLAB_COMPETITIVE_RESUME ? resolve(process.env.TECHLAB_COMPETITIVE_RESUME) : undefined;
  const contexts = await Promise.all([1, 2].map(seat => browser.newContext({ baseURL, viewport: { width, height: 1100 },
    storageState: resume ? join(resume,'seat-' + seat + '.json') : undefined })));
  contexts.forEach(context => context.setDefaultTimeout(15000));
  const [a, b] = await Promise.all(contexts.map(context => context.newPage()));
  const observe = leagueEnabled ? observeMatch(a) : undefined;
  const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
  const expectFacing = (token: Locator, degrees: number) => expect.poll(() => token.evaluate(element => {
    const transform = new DOMMatrixReadOnly(getComputedStyle(element).transform);
    return Math.round(Math.atan2(transform.b, transform.a) * 180 / Math.PI);
  })).toBe(degrees);
  try {
    await a.goto('/');
    if (resume) {
      await b.goto('/');
      const href = (await a.getByRole('link',{name:'Скачать повтор'}).getAttribute('href'))!;
      const loadReplay = async () => replay.parse(await (await a.request.get(href)).json());
      const readReplay = observe ? observe(loadReplay) : loadReplay;
      await playCompetitive([a,b], readReplay, resume, true);
      return;
    }
    await click(a, 'Создать комнату');
    await expect(a.getByLabel('Ссылка для второго игрока')).toBeVisible();
    console.log('Комната Игрока:', await a.getByRole('heading', { name: /^Комната / }).textContent());
    await b.goto(await a.getByLabel('Ссылка для второго игрока').inputValue());
    await click(b, 'Присоединиться');
    if (leagueEnabled&&process.env.TECHLAB_LEAGUE_SCRATCH) {
      const heading=await a.getByRole('heading',{name:/^Комната /}).innerText();
      const folder=join(process.env.TECHLAB_LEAGUE_SCRATCH,heading.split(' ').at(-1)!);
      await mkdir(folder,{recursive:true});
      await Promise.all(contexts.map((context,index)=>context.storageState({path:join(folder,'seat-'+(index+1)+'.json')})));
    }
    for (const [index, page] of [a, b].entries()) {
      const disposition = league?.[index].dispositions[0] ?? (index && !competitive ? 'Reconnaissance' : 'Take and Hold');
      await page.getByLabel('Открыть JSON ростера', { exact: true }).setInputFiles({
        name: 'roster.json', mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ roster: armies[index], dispositions: [disposition],
          detachments: league?.[index].detachments ??
            (realProfilesEnabled ? [realDetachments[index]] : detachments ? [detachments[index].name] : undefined) })),
      });
      await click(page, 'Подтвердить ростер');
      await expect(page.getByRole('radio', { name: disposition, exact: true })).toBeChecked();
    }
    await Promise.all([a,b].map(page => click(page, 'Подтвердить Force Disposition')));
    const oath='Code Chivalric · We vow to lay low the tyrant: Neurotyrant. Quality: with all our martial valour risen over all.';
    if(leagueEnabled) {
      const room=await a.getByRole('heading',{name:/^Комната /}).innerText();
      const folder=join('playtest','league','evidence','declarations');
      await mkdir(folder,{recursive:true});
      await writeFile(join(folder,room.split(' ').at(-1)!+'.json'),JSON.stringify({
        room,checkpoint:'Read Mission Objectives',declaredAt:new Date().toISOString(),player:2,oath,
        listIds:league!.map(row=>row.source.listUid),
      },null,2)+'\n');
    }
    const layoutChoice = a.getByLabel('Раскладка');
    const options = layoutChoice.locator('option[value^="armageddon-"]');
    await expect(options).toHaveCount(3);
    const id = (await options.nth(variant).getAttribute('value'))!;
    await layoutChoice.selectOption(id);
    console.log('Раскладка:', id);
    for (const page of [a, b]) await expect(page.getByLabel('Игровое поле').locator('.terrain-dense')).not.toHaveCount(0);
    await click(a, 'Ролл-офф за стороны');
    const chooser = (await a.getByText(/Сторону выбирает игрок/).innerText()).endsWith('1') ? a : b;
    await click(chooser, 'Выбрать защитника');
    for (const [index, page] of [a, b].entries()) {
      const decision = page.getByRole('dialog', { name: 'Выберите Tactical или Fixed' });
      await expect(decision).toBeVisible();
      await decision.getByLabel('Вторичные миссии').selectOption('fixed');
      await expect(decision.getByRole('button', { name: 'Подтвердить скрытый выбор' })).toBeDisabled();
      const fixed = decision.getByRole('checkbox');
      if (competitive) {
        await decision.getByRole('checkbox',{name:'Engage on All Fronts'}).check();
        await decision.getByRole('checkbox',{name:'Bring it Down'}).check();
      } else {
        await fixed.nth(0).check();
        await fixed.nth(1).check();
      }
      await expect(decision.getByRole('button', { name: 'Подтвердить скрытый выбор' })).toBeEnabled();
      if (!competitive && !(series && info.repeatEachIndex % 2 === 1 && index === 1)) {
        await decision.getByLabel('Вторичные миссии').selectOption('tactical');
      }
    }
    await Promise.all([a,b].map(page => click(page, 'Подтвердить скрытый выбор')));
    await Promise.all([a,b].map(page => click(page, 'Подтвердить формирования')));
    await expect(a.getByText(/^Выставляет игрок /)).toBeVisible();
    const href = (await a.getByRole('link', { name: 'Скачать повтор' }).getAttribute('href'))!;
    const loadReplay = async () => {
      const response = await a.request.get(href);
      expect(response.ok()).toBeTruthy();
      return replay.parse(await response.json());
    };
    const readReplay = observe ? observe(loadReplay) : loadReplay;
    let exported = await readReplay();
    let snapshot = exported.events.at(-1)!.after;
    expect(snapshot.layout).toMatchObject({ id, source: { version: '1.3' } });
    expect(snapshot.models?.map(model => model.owner)).toEqual(expect.arrayContaining([1, 2]));
    expect(snapshot.setup?.deployment?.next).toBe(snapshot.setup?.defender);
    const map = snapshot.layout!;
    const duelPlacement = duel ? duelPositions(snapshot, [
      snapshot.models!.find(model => model.id === '1-1-0-0')!,
      snapshot.models!.find(model => model.id === '2-1-0-0')!,
    ]) : undefined;
    const placements = Array.from({ length: 116 }, (_, x) =>
      Array.from({ length: 84 }, (_, y) => ({ x: 1 + x / 2, y: 1 + y / 2 }))).flat();
    let adjustedModel = false;
    let rotatedGrid = false;
    let rotatedSingle = false;
    let turnsOfDeployment = 0;
    let clickedThroughBadge = false;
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
      const duelPoint = duelPlacement?.get(anchor.id);
      if (duelPoint) candidate = { point: duelPoint, columns: 1 };
      function legalFormation(point: { x: number; y: number }, count: number) {
          const positions = gridPositions(members, point, count, facing);
          return members.every((model, index) => {
            const position = positions[index];
            const clearance = { ...model, width: model.width + 4, length: model.length + 4 };
            return fitsZone(clearance, position, facing, zone) && !overlapsAt(clearance, position, facing, models) &&
              !validateTerrain(map, clearance, position, facing, []).length;
          }) &&
            coherence(members.map((model, index) => ({ ...model, position: positions[index], angle: facing })));
      }
      const field = deploying.getByLabel('Игровое поле');
      if (process.env.TECHLAB_PLAYER_PROBE_BADGES === '1' && !clickedThroughBadge && turnsOfDeployment > 0) {
        const markerPoints = await field.evaluate(element => {
          const board = element.getBoundingClientRect();
          return Array.from(element.querySelectorAll('.unit-action-markers [role=img]')).flatMap(marker => {
            const rect = marker.getBoundingClientRect();
            return [.15, .5, .85].flatMap(x => [.15, .5, .85].map(y => ({
              x: (rect.left + rect.width * x - board.left) / board.width * 60,
              y: (rect.top + rect.height * y - board.top) / board.height * 44,
            })));
          });
        });
        for (const count of columns) {
          const origin = markerPoints.find(point => legalFormation(point, count));
          if (origin) { candidate = { point: origin, columns: count }; break; }
        }
        if (candidate) {
          clickedThroughBadge = true;
          console.log('Целевая постановка под значком статуса:', anchor.id, candidate.point);
        }
      }
      for (const count of candidate ? [] : columns) {
        const orderedPoints = competitive ? [...placements].sort((left,right) =>
          deploymentPriority(snapshot,anchor,left)-deploymentPriority(snapshot,anchor,right)) : placements;
        const origin = orderedPoints.find(point => legalFormation(point, count));
        if (origin) { candidate = { point: origin, columns: count }; break; }
      }
      expect(candidate, 'Позиция для ' + anchor.unit + ', игрок ' + owner).toBeDefined();
      await deploying.getByLabel('Модели вне поля').getByRole('button', { name: new RegExp(' ' + anchor.id + '$') }).click();
      if (members.length > 1) {
        const grid = deploying.getByRole('button', { name: 'Расставить отряд сеткой', exact: true });
        if (await grid.getAttribute('aria-pressed') !== 'true') await grid.click();
        await deploying.getByLabel('Моделей в ряду').fill(String(candidate!.columns));
      }
      const bounds = (await field.boundingBox())!;
      const position = candidate!.point;
      const point = { x: position.x / 60 * bounds.width, y: position.y / 44 * bounds.height };
      if (facing) {
        if (members.length > 1) await deploying.getByLabel('Моделей в ряду').blur();
        await field.hover({ position: point });
        await deploying.keyboard.press('KeyE');
        await expectFacing(field.locator('.deployment-preview').first(), 3);
        await deploying.keyboard.press('KeyQ');
        await expectFacing(field.locator('.deployment-preview').first(), 0);
        await deploying.keyboard.press('KeyE');
      }
      await field.hover({ position: point });
      const clickTargets = await field.evaluate((element, offset) => {
        const rect = element.getBoundingClientRect();
        return document.elementsFromPoint(rect.x + offset.x, rect.y + offset.y).slice(0, 4).map(hit => ({
          className: hit.getAttribute('class'), title: hit.getAttribute('title'), model: hit.getAttribute('data-board-model'),
        }));
      }, point);
      if (clickTargets[0]?.title || clickTargets[0]?.model || clickTargets[0]?.className?.includes('unit-action')) {
        console.log('Цель клика по свободному полю:', anchor.id, position, clickTargets);
        await deploying.screenshot({ path: info.outputPath('blocked-deployment-' + anchor.id + '.png') });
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
      snapshot = exported.events.at(-1)!.after;
      turnsOfDeployment++;
    }
    console.log('Отрядов развёрнуто:', turnsOfDeployment);
    if (process.env.TECHLAB_PLAYER_PROBE_BADGES === '1') expect(clickedThroughBadge).toBeTruthy();
    await a.screenshot({ path: info.outputPath('player-deployment.png') });
    if (!competitive) {
      expect(adjustedModel).toBeTruthy();
      expect(rotatedGrid).toBeTruthy();
    }
    expect(rotatedSingle).toBeTruthy();
    const live = snapshot.models!.filter(model => model.wounds > 0);
    expect(live.every(model => model.position !== null)).toBeTruthy();
    for (const page of [a, b]) {
      await expect(page.getByLabel('Игровое поле').locator('[data-board-model]')).toHaveCount(live.length);
    }
    const defender = snapshot.setup!.defender!;
    for (const page of defender === 1 ? [b, a] : [a, b]) await click(page, 'Пропустить передислокацию');
    await Promise.all([a,b].map(page => click(page, 'Подтвердить расстановку')));
    const first = (await a.getByText(/Первый ход · игрок/).innerText()).endsWith('1') ? a : b;
    const second = first === a ? b : a;
    if(leagueEnabled) {
      if(first!==b) await click(first,'Пропустить предбоевое действие');
      await b.getByLabel('Выполненное действие').fill(oath);
      await click(b,'Записать и передать очередь');
      for(const page of [a,b]) await click(page,'Пропустить предбоевое действие');
    } else for (const page of [first, second]) await click(page, 'Пропустить предбоевое действие');
    await expect.poll(async () => {
      const status = (await readReplay()).events.at(-1)!.after;
      return !!status.firstPlayer && !status.preBattle && status.scores?.[status.active]?.cp !== undefined;
    }).toBe(true);
    if (competitive) {
      const room = a.getByRole('heading', { name: /^Комната / });
      const leagueRoot = leagueEnabled ? process.env.TECHLAB_LEAGUE_SCRATCH : undefined;
      const output = leagueRoot ? join(leagueRoot, (await room.innerText()).split(' ').at(-1)!) : info.outputDir;
      await mkdir(output,{recursive:true});
      await Promise.all(contexts.map((context,index)=>context.storageState({path:join(output,'seat-'+(index+1)+'.json')})));
      if ((realProfilesEnabled || leagueEnabled) && process.env.TECHLAB_REAL_SETUP_ONLY === '1') {
        await Promise.all([a,b].map((page,index)=>page.screenshot({path:info.outputPath('mustered-seat-'+(index+1)+'.png')})));
        return;
      }
      await playCompetitive([a,b], readReplay, output);
      return;
    }
    const command = (await readReplay()).events.at(-1)!.after;
    if (command.missions?.players?.[command.active]?.mode === 'tactical') {
      const before = command.scores?.[command.active]?.cp ?? 0;
      await first.getByRole('button', { name: 'Заменить за 1 CP', exact: true }).first().click();
      const score = first.getByLabel('Счёт на столе').locator('.score-card.side-' + command.active);
      await expect(score.getByText((before - 1) + ' CP', { exact: true })).toBeVisible();
    }
    await click(first, 'Завершить фазу');
    await click(second, 'У меня реакция');
    await click(second, 'Завершить реакцию');
    await click(first, 'Подтвердить');
    await click(second, 'Подтвердить');
    await expect(first.getByRole('heading', { name: 'Фаза движения', exact: true })).toBeVisible();
    console.log('Раунд 1 · достигнута фаза движения');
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
    if (process.env.TECHLAB_PLAYER_PROBE_ARMIES === '1') {
      for (const [index, page] of [a, b].entries()) {
        const board = page.getByLabel('Игровое поле');
        const myArmy = page.getByRole('button', { name: 'Моя армия', exact: true });
        const zoom = page.getByRole('group', { name: 'Масштаб поля', exact: true });
        await myArmy.scrollIntoViewIfNeeded();
        const original = (await board.boundingBox())!;
        const originalZoom = await zoom.innerText();
        if (width === 1440) expect(original.width).toBeGreaterThan(900);
        for (const [my, title] of [[true, 'Моя армия'], [false, 'Армия соперника']] as const) {
          await click(page, title);
          const drawer = page.getByRole('complementary', { name: title, exact: true });
          const armyIndex = my ? index : 1 - index;
          const army = drawer.getByRole('complementary', { name: 'Ростер игрока ' + (armyIndex + 1) });
          await expect(army).toBeVisible();
          await expect(army.locator('.army-unit-card')).toHaveCount(armies[armyIndex].length);
          await army.getByText('Правила армии', { exact: true }).click();
          await expect(army.getByText('Загрузка справочника…', { exact: true }).first()).toBeHidden();
          await army.getByText('Стратагемы', { exact: true }).click();
          if (!testProfiles && process.env.TECHLAB_PLAYER_REQUIRE_CORE === '1') {
            const core = army.getByText('Основные', { exact: true });
            await expect(core).toBeVisible();
            await core.click();
            const reroll = army.getByRole('button', {name: /Command Re-roll/});
            await expect(reroll).toBeVisible();
            await reroll.hover();
            const tooltip = page.getByRole('tooltip').filter({hasText: 'Command Re-roll'});
            await expect(tooltip).toBeHidden();
            await reroll.click();
            await expect(tooltip).toBeVisible();
            await reroll.press('Escape');
            await expect(tooltip).toBeHidden();
            if (armies[armyIndex].some(unit => unit.name === 'Tyrannofex')) {
              await expect(army.getByRole('heading', {name: 'Tyranids', exact: true})).toBeVisible();
              await expect(army.getByRole('button', {name: 'Synapse', exact: true})).toBeVisible();
            }
          }
          if (detachments) {
            const expected = detachments[armyIndex];
            const enemy = detachments[1 - armyIndex];
            await army.getByText(expected.faction + ' · детачменты', {exact:true}).click();
            const strats = army.locator('details.army-reference').filter({has:page.getByText('Стратагемы',{exact:true})});
            await strats.getByText(expected.name, {exact:true}).click();
            await expect(strats.getByRole('button', {name:new RegExp(expected.stratagem)})).toBeVisible();
            for (const unexpected of [...expected.excluded, enemy.name, enemy.stratagem]) {
              await expect(army.getByText(unexpected,{exact:true})).toHaveCount(0);
            }
          }
          expect(await board.boundingBox()).toEqual(original);
          expect(await zoom.innerText()).toBe(originalZoom);
          await page.keyboard.press('Escape');
          await expect(drawer).toBeHidden();
          await expect(page.getByRole('button', { name: title, exact: true })).toBeFocused();
        }
        await myArmy.click();
        const ownDrawer = page.getByRole('complementary', { name: 'Моя армия', exact: true });
        if (process.env.TECHLAB_PLAYER_PROBE_DRAWER_SWITCH === '1') {
          const enemyButton = page.getByRole('button', { name: 'Армия соперника', exact: true });
          const enemyDrawer = page.getByRole('complementary', { name: 'Армия соперника', exact: true });
          const pointer = await enemyButton.evaluate(button => {
            const bounds = button.getBoundingClientRect();
            const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
            const hit = document.elementFromPoint(x,y);
            return {x,y,reachable:button.contains(hit),cover:hit?.closest('.table-drawer')?.getAttribute('aria-label')};
          });
          if (pointer.reachable) {
            await page.mouse.click(pointer.x,pointer.y);
            await expect(enemyDrawer).toBeVisible();
            await expect(ownDrawer).toBeHidden();
            await expect(enemyDrawer.getByRole('complementary', {name:'Ростер игрока ' + (2-index)})).toBeVisible();
            await myArmy.click();
            await expect(ownDrawer).toBeVisible();
            await expect(enemyDrawer).toBeHidden();
            expect(await board.boundingBox()).toEqual(original);
            expect(await zoom.innerText()).toBe(originalZoom);
            await page.screenshot({path:info.outputPath('drawer-direct-switch-seat-'+(index+1)+'.png')});
            console.log('Прямое переключение реестров в обе стороны при ширине',width,'игрок',index+1);
          } else {
            await page.screenshot({path:info.outputPath('drawer-switch-player-'+(index+1)+'.png')});
            console.log('Наблюдение UX: реестр перекрывает точку кнопки смены армии', pointer);
          }
        }
        const current = ownDrawer.locator('.army-unit-card').first();
        await current.hover();
        await expect(ownDrawer.getByRole('tooltip')).toBeVisible();
        await current.click();
        await expect(ownDrawer).toBeHidden();
        await click(page, 'Показать профиль');
        const profile = page.getByRole('complementary', { name: 'Показать профиль' });
        await expect(profile).toBeVisible();
        await page.screenshot({ path: info.outputPath('army-profile-seat-' + (index + 1) + '.png') });
        await page.keyboard.press('Escape');
        await expect(profile).toBeHidden();
        expect(await board.boundingBox()).toEqual(original);
        console.log('Реестры обеих армий и профиль, игрок', index + 1, 'ширина поля', original.width);
      }
    }
    if (series && info.repeatEachIndex === 2) {
      const width = (await field.boundingBox())!.width;
      await first.getByRole('button', { name: 'Увеличить масштаб поля', exact: true }).click();
      await expect.poll(async () => (await field.boundingBox())!.width).toBeGreaterThan(width);
      await first.getByRole('button', { name: 'Сбросить масштаб поля', exact: true }).click();
      await expect.poll(async () => (await field.boundingBox())!.width).toBeCloseTo(width, 0);
      console.log('Масштаб и возврат к исходной карте проверены в движении.');
    }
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
    if (await token.getAttribute('aria-pressed') !== 'true') await token.click();
    const activeDice = first.getByRole('region', { name: 'Кубики выбранной модели' });
    await activeDice.getByRole('button', { name: 'Добавить 4 D6' }).click();
    await activeDice.getByRole('button', { name: 'Бросить', exact: true }).click();
    await expect(second.getByRole('region', { name: 'Кубики соперника' })).toBeVisible();
    await first.reload();
    await expect(first.getByText(/На связи/)).toBeVisible();
    await expect(first.getByRole('button', { name: 'Очистить', exact: true }).first()).toBeEnabled();
    await first.getByRole('button', { name: 'Очистить', exact: true }).first().click();
    await expect(second.getByRole('region', { name: 'Кубики соперника' })).toHaveCount(0);
    await second.reload();
    await expect(second.getByText(/На связи/)).toBeVisible();
    await expect(second.getByRole('heading', { name: 'Фаза движения', exact: true })).toBeVisible();
    await expect(remote).toHaveAttribute('style', original!);
    const scoreButton = first.getByRole('button', { name: 'Управление счётом', exact: true });
    await scoreButton.scrollIntoViewIfNeeded();
    const boardBeforeScore = await field.boundingBox();
    await scoreButton.click();
    const drawer = first.getByRole('complementary', { name: 'Управление счётом', exact: true });
    await expect(drawer).toBeVisible();
    expect(await field.boundingBox()).toEqual(boardBeforeScore);
    await drawer.getByLabel('Основная миссия', { exact: true }).fill('3');
    await first.getByRole('button', { name: 'Записать VP', exact: true }).first().click();
    await expect(second.getByLabel('Счёт на столе').getByText(/3 основных/)).toBeVisible();
    await first.screenshot({ path: info.outputPath('player-movement-score.png') });
    await drawer.getByRole('button', { name: 'Закрыть счёт' }).click();
    await expect(scoreButton).toBeFocused();
    expect(await field.boundingBox()).toEqual(boardBeforeScore);
    for (let phase = 1; phase < 50; phase++) {
      const [active, opponent] = Math.floor(phase / 5) % 2 ? [second, first] : [first, second];
      if (phase === 1 && duel) await moveForDuel(active, readReplay);
      if (series && phase === 6) {
        const game = (await readReplay()).events.at(-1)!.after;
        const model = game.models!.filter(entry => entry.owner === game.active && entry.position && entry.wounds > 0)
          [info.repeatEachIndex % 4];
        const board = active.getByLabel('Игровое поле');
        const actor = board.locator('[data-board-model="' + model.id + '"]');
        await actor.click();
        const advance = active.getByRole('button', {name:'Advance · D6',exact:true});
        await expect(advance).toBeEnabled();
        await advance.click();
        const key = model.id.split('-').slice(0,2).join('-');
        await expect.poll(async () => (await readReplay()).events.at(-1)?.after.advances?.[key]?.roll).toBeGreaterThan(0);
        await expect(active.getByRole('button', {name:/^Advance \+[1-6]″$/})).toBeVisible();
        await click(active, 'Откатить последнее действие');
        await expect.poll(async () => (await readReplay()).events.at(-1)?.after.advances?.[key]).toBeUndefined();
        console.log('Advance и независимый откат игрока', game.active, model.id);
      }
      if (phase === 2 && process.env.TECHLAB_PLAYER_PROBE_SHOOTING === '1') {
        const game = (await readReplay()).events.at(-1)!.after;
        const selector = active.getByLabel('Оружие модели');
        const weapons = await selector.locator('option').evaluateAll(options => options.map(option => (option as HTMLOptionElement).value).filter(Boolean));
        const targetMenu = active.getByLabel('Целевой отряд');
        const targetIds = await targetMenu.locator('option').evaluateAll(options => options.map(option => (option as HTMLOptionElement).value).filter(Boolean));
        const unitKey = (id: string) => id.split('-').slice(0, 2).join('-');
        const options = weapons.flatMap(key => {
          const [attackerId, weaponIndex] = key.split(':');
          const [, unit, modelIndex] = attackerId.split('-').map(Number);
          const model = game.models?.find(entry => entry.id === attackerId);
          const weapon = game.armies?.[game.active]?.[unit]?.models[modelIndex]?.weapons?.[Number(weaponIndex)];
          if (!model?.position || !weapon?.range) return [];
          return targetIds.map(targetId => ({
            key, targetId, weapon, shooter: model.name,
            distance: Math.min(...game.models!.filter(target => target.wounds > 0 && target.position && unitKey(target.id) === unitKey(targetId)).map(target => baseDistance(model, target))),
          }));
        }).filter(option => Number.isFinite(option.distance));
        const far = options.find(option => option.distance > option.weapon.range! + 2);
        if (far) {
          await selector.selectOption(far.key);
          const farOption = targetMenu.locator('option[value="' + far.targetId + '"]');
          const available = await farOption.evaluate(option => !(option as HTMLOptionElement).disabled).catch(() => false);
          if (available) {
            await targetMenu.selectOption(far.targetId);
            await click(active, 'Предложить стрельбу');
            await expect(active.getByRole('alert').filter({ hasText: 'Цель вне дальности оружия' })).toBeVisible();
            await active.screenshot({ path: info.outputPath('out-of-range-target.png'), fullPage: true });
            console.log('Наблюдение UX: цель', far.targetId, 'на дистанции', far.distance.toFixed(1), 'доступна для', far.shooter, '·', far.weapon.name, 'с дальностью', far.weapon.range);
          } else {
            await expect(farOption).toBeDisabled();
            await expect(farOption).toContainText('вне дальности');
            await expect(active.getByRole('button', { name: 'Предложить стрельбу' })).toBeDisabled();
            await active.screenshot({ path: info.outputPath('out-of-range-target-disabled.png'), fullPage: true });
            console.log('Цель на', far.distance.toFixed(1), 'видна с расстоянием, но недоступна для', far.weapon.name, 'с пределом', far.weapon.range);
          }
        }
        const near = options.find(option => option.distance <= option.weapon.range! - 1 && option.distance > 3 &&
          (!duel || option.targetId.split('-')[1] === '0'));
        if (near) {
          await selector.selectOption(near.key);
          await targetMenu.selectOption(near.targetId);
          await click(active, 'Предложить стрельбу');
          await expect(opponent.getByRole('dialog', { name: 'Стрельба', exact: true })).toBeVisible();
          await click(opponent, 'Подтвердить');
          await expect.poll(async () => (await readReplay()).events.at(-1)?.after.lastShot?.weapon).toBe(near.weapon.name);
          console.log('Стрельба разыграна:', near.weapon.name);
        }
      }
      if (phase === 3 && process.env.TECHLAB_PLAYER_PROBE_CHARGE === '1') {
        const game = (await readReplay()).events.at(-1)!.after;
        const attackers = active.getByLabel('Атакующий отряд');
        const targets = active.getByLabel('Цель чарджа');
        const ownId = (await attackers.locator('option').nth(1).getAttribute('value'))!;
        await attackers.selectOption(ownId);
        const unitKey = (id: string) => id.split('-').slice(0, 2).join('-');
        const targetIds = await targets.locator('option').evaluateAll(options => options.map(option => (option as HTMLOptionElement).value).filter(Boolean));
        const own = game.models!.filter(model => model.position && model.wounds > 0 && unitKey(model.id) === unitKey(ownId));
        const choices = targetIds.map(id => ({id, distance: Math.min(...own.flatMap(attacker => game.models!
          .filter(target => target.position && target.wounds > 0 && unitKey(target.id) === unitKey(id))
          .map(target => baseDistance(attacker, target))))}));
        const far = choices.find(option => Number.isFinite(option.distance) && option.distance > 14);
        expect(far).toBeDefined();
        const option = targets.locator('option[value="' + far!.id + '"]');
        if (await option.isDisabled()) {
          await expect(option).toContainText('вне 12″');
          await expect(active.getByRole('button', {name:'Бросить 2D6', exact:true})).toBeDisabled();
          console.log('Далёкая цель чарджа недоступна до броска:', far!.distance.toFixed(1));
        } else {
          await targets.selectOption(far!.id);
          await click(active, 'Бросить 2D6');
          await expect(active.getByRole('alert').filter({hasText:'Выберите цель в пределах 12″'})).toBeVisible();
          console.log('Наблюдение UX: цель чарджа доступна на расстоянии', far!.distance.toFixed(1), 'дюйма.');
        }
        await active.screenshot({path:info.outputPath('charge-distance-target.png'),fullPage:true});
      }
      if (phase === 3 && duel) expect(await chargeForDuel(active, readReplay)).toBeTruthy();
      if (phase % 5 === 4 && duel) {
        const fought = await fightDuel([a, b], readReplay, phase === 4 ? info.outputPath('melee-target.png') : undefined);
        if (phase === 4) expect(fought).toBeTruthy();
      }
      await click(active, 'Завершить фазу');
      if (phase === 10 && series && info.repeatEachIndex === 3) {
        const proposal = opponent.getByRole('dialog', { name: 'Завершение фазы' });
        await expect(proposal).toBeVisible();
        await proposal.getByRole('button', { name: 'Отменить предложение' }).click();
        await expect(proposal).toHaveCount(0);
        await click(active, 'Завершить фазу');
        console.log('Соперник отменил переход; фаза предложена повторно и будет подтверждена.');
      }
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
      if (phase % 10 === 9) console.log('Завершён боевой раунд', (phase + 1) / 10);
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
    const survivors = exported.events.at(-1)?.after.models?.filter(model => model.wounds > 0 && model.position).length ?? 0;
    await expect(viewer.getByLabel('Игровое поле').locator('[data-board-model]')).toHaveCount(survivors);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
