import { expect, type Page } from '@playwright/test';
import { baseDistance, currentFightMovement, enemyWithin, overlapsAt, touchesZone, validateTerrain, fightOrder, movementPhaseKey, type Snapshot } from '@techlab/protocol';

type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;
type Layout = NonNullable<Snapshot['layout']>;
type Reader = () => Promise<{ events: { after: Snapshot }[] }>;
const latest = async (read: Reader) => (await read()).events.at(-1)!.after;
type Opponents = [Model, Model];
const unitKey = (id: string) => id.split('-').slice(0, 2).join('-');
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

function towards(source: Point, target: Point, distance: number): Point {
  const total = Math.hypot(target.x-source.x, target.y-source.y);
  return {x:source.x+(target.x-source.x)*distance/total,y:source.y+(target.y-source.y)*distance/total};
}

function approach(layout: Layout, moving: Model, target: Model, positions: Model[]) {
  for (const gap of [2.35, 2.45, 2.65, 2.85, 3.05, 3.25]) {
    const distance = baseDistance(moving,target)-gap;
    if (distance<=0 || distance>moving.movement-0.2) continue;
    const position = towards(moving.position!,target.position!,distance);
    const chargePosition = towards(moving.position!,target.position!,baseDistance(moving,target)-1.7);
    const pilePosition = towards(moving.position!,target.position!,baseDistance(moving,target)-1.2);
    const clearance = {...moving,width:moving.width+3,length:moving.length+3};
    if (!overlapsAt(moving,position,moving.angle??0,positions) &&
      !enemyWithin(moving,position,moving.angle??0,positions,2.12,5) &&
      [position,chargePosition,pilePosition].every(point =>
        !validateTerrain(layout,clearance,point,moving.angle??0,[]).length)) return position;
  }
}

export function duelPositions(snapshot: Snapshot, models: Opponents) {
  const layout = snapshot.layout!;
  const [first, second] = models;
  const points = Array.from({length: 61},(_,x)=>Array.from({length:73},(_,y)=>({x:15+x*.5,y:4+y*.5}))).flat();
  const valid = (model: Model) => points.filter(position => {
    const zone = model.owner===snapshot.setup!.defender ? layout.zones!.attacker : layout.zones!.defender;
    return !touchesZone(model,position,0,zone,8.25) && !validateTerrain(layout,model,position,0,[]).length;
  });
  const secondPoints = valid(second);
  for (const a of valid(first)) for (const b of secondPoints) {
    const distance = Math.hypot(a.x-b.x,a.y-b.y);
    if (distance<9.55 || distance>9.9) continue;
    const opponents: Opponents = [{...first,position:a},{...second,position:b}];
    if (approach(layout,opponents[0],opponents[1],opponents) && approach(layout,opponents[1],opponents[0],opponents)) {
      return new Map([[first.id,a],[second.id,b]]);
    }
  }
  throw new Error('Нет пары стартовых точек для дуэли Infiltrators');
}

export async function commitModelPosition(page: Page, unit: Model, position: Point, reform?: string, wholeUnit = false) {
  if (process.env.TECHLAB_PLAYER_LEAGUE==='1') {
    const collapse=page.getByRole('complementary',{name:'Панель кубов'}).getByRole('button',{name:'Свернуть',exact:true});
    if(await collapse.isVisible())await collapse.click();
  }
  const board = page.getByLabel('Игровое поле');
  const token = board.locator('[data-board-model="'+unit.id+'"]');
  if (await token.getAttribute('aria-pressed') !== 'true') await token.click();
  if (reform) await click(page,reform);
  if (reform === 'Pile In' || reform === 'Сближение Overrun') {
    const control = board.getByRole('button', { name: /^Подтвердить цели Pile In/ });
    if (await control.isVisible()) {
      await board.locator('.is-charge-target').first().click();
      await control.click();
    }
  }
  const charge = board.getByRole('button', { name: 'Подтвердить чардж', exact: true });
  const charging = await charge.isVisible();
  if (wholeUnit) {
    if (charging) {
      const together = board.getByRole('button', { name: 'Двигать весь отряд', exact: true });
      if (await together.getAttribute('aria-pressed') !== 'true') await together.click();
    } else {
      const together=page.getByLabel('Перенести весь отряд');
      if(!await together.isChecked())await together.press('Space');
    }
  }
  await token.scrollIntoViewIfNeeded();
  const bounds = (await board.boundingBox())!;
  const point = {x:position.x*bounds.width/60,y:position.y*bounds.height/44};
  const start = (await token.boundingBox())!;
  await page.mouse.move(start.x + start.width/2, start.y + start.height/2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + point.x, bounds.y + point.y, {steps:6});
  await page.mouse.up();
  if (reform) await page.getByRole('button', { name: 'Применить перестроение', exact: true }).click();
  if (charging) await charge.click();
}

export async function moveForDuel(page: Page, read: Reader) {
  const game = await latest(read);
  const moving = game.models!.find(model=>model.id===game.active+'-1-0-0')!;
  const target = game.models!.find(model=>model.id!==moving.id && model.id.endsWith('-1-0-0'))!;
  const position = approach(game.layout!,moving,target,game.models!);
  expect(position,'Нет шага движения к дуэли').toBeDefined();
  await commitModelPosition(page,moving,position!);
  await expect.poll(async()=>baseDistance((await latest(read)).models!.find(model=>model.id===moving.id)!,target)).toBeLessThan(3.5);
}

export async function chargeForDuel(page: Page, read: Reader) {
  const game = await latest(read);
  const moving = game.models!.find(model=>model.id===game.active+'-1-0-0')!;
  const target = game.models!.find(model=>model.id!==moving.id && model.id.endsWith('-1-0-0'))!;
  await declareChargeOnBoard(page, moving.id, target.id);
  await expect.poll(async()=>(await latest(read)).charges?.[unitKey(moving.id)]?.dice).toBeDefined();
  const charge = (await latest(read)).charges![unitKey(moving.id)];
  if (charge.moved) {
    console.log('Чардж законно не состоялся:',charge.dice);
    return false;
  }
  const distance = baseDistance(moving,target) - 1.75;
  const position = towards(moving.position!,target.position!,distance);
  expect(validateTerrain(game.layout!,moving,position,moving.angle??0,[])).toEqual([]);
  await commitModelPosition(page,moving,position);
  await expect.poll(async()=>(await latest(read)).charges?.[unitKey(moving.id)]?.moved).toBeTruthy();
  const placed = (await latest(read)).models!.find(model=>model.id===moving.id)!;
  expect(baseDistance(placed,target)).toBeLessThan(2);
  console.log('Чардж перемещён в бой:',moving.id,target.id,charge.dice);
  return true;
}

export async function declareChargeOnBoard(page: Page, attacker: string, target: string) {
  const board = page.locator('.battlefield');
  const source = board.locator('[data-board-model="' + attacker + '"]');
  if (await source.getAttribute('aria-pressed') !== 'true') await source.click();
  await board.getByRole('button', { name: 'Чардж', exact: true }).click();
  await board.getByRole('button', { name: 'Бросить 2D6', exact: true }).click();
  const enemy = board.locator('[data-board-model="' + target + '"]');
  const confirm = board.getByRole('button', { name: 'Подтвердить цели (0)', exact: true });
  const failed = board.getByText(/провален: недостаточная дальность/);
  await expect(confirm.or(failed).first()).toBeVisible();
  if (await failed.isVisible()) return;
  if (!(await enemy.getAttribute('class'))?.includes('is-charge-target')) {
    await board.getByRole('button', { name: 'Завершить без перемещения', exact: true }).click();
    return;
  }
  await enemy.click();
  await board.getByRole('button', { name: 'Подтвердить цели (1)', exact: true }).click();
}

export async function fightDuel(pages: [Page,Page], read: Reader, evidence?: string) {
  let game = await latest(read);
  let move = currentFightMovement(game);
  if (!move) return false;
  const charging = game.active;
  const moving = game.models!.find(model=>model.id===charging+'-1-0-0')!;
  const target = game.models!.find(model=>model.id!==moving.id && model.id.endsWith('-1-0-0'))!;
  const approach = towards(moving.position!,target.position!,.45);
  if (moving.wounds > 0 && target.wounds > 0 && move.step === 'pileIn' && move.next === charging &&
    !overlapsAt(moving,approach,moving.angle??0,game.models!) &&
    !validateTerrain(game.layout!,moving,approach,moving.angle??0,[]).length) {
    await commitModelPosition(pages[charging-1],moving,approach,'Pile In');
    await expect.poll(async()=>(await latest(read)).fightMovement?.pileIn.moved).toContain(unitKey(moving.id));
  }
  for (let i=0;i<2 && move?.step === 'pileIn';i++) {
    const page = pages[move.next-1];
    const before = game.fightMovement?.phase === movementPhaseKey(game) ? game.fightMovement.pileIn.passes.length : 0;
    await click(page,'Завершить шаг');
    await expect.poll(async()=>(await latest(read)).fightMovement?.pileIn.passes.length).toBeGreaterThan(before);
    game=await latest(read);
    move=currentFightMovement(game);
  }
  for (let i=0;i<2 && fightOrder(game).next;i++) {
    const next = fightOrder(game).next!;
    const attacker = next === moving.owner ? moving : target;
    const defender = next === moving.owner ? target : moving;
    const acting = pages[next-1], responding=pages[2-next];
    if (defender.wounds <= 0) {
      await acting.getByText('Записать бой вручную', {exact:true}).click();
      await acting.getByLabel('Результат или причина отсутствия атак').fill('В зоне боя нет живого противника');
      await click(acting,'Записать бой');
      await expect.poll(async()=>(await latest(read)).fighting?.used).toContain(unitKey(attacker.id));
      game=await latest(read);
      continue;
    }
    const attacks = acting.getByLabel('Оружие модели');
    await attacks.selectOption(attacker.id+':2');
    const targetMenu = acting.getByLabel('Целевой отряд');
    const far = game.models!.find(model => model.owner === defender.owner && model.position && model.wounds > 0 &&
      model.id.includes('-0-0-') && baseDistance(attacker,model) > 5);
    if (far && evidence && process.env.TECHLAB_PLAYER_PROBE_MELEE_TARGET === '1') {
      const option = await targetMenu.locator('option').evaluateAll((options, id) => {
        const entry = (options as HTMLOptionElement[]).find(option => option.value.startsWith(id));
        return entry && {value:entry.value, disabled:entry.disabled};
      }, unitKey(far.id)+'-');
      if (option && !option.disabled) {
        await targetMenu.selectOption(option.value);
        await click(acting,'Предложить ближний бой');
        await expect(acting.getByRole('alert').filter({hasText:'Модель вне зоны боя выбранного отряда'})).toBeVisible();
        await acting.screenshot({path:evidence, fullPage:true});
        console.log('Наблюдение UX: дальняя цель ближнего боя доступна:', option.value, baseDistance(attacker,far).toFixed(1));
      } else if (option) {
        await expect(targetMenu.locator('option[value="'+option.value+'"]')).toBeDisabled();
        await acting.screenshot({path:evidence, fullPage:true});
        console.log('Дальняя цель ближнего боя недоступна до отправки:',option.value,baseDistance(attacker,far).toFixed(1));
      }
    }
    await targetMenu.selectOption(defender.id);
    await click(acting,'Предложить ближний бой');
    await expect(responding.getByRole('dialog',{name:'Ближний бой',exact:true})).toBeVisible();
    await click(responding,'Подтвердить');
    await expect.poll(async()=>(await latest(read)).fighting?.used).toContain(unitKey(attacker.id));
    game=await latest(read);
  }
  move=currentFightMovement(game);
  for (let i=0;i<2 && move?.step==='consolidate';i++) {
    const before=game.fightMovement?.consolidate.passes.length??0;
    await click(pages[move.next-1],'Завершить шаг');
    await expect.poll(async()=>(await latest(read)).fightMovement?.consolidate.passes.length).toBeGreaterThan(before);
    game=await latest(read);
    move=currentFightMovement(game);
  }
  console.log('Сближение, взаимные атаки и консолидация:',game.fighting?.used);
  return !!game.fighting?.used.length;
}
