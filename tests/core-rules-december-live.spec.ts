import { readFileSync } from "node:fs";
import pg from 'pg';
import { expect, test, type Page, type Browser } from '@playwright/test';
import { initial, missionPack, type Roster, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { connect } from './room-client';

test.skip(process.env.TECHLAB_CORE_BROWSER_AUDIT !== '1', 'Requires isolated browser audit configuration and database');

const profile = (name: string, keywords: string[], extras: Partial<Roster[number]['models'][number]> = {}): Roster[number] =>
  ({name, models:[{name,count:1,movement:8,wounds:8,oc:2,save:3,toughness:5,leadership:7,keywords,footprint:{shape:'round',diameter:25.4},...extras}]});
const plain = { id:'core-audit', name:'Core rules board', terrain:[],objectives:[] };
function seed(one:Roster,two:Roster, positions:number[], patch:Partial<Snapshot> = {}) {
  let state=applyAction(initial,[],1,{type:'setRoster',roster:one}).state;
  state=applyAction(state,[],2,{type:'setRoster',roster:two}).state;
  return {...state,layout:plain,firstPlayer:1 as const,active:1 as const,phase:1,
    models:state.models!.map((model,i)=>({...model,position:{x:positions[i],y:19}})), ...patch} as Snapshot;
}
async function room(browser:Browser,baseURL:string,state:Snapshot, run:(p:Page,q:Page,live:Awaited<ReturnType<typeof connect>>)=>Promise<void>) {
  const contexts=await Promise.all([1,2].map(()=>browser.newContext({baseURL,viewport:{width:1440,height:1050}})));
  contexts.forEach(c=>c.setDefaultTimeout(6500));
  const pgPool=new pg.Pool({connectionString:process.env.DATABASE_URL});
  let live:Awaited<ReturnType<typeof connect>>|undefined;
  try {
    const c=await contexts[0].request.post('/api/create'); expect(c.ok()).toBeTruthy();
    const a=await c.json(), code=a.code;
    const j=await contexts[1].request.post('/api/join',{data:{code}}); expect(j.ok()).toBeTruthy();
    const b=await j.json();
    await pgPool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1',[code,state]);
    for (const [i, session] of [a,b].entries()) await contexts[i].addInitScript(s=>localStorage.setItem('techlab-session',JSON.stringify(s)),session);
    const [p,q]=await Promise.all(contexts.map(c=>c.newPage()));
    await Promise.all([p.goto('/'),q.goto('/')]);
    await expect(p.getByText('На связи',{exact:true})).toBeVisible();
    await expect(q.getByText('На связи',{exact:true})).toBeVisible();
    live=await connect(contexts[0].request,baseURL,code);
    await run(p,q,live);
  } finally { live?.close(); await Promise.allSettled([...contexts.map(c=>c.close()),pgPool.end()]); }
}
async function drag(p:Page,id:string,x:number,y=19) {
  const board=p.getByLabel('Игровое поле');
  const token=board.locator('[data-board-model="'+id+'"]');
  await token.scrollIntoViewIfNeeded();
  const [b,t]=await Promise.all([board.boundingBox(),token.boundingBox()]);
  expect(b && t).toBeTruthy();
  await p.mouse.move(t!.x+t!.width/2,t!.y+t!.height/2);
  await p.mouse.down();
  await p.mouse.move(b!.x+b!.width*x/60,b!.y+b!.height*y/44,{steps:8});
  await p.mouse.up();
}
for (const [variant,target,allowed] of [
 ['через дружественную технику',25,true],
 ['остановка на базе дружественной техники',22,false],
 ['через вражескую технику',25,false],
 ['выход за Movement',31,false],
] as const) test('Normal Move: '+variant,async ({browser,baseURL},info)=>{
  const enemy=variant.startsWith('через вражескую');
  const own=[profile('Танк',['VEHICLE']),...(enemy?[]:[profile('Свой блокирующий танк',['VEHICLE'])])];
  const foes=[profile('Вражеский танк',['VEHICLE'])];
  await room(browser,baseURL!,seed(own,foes,enemy?[20,22]:[20,22,43]),async (p,q,live)=>{
    const mover='1-0-0-0';
    const mirrored=q.getByLabel('Игровое поле').locator('[data-board-model="'+mover+'"]');
    const before=await mirrored.getAttribute('style');
    const version=live.current().version;
    await drag(p,mover,target,variant.startsWith('выход')?25:19);
    if (allowed) {
      await expect(mirrored).not.toHaveAttribute('style',before!);
      await expect.poll(()=>live.current().snapshot.models!.find(m=>m.id===mover)!.position!.x).toBeGreaterThan(24);
      expect(live.current().version).toBe(version+1);
    } else {
      if (enemy) await expect(p.getByRole('alert').or(p.getByRole('status').filter({hasText:/пересеч|лимит|противника|движен/i})).first()).toBeVisible();
      const actual=live.current().snapshot.models!.find(m=>m.id===mover)!;
      console.log(JSON.stringify({variant,position:actual.position,used:actual.movementUsed,version:live.current().version}));
      if (variant.startsWith('выход')) expect(Math.hypot(actual.position!.x-20,actual.position!.y-19)).toBeLessThanOrEqual(8.02);
      else if(enemy) expect(actual.position!.x).toBe(20);
      else {
        await expect.poll(()=>live.current().snapshot.models![0].position?.x).toBeCloseTo(22,1);
        await p.getByRole('button',{name:'Завершить фазу',exact:true}).click();
        await expect(p.getByRole('alert').filter({hasText:/Пересечение с моделью/i}).first()).toBeVisible();
        expect(live.current().snapshot.phase).toBe(1);
        expect(live.current().snapshot.pending).toBeNull();
      }
    }
    await p.screenshot({path:info.outputPath('board.png')});
  });
});
for (const stealth of [false,true]) test('Ignores Cover '+(stealth?'сохраняет штраф Stealth':'оставляет BS без штрафа против цели без Stealth'),async({browser,baseURL},info)=>{
  const weapon={name:'Тестовая винтовка',count:1,range:24 as const,attacks:8,hit:3,strength:4,ap:-1,damage:1,keywords:['Ignores Cover']};
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[weapon]})],
    [profile('Цель',['INFANTRY'],{rules:stealth?['Stealth']:[]})],[20,28],{phase:2});
  await room(browser,baseURL!,state,async(p,q,live)=>{
    await drag(p,'1-0-0-0',28);
    const whole=p.getByRole('button',{name:'Вся стрельба отряда',exact:true});
    if(await whole.isVisible())await whole.click();
    await p.getByRole('complementary',{name:'Черновик атаки'}).getByRole('button',{name:'Рассчитать',exact:true}).click();
    await q.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(stealth?4:3);
    await p.screenshot({path:info.outputPath('shot.png')});
  });
});

test('Command: Battle-shock при ровно половине ран, 2D6 и одинаковый итог у обоих игроков',async({browser,baseURL},info)=>{
  const state=seed([profile('Раненый отряд',['INFANTRY'],{leadership:9}),profile('Целый отряд',['INFANTRY'])],
    [profile('Противник',['INFANTRY'])],[20,24,40],{phase:0,commandBattleShockStep:'1:1:0',scores:{1:{cp:1,primary:0,secondary:0}}});
  state.models![0].wounds=4;
  await room(browser,baseURL!,state,async(p,q,live)=>{
    const prompt=p.getByRole('dialog',{name:'Проверка Battle-shock',exact:true});
    await expect(prompt).toContainText('Раненый отряд');
    await prompt.getByRole('button',{name:'Бросить 2D6',exact:true}).click();
    const report=q.getByRole('dialog',{name:'Результат Battle-shock',exact:true});
    await expect(report).toBeVisible();
    const audit=live.current().snapshot.battleShockResults!;
    expect(audit).toHaveLength(1);
    expect(audit[0].dice).toHaveLength(2);
    expect(audit[0].passed).toBe(audit[0].dice[0]+audit[0].dice[1]-audit[0].penalty>=9);
    expect(Boolean(live.current().snapshot.models![0].battleShocked)).toBe(!audit[0].passed);
    expect(live.current().snapshot.models![1].battleShocked).toBeFalsy();
    await expect(report).toContainText(audit[0].passed?'Проверка пройдена':'Проверка провалена');
    await q.screenshot({path:info.outputPath('battle-shock.png')});
  });
});

test('Раунд: оба игрока подтверждают каждую фазу, после фазы боя меняется активный игрок',async({browser,baseURL},info)=>{
  const state=seed([profile('Первый',['INFANTRY'])],[profile('Второй',['INFANTRY'])],[20,42],{phase:0,round:2});
  await room(browser,baseURL!,state,async(p,q,live)=>{
    for(let phase=0;phase<5;phase++){
      await p.getByRole('button',{name:'Завершить фазу',exact:true}).click();
      await p.getByRole('button',{name:'Подтвердить',exact:true}).click();
      await expect(q.getByText('Подтверждения 1/2',{exact:true})).toBeVisible();
      expect(live.current().snapshot.phase).toBe(phase);
      await q.getByRole('button',{name:'Подтвердить',exact:true}).click();
      await expect.poll(()=>[live.current().snapshot.phase,live.current().snapshot.active]).toEqual(phase<4?[phase+1,1]:[0,2]);
    }
    await expect(q.getByRole('heading',{name:'Командная фаза',exact:true})).toBeVisible();
    await q.screenshot({path:info.outputPath('handover.png')});
  });
});

test('Charge: бросок 2D6, нельзя подтвердить вне Engagement Range, допустимый путь подтверждается',async({browser,baseURL},info)=>{
  const state=seed([profile('Штурмовой отряд',['INFANTRY'])],[profile('Цель чарджа',['INFANTRY']),profile('Дальняя цель',['INFANTRY'])],
    [20,23.5,50],{phase:3});
  await room(browser,baseURL!,state,async(p,q,live)=>{
    const board=p.getByLabel('Игровое поле');
    await board.locator('[data-board-model="1-0-0-0"]').click();
    await p.getByRole('button',{name:'Чардж',exact:true}).click();
    const roll=p.getByRole('button',{name:/^Бросить 2D6/});
    if(await roll.isDisabled()) await board.locator('[data-board-model="2-0-0-0"]').click();
    await roll.click();
    await expect.poll(()=>live.current().snapshot.charges?.['1-0']?.dice?.length).toBe(2);
    const charge=live.current().snapshot.charges!['1-0'];
    if(charge.dice[0]+charge.dice[1]===2){
      expect(charge.failed).toBe(true);
      expect(live.current().snapshot.models![0].position?.x).toBe(20);
      return;
    }
    const choose=p.getByRole('button',{name:/^Подтвердить цели/});
    if(await choose.isVisible()){
      await board.locator('[data-board-model="2-0-0-0"]').click();
      await choose.click();
    }
    await drag(p,'1-0-0-0',20.2);
    const confirm=p.getByRole('button',{name:'Подтвердить чардж',exact:true});
    if(await confirm.isEnabled()) await confirm.click();
    await expect(p.getByText(/Engagement Range|зону боя|цели чарджа/i).first()).toBeVisible();
    expect(live.current().snapshot.charges?.['1-0']?.moved).toBeFalsy();
    const warning=p.getByRole('dialog',{name:'Ошибка игры',exact:true}).getByRole('button',{name:'Понятно',exact:true});
    if(await warning.isVisible())await warning.click();
    const collapse=p.getByRole('dialog').getByRole('button',{name:'Свернуть',exact:true});
    if(await collapse.isVisible())await collapse.click();
    const reset=p.getByRole('button',{name:'Сбросить позиции',exact:true});
    if(await reset.isVisible())await reset.click();
    await drag(p,'1-0-0-0',22.2);
    await confirm.click();
    await expect.poll(()=>live.current().snapshot.charges?.['1-0']?.successful).toBe(true);
    await expect(q.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
    await q.screenshot({path:info.outputPath('charge.png')});
  });
});

for(const [count,x,expected] of [[1,24.5,'error'],[2,24.5,'error'],[2,22.5,'ack']] as const)
test('Emergency actual WS: '+count+' модель(и), x='+x,async({browser,baseURL},info)=>{
  const state=seed([profile('Транспорт',['VEHICLE','TRANSPORT'],{transport:{capacity:6,accepts:['INFANTRY']}}),
    profile('Пассажир',['INFANTRY'],{count})],[profile('Противник',['INFANTRY'])],count===1?[20,24,45]:[20,24,24,45],{phase:2,active:2});
  state.models![0].wounds=0;
  state.models!.slice(1,1+count).forEach(model=>model.position=null);
  state.setup={sideWinner:1,defender:1,ready:[1,2],formations:{
    1:{reserves:[],passengers:[{unit:1,transport:'1-0-0-0'}]},2:{reserves:[],passengers:[]},
  }};
  state.deadlyDemise=['1-0-0-0'];
  state.emergencyDisembarkHazards={'1-0-0-0:1-1':true};
  await room(browser,baseURL!,state,async(p,q,live)=>{
    const before=live.current();
    const message=await p.evaluate(({code,version,count,x})=>new Promise<{type:string,error?:string}>((resolve,reject)=>{
      const ws=new WebSocket(location.origin.replace('http','ws')+'/api/rooms/'+code+'/live');
      const id=crypto.randomUUID();
      const timer=setTimeout(()=>{ws.close();reject(new Error('no reply'));},4500);
      ws.onopen=()=>ws.send(JSON.stringify({id,version,action:{type:'arriveUnit',id:'1-1-0-0',placements:Array.from({length:count},(_,i)=>({id:'1-1-0-'+i,position:{x,y:19+1.2*i},angle:0}))}}));
      ws.onmessage=event=>{const data=JSON.parse(event.data); if(data.id===id){clearTimeout(timer);ws.close();resolve({type:data.type,error:data.error});}};
    }),{code:before.code,version:before.version,count,x});
    console.log('Emergency reply', JSON.stringify({count,x,expected,message}));
    if(message.type==='ack'){
      await expect.poll(()=>live.current().snapshot.models!.find(m=>m.id==='1-1-0-0')!.position?.x).toBe(x);
      for(let i=0;i<count;i++){
        expect(live.current().snapshot.models!.find(m=>m.id==='1-1-0-'+i)!.position?.x).toBe(x);
        await expect(q.locator('[data-board-model="1-1-0-'+i+'"]')).toBeVisible();
      }
      await q.screenshot({path:info.outputPath('emergency-live.png')});
    } else {
      expect(live.current().version).toBe(before.version);
      expect(message.error).toMatch(/в пределах 3″ от транспорта/);
    }
    expect(message.type).toBe(expected);
  });
});

for(const keyword of ['INFANTRY','VEHICLE'] as const)
test('Dense terrain: '+keyword,async({browser,baseURL},info)=>{
  const state=seed([profile('Проверяемая модель',[keyword])],[profile('Противник',['INFANTRY'])],[20,43]);
  state.layout={...plain,terrain:[{name:'Глухая стена',category:'dense',height:4,
    polygon:[{x:22,y:16},{x:23,y:16},{x:23,y:22},{x:22,y:22}],platforms:[]}]};
  await room(browser,baseURL!,state,async(p,q,live)=>{
    await drag(p,'1-0-0-0',25);
    if(keyword==='INFANTRY') await expect.poll(()=>live.current().snapshot.models![0].position?.x).toBeGreaterThan(24);
    else {
      await expect(p.getByText(/твёрд|препятств|маршрут/i).first()).toBeVisible();
      expect(live.current().snapshot.models![0].position?.x).toBe(20);
    }
    await p.screenshot({path:info.outputPath('terrain.png')});
  });
});

test('Objective: OC суммируется; отряд в Battle-shock даёт 0',async({browser,baseURL},info)=>{
  const state=seed([profile('Два пехотинца',['INFANTRY'],{count:2,oc:2}),profile('Деморализованный',['INFANTRY'],{oc:9})],
    [profile('Оппонент на точке',['INFANTRY'],{oc:3})],[20,21.2,23,24.2]);
  state.models![2].battleShocked=true;
  const area=[{x:19,y:17},{x:25,y:17},{x:25,y:22},{x:19,y:22}];
  state.layout={...plain,terrainAreas:[area],objectives:[{name:'Контрольная точка',marker:{x:22,y:20},area}]};
  await room(browser,baseURL!,state,async(p,q)=>{
    for(const page of [p,q]){
      const badge=page.getByRole('img',{name:/Контрольная точка/});
      await expect(badge).toHaveAttribute('aria-label',/игрок 1[^0-9]+4.*игрок 2[^0-9]+3/);
      await expect(badge.locator('[data-control]')).toHaveAttribute('data-control','1');
    }
    await p.screenshot({path:info.outputPath('objective.png')});
  });
});

for(const [round,x,accepted] of [[1,4,false],[2,9,false],[2,4,true]] as const)
test('Strategic Reserves: раунд '+round+', расстояние от края x='+x,async({browser,baseURL},info)=>{
  const state=seed([profile('Резервный отряд',['INFANTRY']),profile('Свой',['INFANTRY'])],
    [profile('Противник',['INFANTRY'])],[20,26,45],{phase:1,round});
  state.models![0].position=null;
  state.setup={sideWinner:1,defender:1,ready:[1,2],formations:{
    1:{reserves:[0],passengers:[]},2:{reserves:[],passengers:[]},
  }};
  await room(browser,baseURL!,state,async(p,q,live)=>{
    const board=p.getByLabel('Игровое поле');
    const tray=p.getByLabel('Модели вне поля').getByRole('button',{name:/Резервный отряд.*1-0-0-0/});
    await tray.click();
    if(round===1) {
      await expect(p.getByText('Выход из резерва доступен со второго раунда',{exact:true})).toBeVisible();
      expect(live.current().snapshot.models![0].position).toBeFalsy();
      return;
    }
    const b=(await board.boundingBox())!;
    await tray.dragTo(board,{targetPosition:{x:b.width*x/60,y:b.height*19/44}});
    const confirm=p.getByRole('button',{name:'Подтвердить выход из резерва',exact:true});
    if(accepted) {
      await confirm.click();
      await expect.poll(()=>live.current().snapshot.models![0].position?.x).toBeLessThan(4.3);
      await expect(q.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
    } else {
      await expect(confirm).toBeDisabled();
      expect(live.current().snapshot.models![0].position).toBeFalsy();
    }
    await p.screenshot({path:info.outputPath('reserve.png')});
  });
});

test('Пять раундов: порядок 50 фаз, итог и экспорт повтора в браузере',async({browser,baseURL},info)=>{
  test.setTimeout(125000);
  const state=seed([profile('Первый',['INFANTRY'])],[profile('Второй',['INFANTRY'])],[20,42],{
    phase:0,round:1,setup:{sideWinner:1,defender:1,ready:[1,2]},
  });
  await room(browser,baseURL!,state,async(p,q,live)=>{
    for(let step=0;step<50;step++){
      const owner=Math.floor(step/5)%2;
      const [a,b]=owner?[q,p]:[p,q];
      const current=live.current().snapshot;
      expect([current.round,current.active,current.phase]).toEqual([1+Math.floor(step/10),owner+1,step%5]);
      await a.getByRole('button',{name:'Завершить фазу',exact:true}).click();
      await a.getByRole('button',{name:'Подтвердить',exact:true}).click();
      await expect(b.getByText('Подтверждения 1/2',{exact:true})).toBeVisible();
      await b.getByRole('button',{name:'Подтвердить',exact:true}).click();
      await expect.poll(()=>live.current().snapshot.pending).toBeNull();
    }
    await expect.poll(()=>live.current().snapshot.finished).toBe('Завершено пять раундов');
    await p.getByText('Прочие настройки',{exact:true}).click();
    const download=p.waitForEvent('download');
    await p.getByRole('link',{name:'Скачать повтор',exact:true}).click();
    const file=info.outputPath('five-rounds.json');
    await (await download).saveAs(file);
    const replayPage=await p.context().newPage();
    try {
      await replayPage.goto('/');
      const settings=replayPage.getByText('Прочие настройки',{exact:true});
      if(await settings.isVisible())await settings.click();
      await replayPage.getByLabel('Открыть файл повтора').setInputFiles(file);
      await replayPage.getByRole('slider',{name:'Событие повтора'}).press('End');
      await expect(replayPage.getByText(/Завершено пять раундов|Ничья|Победил игрок/).first()).toBeVisible();
      await replayPage.screenshot({path:info.outputPath('five-rounds.png')});
    } finally{await replayPage.close();}
  });
});

test('Fight: после Pile In ближняя атака проходит через согласование второго игрока',async({browser,baseURL},info)=>{
  const blade={name:'Клинок',count:1,range:null,attacks:6,hit:3,strength:5,ap:-1,damage:2,keywords:[]};
  const state=seed([profile('Боец',['INFANTRY'],{weapons:[blade]})],
    [profile('Цель ближнего боя',['INFANTRY'])],[20,21.3],{phase:4,
      fighting:{phase:'1:1:4',used:['2-0']},
      fightMovement:{phase:'1:1:4',pileIn:{passes:[2],moved:[]},consolidate:{passes:[],moved:[]}}});
  await room(browser,baseURL!,state,async(p,q,live)=>{
    await p.getByRole('button',{name:'Завершить шаг',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.fightMovement?.pileIn.passes.length).toBe(2);
    await p.getByText('Прочие настройки',{exact:true}).click();
    await p.getByLabel('Оружие модели').selectOption('1-0-0-0:0');
    await p.getByLabel('Целевой отряд').selectOption('2-0-0-0');
    await p.getByRole('button',{name:'Предложить ближний бой',exact:true}).click();
    await q.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.hitRolls?.length).toBe(6);
    const after=live.current().snapshot;
    expect(after.lastShot?.dicePools?.[0]?.wound.threshold).toBe(4);
    expect(after.fighting?.used).toContain('1-0');
    const lost=after.lastShot!.losses.find(loss=>loss.id==='2-0-0-0')?.wounds;
    expect(8-after.models![1].wounds).toBe(lost??0);
    await p.screenshot({path:info.outputPath('fight.png')});
  });
});

for(const blast of [false,true])
test('Engaged Vehicle: '+(blast?'Blast запрещён':'обычное оружие стреляет со штрафом −1'),async({browser,baseURL},info)=>{
  const gun={name:blast?'Фугас':'Пушка',count:1,range:24,attacks:5,hit:3,strength:6,ap:-1,damage:2,keywords:blast?['Blast']:[]};
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[gun]}),profile('Союзник в бою',['INFANTRY'])],
    [profile('Вражеская техника',['VEHICLE'])],[20,29.4,28],{phase:2});
  await room(browser,baseURL!,state,async(p,q,live)=>{
    await drag(p,'1-0-0-0',28);
    const draft=p.getByRole('complementary',{name:'Черновик атаки'});
    if(blast){
      await expect(p.getByText(/связанной боем цели|нет доступн.*оруж|нельзя стрелять/i).first()).toBeVisible();
      expect(live.current().snapshot.pending).toBeNull();
      return;
    }
    await draft.getByRole('button',{name:'Рассчитать',exact:true}).click();
    await q.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.declarations?.[0]?.hitModifier).toBe(-1);
    await p.screenshot({path:info.outputPath('engaged.png')});
  });
});

test('Advance и Command Re-roll: один D6 на отряд, переброс за 1 CP недоступен повторно',async({browser,baseURL},info)=>{
  const state=seed([profile('Продвигающийся отряд',['INFANTRY'],{count:2})],
    [profile('Противник',['INFANTRY'])],[20,21.1,45],{scores:{1:{cp:2,primary:0,secondary:0}}});
  await room(browser,baseURL!,state,async(p,q,live)=>{
    const tok=p.locator('[data-board-model="1-0-0-0"]');
    await tok.click();
    await p.getByRole('button',{name:'Advance · D6',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.advances?.['1-0']?.roll).toBeGreaterThanOrEqual(1);
    expect(Object.keys(live.current().snapshot.advances!)).toEqual(['1-0']);
    const reroll=p.getByRole('button',{name:'Command Re-roll · Advance · 1 CP',exact:true});
    if(!(await reroll.isVisible())) await tok.click();
    await reroll.click();
    await expect.poll(()=>live.current().snapshot.scores?.[1]?.cp).toBe(1);
    expect(live.current().snapshot.diceStats?.[1]?.d6?.count).toBe(2);
    if(await reroll.isVisible()) await expect(reroll).toBeDisabled();
    await expect(q.getByText('На связи',{exact:true})).toBeVisible();
    await p.screenshot({path:info.outputPath('advance-reroll.png')});
  });
});

const vitalPack=missionPack.parse({name:'Vital Link browser fixture',dispositions:['Priority Assets','Purge the Foe'],
  primary:{'Priority Assets':{'Priority Assets':'Inescapable Dominion','Purge the Foe':'Vital Link'},
    'Purge the Foe':{'Priority Assets':'Destroyer’s Wrath','Purge the Foe':'Punishment'}},secondary:[{id:'cleanse',name:'Cleanse'},{id:'beacon',name:'Beacon'}]});
for(const [title,rivalOC,shock,completed] of [
  ['контроль точки',1,false,true],['ничья по OC',2,false,false],
  ['контроль соперника',4,false,false],['Battle-shock',1,true,false],
] as const)test('Live Vital Link: '+title,async({browser,baseURL},info)=>{
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
  const state=seed([profile('Исполнитель',['INFANTRY'])],[profile('Оппонент',['INFANTRY'],{oc:rivalOC})],[25,30],{
    layout:{...plain,objectives:[{name:'Центральная цель 1',marker:{x:27.5,y:19}}]},
    setup:{sideWinner:1,defender:1,ready:[1,2]},
    phase:2,round:2,missions:{pack:vitalPack,queued:[],players:{1:{...common,primary:'Vital Link'},2:{...common,primary:'Destroyer’s Wrath'}}},
  });
  state.models![0].battleShocked=shock;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const actor=a.locator('[data-board-model="1-0-0-0"]');
    await actor.click();
    const action=a.getByRole('button',{name:/^Maintain Control · Центральная цель 1$/}).filter({hasText:/Центральная цель/});
    if(shock){
      await expect(a.getByRole('button',{name:'Профиль',exact:true})).toBeVisible();
      await expect(action).toHaveCount(0);
      expect(live.current().snapshot.primaryObjectiveActions??[]).toHaveLength(0);
      return;
    }
    await action.click();
    await expect.poll(()=>live.current().snapshot.primaryObjectiveActions?.length).toBe(1);
    expect(live.current().snapshot.missionObjectiveTokens??[]).toHaveLength(0);
    for(let phase=2;phase<=4;phase++){
      await a.getByRole('button',{name:'Завершить фазу',exact:true}).click();
      await a.getByRole('button',{name:/^(Подтвердить|Завершить ход)$/}).click();
      await b.getByRole('button',{name:/^(Подтвердить|Завершить ход)$/}).click();
      if(phase===4){
        const score=(p:Page)=>p.getByRole('dialog',{name:'Подсчёт миссий',exact:true});
        await expect(score(a)).toBeVisible();
        await score(a).getByRole('button',{name:'Завершить ход',exact:true}).click();
        await score(b).getByRole('button',{name:'Завершить ход',exact:true}).click();
      }
      await expect.poll(()=>live.current().snapshot.phase).toBe((phase+1)%5);
    }
    expect(live.current().snapshot.primaryObjectiveActions?.[0]?.completed).toBe(completed);
    expect((live.current().snapshot.missionObjectiveTokens??[]).filter(t=>t.kind==='link')).toHaveLength(Number(completed));
    console.log('Vital Link',JSON.stringify({title,rivalOC,completed:live.current().snapshot.primaryObjectiveActions?.[0]?.completed,tokens:live.current().snapshot.missionObjectiveTokens?.length??0}));
    await b.screenshot({path:info.outputPath('mission.png')});
  });
});

test('Live Fire Overwatch: реакция, цена 1 CP, попадание на 6 и возврат к реакции',async({browser,baseURL},info)=>{
  const gun={name:'Винтовка',count:1,range:24,attacks:5,hit:3,strength:4,ap:0,damage:1,keywords:[]};
  const state=seed([profile('Стрелок реакции',['INFANTRY'],{weapons:[gun]})],[profile('Цель',['INFANTRY'])],[20,30],{
    phase:1,active:2,pending:{type:'transition',approvals:[],reaction:1},scores:{1:{cp:1,primary:0,secondary:0}},
  });
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const dialog=a.getByRole('dialog');
    const collapse=dialog.getByRole('button',{name:'Свернуть',exact:true});
    if(await collapse.isVisible()) await collapse.click();
    await a.locator('[data-board-model="1-0-0-0"]').click();
    await a.getByRole('button',{name:'Fire Overwatch',exact:true}).click();
    await a.getByLabel('Целевой отряд').selectOption('2-0-0-0');
    await a.getByRole('button',{name:/^Предложить Fire Overwatch/}).click();
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await b.getByRole('dialog',{name:'Fire Overwatch',exact:true}).getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.scores?.[1]?.cp).toBe(0);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(6);
    expect(live.current().snapshot.pending).toMatchObject({type:'transition',reaction:1});
    const board=b.getByLabel('Игровое поле');
    await expect(board).toBeVisible();
    console.log('Fire Overwatch',JSON.stringify({cp:0,threshold:6,reaction:live.current().snapshot.pending?.type}));
    await b.screenshot({path:info.outputPath('reaction.png')});
  });
});

for(const [caseName,cp,shock] of [['нет CP',0,false],['Battle-shock',2,true]] as const)
test('Live Overwatch restriction: '+caseName,async({browser,baseURL})=>{
  const gun={name:'Винтовка',count:1,range:24,attacks:2,hit:3,strength:4,ap:0,damage:1,keywords:[]};
  const state=seed([profile('Стрелок реакции',['INFANTRY'],{weapons:[gun]})],[profile('Цель',['INFANTRY'])],[20,30],{
    phase:1,active:2,pending:{type:'transition',approvals:[],reaction:1},scores:{1:{cp,primary:0,secondary:0}},
  });
  state.models![0].battleShocked=shock;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const collapse=a.getByRole('dialog').getByRole('button',{name:'Свернуть',exact:true});
    if(await collapse.isVisible()) await collapse.click();
    await a.locator('[data-board-model="1-0-0-0"]').click();
    const fire=a.getByRole('button',{name:'Fire Overwatch',exact:true});
    if(cp===0) await expect(fire).toHaveCount(0);
    else await expect(fire).toBeDisabled();
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(cp);
    expect(live.current().snapshot.lastShot).toBeUndefined();
  });
});

async function gameCommand(page:Page, code:string, action:Record<string,unknown>){
  return page.evaluate(({code,action})=>new Promise<{type:string,error?:string,version?:number}>((resolve,reject)=>{
    const ws=new WebSocket(location.origin.replace('http','ws')+'/api/rooms/'+code+'/live');
    const id=crypto.randomUUID();
    const timer=setTimeout(()=>{ws.close();reject(new Error('No live response'));},5500);
    ws.onmessage=event=>{const data=JSON.parse(event.data); if(data.type==='state'&&data.room?.version!==undefined&&!sent){
      sent=true;ws.send(JSON.stringify({id,version:data.room.version,action})); return;
    }
    if(data.id===id){clearTimeout(timer);ws.close();resolve({type:data.type,error:data.error,version:data.version});}};
    let sent=false;
  }),{code,action});
}
async function liveOK(page:Page,live:Awaited<ReturnType<typeof connect>>,action:Record<string,unknown>){
  const ans=await gameCommand(page,live.current().code,action);
  expect(ans,JSON.stringify(ans)).toMatchObject({type:'ack'});
  await expect.poll(()=>live.current().version).toBe(ans.version);
}
async function liveBlocked(page:Page,live:Awaited<ReturnType<typeof connect>>,action:Record<string,unknown>,reason:RegExp){
  const v=live.current().version;
  const ans=await gameCommand(page,live.current().code,action);
  expect(ans.type,JSON.stringify(ans)).toBe('error');
  expect(ans.error).toMatch(reason);
  expect(live.current().version).toBe(v);
}
const shooter={name:'Rifle',count:1,range:24,attacks:3,hit:3,strength:5,ap:0,damage:1,keywords:[]};
const rifle=profile('Пехота',['INFANTRY'],{weapons:[shooter]});
const foe=profile('Противник',['INFANTRY'],{weapons:[shooter]});

test('[09.07] Ordered Retreat: границы, движение через противника и выход из боя',async({browser,baseURL})=>{
  await room(browser,baseURL!,seed([rifle],[foe],[24,26]),async(a,b,live)=>{
    const own=a.locator('[data-board-model="1-0-0-0"]');
    await own.click();
    await a.getByRole('button',{name:'Fall Back · Ordered Retreat',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.fallBacks?.['1-0']?.mode).toBe('ordered');
    const retreat=(x:number)=>({type:'finishFallBack',unit:'1-0',moves:[{id:'1-0-0-0',position:{x,y:19}}]});
    await liveBlocked(a,live,retreat(30),/проходит через|противника|сквозь/);
    await liveBlocked(a,live,retreat(23.5),/выйти из боя|зон.*боя/);
    await liveBlocked(a,live,retreat(15),/лимит|превышает/);
    await liveOK(a,live,retreat(20));
    expect(live.current().snapshot.fallBacks?.['1-0']?.moved).toBe(true);
    expect(live.current().snapshot.models![0].position?.x).toBe(20);
    expect(live.current().snapshot.diceStats?.[1]?.d6?.count??0).toBe(0);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toHaveAttribute('style',/33\.333/);
  });
});

test('[09.07,06.03] Desperate Escape: Battle-shock запрещает Ordered Retreat, hazard и маршрут через противника',async({browser,baseURL})=>{
  const state=seed([rifle],[foe],[24,26]);
  state.models![0].battleShocked=true;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveBlocked(a,live,{type:'declareFallBack',id:'1-0-0-0',mode:'ordered'},/допустимый режим/);
    await a.locator('[data-board-model="1-0-0-0"]').click();
    await a.getByRole('button',{name:'Fall Back · Desperate Escape',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.fallBacks?.['1-0']?.mode).toBe('desperate');
    expect(live.current().snapshot.diceStats?.[1]?.d6?.count).toBe(1);
    expect([7,8]).toContain(live.current().snapshot.models![0].wounds);
    await liveOK(a,live,{type:'finishFallBack',unit:'1-0',moves:[{id:'1-0-0-0',position:{x:30,y:19}}]});
    expect(live.current().snapshot.models![0].position?.x).toBe(30);
    expect(live.current().snapshot.fallBacks?.['1-0']?.moved).toBe(true);
  });
});

for(const phase of [2,3] as const)test('[09.07] После Fall Back запрещено '+(phase===2?'стрелять':'объявлять чардж'),async({browser,baseURL})=>{
  const state=seed([rifle],[foe],[24,32],{phase,fallBacks:{'1-0':{turn:3,mode:'ordered',moved:true}}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveBlocked(a,live,phase===2?{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0}:
      {type:'rollCharge',id:'1-0-0-0',targets:['2-0']},/Fall Back|отступал/);
  });
});

const carrier=profile('Транспорт',['VEHICLE','TRANSPORT'],{transport:{capacity:2,accepts:['INFANTRY']}});
for(const [testName,mode,moved,x,ok] of [
  ['неподвижный транспорт, Tactical', 'tactical',false,22,true],
  ['Tactical вне дальности','tactical',false,25,false],
  ['Tactical после движения','tactical',true,22,false],
  ['Rapid после движения','rapid',true,22,true],
] as const)test('[18.04] '+testName,async({browser,baseURL})=>{
  const state=seed([carrier,rifle],[foe],[20,0,45],{
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[{unit:1,transport:'1-0-0-0'}]},2:{reserves:[],passengers:[]}}},
  });
  state.models![1].position=null;
  if(moved){
    state.models![0].movedOnTurn=3;
    state.models![0].movementUsed={phase:'1:1:1',distance:3};
  }
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const declare={type:'arriveUnit',id:'1-1-0-0',mode,placements:[{id:'1-1-0-0',position:{x,y:19}}]};
    if(ok){
      await liveOK(a,live,declare);
      expect(live.current().snapshot.arrivals?.['1-1']?.rapid??false).toBe(mode==='rapid');
      await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
    }else await liveBlocked(a,live,declare,/3″|Rapid|двигал|дальност|дистанц|режим|положение/i);
  });
});

for(const [name,count,destination,ok] of [['вместимость достаточна',2,22,true],['вместимость мала',3,22,false],['не все в пределах 3″',2,24.5,false]] as const)
test('[18.01,18.02] Посадка: '+name,async({browser,baseURL})=>{
  const state=seed([carrier,profile('Пассажиры',['INFANTRY'],{count})],[foe],[20,...Array.from({length:count},(_,i)=>destination+i),45],{
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}}},
  });
  state.lastMovement={phase:'1:1:1',units:['1-1']};
  for(const model of state.models!.slice(1,count+1)){model.movedOnTurn=3;model.movementUsed={phase:'1:1:1',distance:1};}
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const action={type:'embarkUnit',id:'1-1-0-0',transport:'1-0-0-0'};
    if(ok){
      await liveOK(a,live,action);
      expect(live.current().snapshot.setup?.formations?.[1].passengers).toContainEqual({unit:1,transport:'1-0-0-0'});
      await expect(b.locator('[data-board-model="1-1-0-0"]')).toHaveCount(0);
    }else await liveBlocked(a,live,action,/транспорт|мест|3″/i);
  });
});

const plane=profile('Самолёт',['VEHICLE','FLY','AIRCRAFT'],{weapons:[shooter]});
for(const [name,phase,action,reason] of [
  ['не может делать Normal Move',1,{type:'placeModel',id:'1-0-0-0',position:{x:24,y:19}},/Aircraft|резерва/i],
  ['не может объявлять Charge',3,{type:'rollCharge',id:'1-0-0-0',targets:['2-0']},/Aircraft|чардж/i],
] as const)test('[23.02,23.04] Самолёт '+name,async({browser,baseURL})=>{
  await room(browser,baseURL!,seed([plane],[foe],[20,30],{phase}),async(a,b,live)=>{
    await liveBlocked(a,live,action,reason);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
  });
});

test('[23.02] Самолёт возвращается в резервы после хода противника',async({browser,baseURL})=>{
  const state=seed([plane],[foe],[20,33],{phase:4,active:2,round:2,
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[0],passengers:[]},2:{reserves:[],passengers:[]}}},
  });
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await b.getByRole('button',{name:'Завершить фазу',exact:true}).click();
    await b.getByRole('button',{name:'Подтвердить',exact:true}).click();
    await a.getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>[live.current().snapshot.round,live.current().snapshot.active,live.current().snapshot.phase]).toEqual([3,1,0]);
    expect(live.current().snapshot.setup?.formations?.[1].reserves).toContain(0);
    await expect(a.locator('[data-board-model="1-0-0-0"]')).toHaveCount(0);
  });
});

for(const [id,name,keys,distance] of [
 ['24.37','Torrent',['Torrent'],9],
 ['24.23,24.36','Lethal Hits + Sustained Hits',['Lethal Hits','Sustained Hits 2'],9],
 ['24.38','Twin-linked',['Twin-linked'],9],
 ['24.10','Devastating Wounds',['Devastating Wounds','Torrent'],9],
 ['24.25,24.30','Rapid Fire и Melta в половине дальности',['Rapid Fire 2','Melta 2','Torrent'],9],
 ['24.25,24.30','Rapid Fire и Melta за половиной дальности',['Rapid Fire 2','Melta 2','Torrent'],15],
] as const)test('['+id+'] '+name,async({browser,baseURL})=>{
  const isTorrent=(keys as readonly string[]).includes('Torrent');
  const weapon={...shooter,attacks:32,hit:isTorrent?null:3,strength:5,damage:2,keywords:[...keys]};
  const target=profile('Цель',['VEHICLE'],{save:6,toughness:5,wounds:60});
  await room(browser,baseURL!,seed([profile('Стрелок',['INFANTRY'],{weapons:[weapon]})],[target],[15,15+distance],{phase:2}),async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    if(name.startsWith('Lethal Hits')){
      await expect.poll(()=>!!(live.current().snapshot.attackRollWindow||live.current().snapshot.lastShot)).toBeTruthy();
      const window=live.current().snapshot.attackRollWindow;
      if(window?.stage==='lethalHits')await liveOK(a,live,{type:'resolveAttackRoll',choice:{lethalAutoWounds:window.lethalCriticalHits}});
    }
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.length).toBe(1);
    const hit=live.current().snapshot.lastShot!.dicePools![0];
    const six=hit.hit.rolls.filter(x=>x===6).length;
    expect(hit.wound.threshold).toBe(4);
    if(isTorrent){
      expect(hit.hit.rolls).toHaveLength(0);
      expect(hit.automaticHits).toBe(name.startsWith('Rapid Fire')&&distance===9?34:32);
    }
    if(name.startsWith('Lethal Hits')){
      expect(hit.automaticWounds).toBe(six);
      expect(hit.extraHits).toBe(2*six);
      expect(hit.wound.rolls.length).toBe(hit.hit.rolls.filter(n=>n>=3).length+six);
    }
    if(name==='Twin-linked'){
      const failed=hit.wound.rolls.flatMap((n,i)=>n<4?[i]:[]);
      expect(hit.woundRerolls.map(x=>x.index)).toEqual(failed);
    }
    if(name==='Devastating Wounds'){
      const criticals=hit.wound.rolls.filter(n=>n===6).length;
      expect(hit.devastatingWounds??0).toBe(criticals);
      expect(hit.saves.length).toBe(hit.wound.rolls.filter(n=>n===4||n===5).length);
    }
    if(name.startsWith('Rapid Fire')){
      expect(hit.attackCounts).toEqual([distance===9?34:32]);
      expect(hit.damage.every(x=>x.rolled===(distance===9?4:2))).toBeTruthy();
      expect(hit.damage.length).toBeGreaterThan(0);
    }
    await expect(a.getByRole('dialog',{name:'Результат атаки'})).toBeVisible();
  });
});

test('[19.02] Выстрел по Attached Unit использует Toughness телохранителя', async({browser,baseURL})=>{
  const body=profile('Телохранитель',['INFANTRY'],{toughness:4,wounds:12});
  const leader={...profile('Лидер',['INFANTRY','CHARACTER'],{toughness:8,rules:['Leader'],wounds:10}),attachedTo:0};
  const weapon={...shooter,attacks:10,strength:4,hit:null,keywords:['Torrent'],damage:1};
  await room(browser,baseURL!,seed([profile('Стрелок',['INFANTRY'],{weapons:[weapon]})],[body,leader],[15,24,25.2],{phase:2}),async(a,b,live)=>{
    const ids=live.current().snapshot.models!.filter(m=>m.owner===2).map(m=>m.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids.map(id=>id.split('-').slice(0,2).join('-'))).size).toBe(1);
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:ids[0],weapon:0});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.wound.threshold).toBe(4);
    expect(live.current().snapshot.models!.find(m=>m.id===ids[1])?.wounds).toBe(10);
  });
});

const blade={name:'Blade',count:1,range:null,attacks:2,hit:3,strength:4,ap:0,damage:1,keywords:[]};
const fighter=(name:string,first=false)=>profile(name,['INFANTRY'],{weapons:[blade],rules:first?['Fights First']:[]});
const fightSteps={phase:'1:1:4',pileIn:{passes:[1,2] as Seat[],moved:[]},consolidate:{passes:[] as Seat[],moved:[]}};

test('[12.04,24.13] Обычная активация не опережает Fights First соперника',async({browser,baseURL})=>{
  await room(browser,baseURL!,seed([fighter('Первый')],[fighter('Приоритетный',true)],[24,25.5],{phase:4,fightMovement:fightSteps}),async(a,b,live)=>{
    const attack=(attacker:string,target:string)=>({type:'proposeShot',mode:'melee',attacker,target,weapon:0});
    await liveBlocked(a,live,attack('1-0-0-0','2-0-0-0'),/очередь|сначала|активац|выберите|не может/i);
    await liveOK(b,live,attack('2-0-0-0','1-0-0-0'));
    await a.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.fighting?.used).toEqual(['2-0']);
    for(const p of [a,b]){
      const report=p.getByRole('dialog',{name:'Результат атаки',exact:true});
      if(await report.isVisible())await report.getByRole('button',{name:'Закрыть',exact:true}).click();
    }
    await liveOK(a,live,attack('1-0-0-0','2-0-0-0'));
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.fighting?.used).toEqual(['2-0','1-0']);
  });
});

test('[12.07,12.08] Engaging Consolidation: лимит 3″, вход в контакт и сохранение очереди',async({browser,baseURL})=>{
  const state=seed([fighter('Атакующий')],[fighter('Цель')],[20,23.5],{phase:4,fightMovement:fightSteps,
      fighting:{phase:'1:1:4',eligible:['1-0'],used:['1-0']}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const move=(x:number,y=19)=>({type:'reformUnit',fightMove:'consolidate',id:'1-0-0-0',pileInTargets:['2-0'],moves:[{id:'1-0-0-0',position:{x,y}}]});
    await liveBlocked(a,live,move(22.4,21),/3|лимит|движение|пересеч/i);
    await liveBlocked(a,live,move(20.15),/зон.*боя|достичь|ближ|войти|контакт|сближ/i);
    await liveOK(a,live,move(21.2));
    expect(live.current().snapshot.models![0].position?.x).toBe(21.2);
    await liveOK(a,live,{type:'passFightMovement',step:'consolidate'});
    await liveOK(b,live,{type:'passFightMovement',step:'consolidate'});
    expect(live.current().snapshot.fightMovement?.consolidate.passes).toEqual([1,2]);
    await liveOK(b,live,{type:'proposeShot',mode:'melee',attacker:'2-0-0-0',target:'1-0-0-0',weapon:0});
    await expect(a.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true})).toBeVisible();
  });
});

test('[15.12] Counteroffensive: 2 CP и выбранный отряд становится следующим',async({browser,baseURL})=>{
  const state=seed([fighter('Атаковавший'),fighter('Другой активный',true)],[fighter('Ответный')],[23,26,24.5],{
    phase:4,active:1,firstPlayer:1,fightMovement:fightSteps,
    fighting:{phase:'1:1:4',eligible:['1-0','1-1','2-0'],used:['1-0']},scores:{2:{cp:2,primary:0,secondary:0}},
  });
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveBlocked(a,live,{type:'resolveCounteroffensive',id:'1-1-0-0'},/недоступна/);
    await liveOK(b,live,{type:'resolveCounteroffensive',id:'2-0-0-0'});
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(0);
    expect(live.current().snapshot.fightActivation?.unit).toBe('2-0');
    await liveBlocked(a,live,{type:'proposeShot',mode:'melee',attacker:'1-1-0-0',target:'2-0-0-0',weapon:0},/очередь|сначала|активац|выберите|не может/i);
  });
});

for(const use of [true,false])test('[15.10] Smokescreen: '+(use?'применение за 1 CP':'пропуск без списания CP'),async({browser,baseURL})=>{
  const state=seed([rifle],[profile('Дымовой отряд',['INFANTRY','SMOKE'])],[20,30],
    {phase:2,phaseOpening:'1:1:2',scores:{2:{cp:2,primary:0,secondary:0}}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const smoke=b.getByRole('dialog',{name:'Smokescreen',exact:true});
    await expect(smoke).toBeVisible();
    const shot={type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0};
    await liveBlocked(a,live,shot,/Smokescreen/);
    await smoke.getByRole('button',{name:use?'Smokescreen · 1 CP':'Пропустить · Smokescreen',exact:true}).click();
    await expect(smoke).toHaveCount(0);
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(use?1:2);
    await liveOK(a,live,shot);
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    const skip=b.getByRole('button',{name:'Пропустить переброс этого типа',exact:true});
    await expect.poll(async()=>Boolean(live.current().snapshot.lastShot)||await skip.isVisible()).toBeTruthy();
    if(await skip.isVisible())await skip.click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(use?4:3);
  });
});

for(const [strength,toughness,target] of [[8,4,2],[5,4,3],[4,4,4],[3,4,5],[2,4,6]] as const)
test('[05.02] S '+strength+' против T '+toughness+' требует '+target+'+',async({browser,baseURL})=>{
  const weapon={...shooter,attacks:16,hit:null,strength,damage:1,keywords:['Torrent']};
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[weapon]})],[profile('Цель',['INFANTRY'],{toughness,wounds:30})],[15,25],{phase:2});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.wound.threshold).toBe(target);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.wound.rolls).toHaveLength(16);
    expect(pool.wounds).toBe(pool.wound.rolls.filter(n=>n>=target).length);
  });
});

test('[05.03.01,05.04] AP, инвуль и лишний урон не переносится следующей модели',async({browser,baseURL})=>{
  const weapon={...shooter,attacks:26,hit:null,strength:5,damage:3,ap:-2,keywords:['Torrent']};
  const defend={name:'Два защитника',models:[
    {...profile('Передний',['INFANTRY']).models[0],save:3,invulnerable:4,wounds:1,toughness:5},
    {...profile('Задний',['INFANTRY']).models[0],save:6,wounds:45,toughness:5},
  ]};
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[weapon]})],[defend],[15,25,26.3],{phase:2});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const targets=live.current().snapshot.models!.slice(1);
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:targets[0].id,weapon:0});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.length).toBe(1);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.saves[0].threshold).toBe(4);
    const dmg=pool.damage.find(d=>d.id===targets[0].id);
    expect(dmg).toMatchObject({rolled:3,lost:1});
    expect(live.current().snapshot.models!.find(m=>m.id===targets[0].id)?.wounds).toBe(0);
    const taken=pool.damage.filter(d=>d.id===targets[1].id).reduce((n,d)=>n+d.lost,0);
    expect(live.current().snapshot.models!.find(m=>m.id===targets[1].id)?.wounds).toBe(45-taken);
  });
});

for(const [distance,ok] of [[13,true],[13.05,false]] as const)test('[01.04,04.02.01] Дальность 12″ между краями баз, разница центров '+distance,async({browser,baseURL})=>{
  const weapon={...shooter,range:12};
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[weapon]})],[foe],[15,15+distance],{phase:2});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const cmd={type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0};
    if(ok) {
      await liveOK(a,live,cmd);
      await expect(b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true})).toBeVisible();
    }else await liveBlocked(a,live,cmd,/вне дальности/i);
  });
});

const reserveForms=(reserves:number[],deepStrike?:number[])=>({
  sideWinner:1 as const,defender:1 as const,ready:[1,2] as Seat[],
  formations:{1:{reserves,deepStrike,passengers:[]},2:{reserves:[],passengers:[]}},
});
const dropper=profile('Десант',['INFANTRY'],{rules:['Deep Strike']});
const reservesAct=(id:string,x:number,y=19)=>({type:'arriveUnit',id,placements:[{id,position:{x,y}}]});
const rect=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const reserveBoard={...plain,zones:{defender:rect(0,0,12,44),attacker:rect(48,0,12,44)}};
const cp=(cp:number)=>({primary:0,secondary:0,cp});

test('РЕЗЕРВ-A [23.01] Aircraft обязан начать в резерве: два браузера подтверждают формации',async({browser,baseURL})=>{
  const state=seed([{...plane,points:180}],[foe],[0,0],{firstPlayer:undefined,phase:0,missions:{pack:{...vitalPack,stagedSelection:false},queued:[]},setup:{sideWinner:1,defender:1,ready:[]}});
  state.models!.forEach(m=>{m.position=null;});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const set=(reserves:number[])=>({type:'declareFormation',formation:{reserves,passengers:[],pointLimit:1000}});
    await liveBlocked(a,live,set([]),/Aircraft.*резерв/i);
    await liveOK(a,live,set([0]));
    expect(live.current().snapshot.setup?.formations).toBeUndefined();
    await liveOK(b,live,set([]));
    expect(live.current().snapshot.setup?.formations?.[1]?.reserves).toEqual([0]);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toHaveCount(0);
  });
});

test('РЕЗЕРВ-A [20.01] лимит ровно 50%, не 50.1%, и запрет Fortification',async({browser,baseURL})=>{
  const state=seed([{...rifle,points:500},{...rifle,points:1}, {...profile('Фортификация',['FORTIFICATION']),points:50}],[foe],[0,0,0,0],
    {firstPlayer:undefined,phase:0,missions:{pack:{...vitalPack,stagedSelection:false},queued:[]},setup:{sideWinner:1,defender:1,ready:[]}});
  state.models!.forEach(m=>{m.position=null;});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const set=(reserves:number[])=>({type:'declareFormation',formation:{reserves,passengers:[],pointLimit:1000}});
    await liveBlocked(a,live,set([2]),/Fortification|укреп/i);
    await liveBlocked(a,live,set([0,1]),/50%|лимит|очк/i);
    await liveOK(a,live,set([0]));
    await liveOK(b,live,set([]));
    expect(live.current().snapshot.setup?.formations?.[1]?.reserves).toEqual([0]);
  });
});

test('РЕЗЕРВ-A [24.09] Deep Strike требует свойство у каждой модели',async({browser,baseURL})=>{
  const mixed={...dropper,points:150,models:[...dropper.models,...rifle.models]};
  const state=seed([mixed,{...dropper,points:150}],[foe],[0,0,0,0],{firstPlayer:undefined,phase:0,missions:{pack:{...vitalPack,stagedSelection:false},queued:[]},setup:{sideWinner:1,defender:1,ready:[]}});
  state.models!.forEach(m=>{m.position=null;});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const set=(index:number)=>({type:'declareFormation',formation:{reserves:[index],deepStrike:[index],passengers:[],pointLimit:1000}});
    await liveBlocked(a,live,set(0),/Deep Strike.*каждой/i);
    await liveOK(a,live,set(1));
    await liveOK(b,live,{type:'declareFormation',formation:{reserves:[],passengers:[],pointLimit:1000}});
    expect(live.current().snapshot.setup?.formations?.[1]?.deepStrike).toEqual([1]);
  });
});

test('РЕЗЕРВ-A [24.09,20.04] Deep Strike: ровно 8″ нельзя, 8.05″ в центре и в зоне врага можно',async({browser,baseURL})=>{
  const state=seed([dropper,dropper],[foe],[0,0,30],{round:2,layout:reserveBoard,setup:reserveForms([0,1],[0,1])});
  state.models!.slice(0,2).forEach(m=>{m.position=null;});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveBlocked(a,live,reservesAct('1-0-0-0',39),/больше 8″/i);
    await liveOK(a,live,reservesAct('1-0-0-0',39.05));
    await liveOK(a,live,reservesAct('1-1-0-0',52,23));
    expect(live.current().snapshot.arrivals?.['1-1']?.method).toBe('reserve');
    await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
  });
});

for(const round of [1,2,3]) test('РЕЗЕРВ-A [20.03,20.04] Обычный резерв, раунд '+round,async({browser,baseURL})=>{
  const state=seed([rifle,rifle],[foe],[0,0,37],{round,layout:reserveBoard,setup:reserveForms([0,1])});
  state.models!.slice(0,2).forEach(m=>{m.position=null;});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const id='1-0-0-0';
    if(round===1){await liveBlocked(a,live,reservesAct(id,5.5),/второго раунда/i);return;}
    await liveBlocked(a,live,reservesAct(id,5.55),/6″.*края/i);
    if(round===2) await liveBlocked(a,live,reservesAct(id,55),/третьего раунда.*зоне противника/i);
    await liveOK(a,live,reservesAct(id,round===2?5.5:55));
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
  });
});

test('РЕЗЕРВ-A [20.03] В конце R3 гибнет стартовый невыставленный резерв, но не вернувшийся',async({browser,baseURL})=>{
  const state=seed([rifle,rifle,rifle],[foe],[0,14,0,41],{
    phase:4,active:2,round:3,setup:reserveForms([0,1,2]),startingReserves:['1-0','1-1'],
    arrivals:{'1-1':{round:2,active:1,phase:1,method:'reserve'}},
  });
  state.models![0].position=null;
  state.models![2].position=null;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await b.getByRole('button',{name:'Завершить фазу',exact:true}).click();
    await b.getByRole('button',{name:'Подтвердить',exact:true}).click();
    await a.getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.round).toBe(4);
    expect(live.current().snapshot.models!.slice(0,3).map(m=>m.wounds)).toEqual([0,8,8]);
  });
});

for(const [name,round,points,aircraft,open,ok] of [
  ['1 CP, окно противника',2,1,false,true,true],
  ['запрещён в R1',1,1,false,true,false],
  ['запрещён без CP',2,0,false,true,false],
  ['запрещён для Aircraft',2,1,true,true,false],
  ['запрещён вне открытого окна',2,1,false,false,false],
] as const)test('РЕЗЕРВ-A [15.07] Rapid Ingress: '+name,async({browser,baseURL})=>{
  const model=aircraft?plane:rifle;
  const state=seed([model,rifle],[foe],[0,0,44],{round,active:2,phase:1,setup:reserveForms([0,1]),
    ...(open?{pending:{type:'transition' as const,reaction:1 as const,approvals:[]}}:{}),scores:{1:cp(points)}});
  state.models!.slice(0,2).forEach(m=>{m.position=null;});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const order=(id:string,y=19)=>({...reservesAct(id,4,y),rapidIngress:{rule:'normal'}});
    if(!ok){await liveBlocked(a,live,order('1-0-0-0'),/Rapid Ingress|реакц|противник/i);return;}
    await a.getByRole('button',{name:'Пехота · Пехота · 1-0-0-0',exact:true}).click();
    await expect(a.getByLabel('Rapid Ingress')).toBeVisible();
    const field=a.getByLabel('Игровое поле');
    const box=(await field.boundingBox())!;
    await field.click({position:{x:box.width*4/60,y:box.height*19/44}});
    await a.getByRole('button',{name:'Подтвердить выход из резерва',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.scores?.[1]?.cp).toBe(0);
    expect(live.current().snapshot.arrivals?.['1-0']?.method).toBe('reserve');
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
  });
});

function lastTransport(state:Snapshot){
  state.models![0].wounds=0;
  state.models![1].position=null;
  state.deadlyDemise=['1-0-0-0'];
  state.emergencyDisembarkHazards={'1-0-0-0:1-1':true};
  return state;
}
function ringBoard(state:Snapshot){
  state.models!.slice(2,14).forEach((m,i)=>{
    const rad=i<6?2.5:4.5;
    const theta=Math.PI/3*(i<6?i:i-6+.5);
    m.position={x:20+rad*Math.cos(theta),y:19+rad*Math.sin(theta)};
  });
  return state;
}

test('РЕЗЕРВ-A [18.05] Аварийная высадка: запасная зона до 6″ при заблокированной зоне 3″',async({browser,baseURL})=>{
  const wedge=profile('Союзная модель',['INFANTRY'],{count:12,footprint:{shape:'round',diameter:63.5}});
  const formation=reserveForms([]);
  formation.formations[1].passengers=[{unit:1,transport:'1-0-0-0'}] as never;
  const state=ringBoard(lastTransport(seed([carrier,rifle,wedge],[foe],[20,0,...Array(12).fill(0),45],{phase:2,active:2,setup:formation})));
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveBlocked(a,live,reservesAct('1-1-0-0',26.05),/целиком в 6″/i);
    await liveBlocked(a,live,reservesAct('1-1-0-0',23),/пересек|пересеч|налож|заня/i);
    await liveOK(a,live,reservesAct('1-1-0-0',25.9));
    await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
    expect(live.current().snapshot.models![1].position?.x).toBe(25.9);
    expect(live.current().snapshot.models![1].battleShocked).toBe(true);
  });
});

const ec='EMPEROR’S CHILDREN';
for(const points of [0,1]) test('РЕЗЕРВ-A [18.04] Reactive Disembarkation (Rapid Evisceration), CP='+points,async({browser,baseURL})=>{
  const rhino=profile('Rhino',[ec,'VEHICLE','TRANSPORT'],{transport:{capacity:6,accepts:[ec]}});
  const passengers=profile('Passengers',[ec,'INFANTRY']);
  const state=seed([rhino,passengers],[foe],[20,0,30],{phase:2,active:2,scores:{1:cp(points)},
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[{unit:1,transport:'1-0-0-0'}]},2:{reserves:[],passengers:[]}}},
    rosterDetachments:{1:['Rapid Evisceration']}});
  state.models![1].position=null;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(b,live,{type:'proposeShot',attacker:'2-0-0-0',target:'1-0-0-0',weapon:0});
    const react=a.getByRole('button',{name:/Reactive Disembarkation.*Rhino.*1 CP/});
    if(!points){await expect(react).toHaveCount(0);expect(live.current().snapshot.pending?.type).toBe('shot');return;}
    await react.click();
    await expect.poll(()=>live.current().snapshot.scores?.[1]?.cp).toBe(0);
    await liveBlocked(a,live,{...reservesAct('1-1-0-0',26.05),mode:'rapid'},/6″|дистанц|целиком/);
    await a.getByRole('button',{name:'Passengers · Rapid Disembark',exact:true}).click();
    const board=a.getByLabel('Игровое поле').first();
    const box=(await board.boundingBox())!;
    await board.click({position:{x:box.width*20/60,y:box.height*24/44}});
    await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
    expect(live.current().snapshot.proximityMove).toBeUndefined();
    expect(live.current().snapshot.pending?.type).toBe('shot');
  });
});

test('РЕЗЕРВ-A [15.07,15.01] Rapid Ingress нельзя применить второй раз в той же фазе, даже с CP',async({browser,baseURL})=>{
  const state=seed([rifle,rifle],[foe],[0,0,44],{round:2,active:2,phase:1,setup:reserveForms([0,1]),
    pending:{type:'transition',reaction:1,approvals:[]},scores:{1:cp(2)}});
  state.models!.slice(0,2).forEach(m=>{m.position=null;});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const order=(id:string,y:number)=>({...reservesAct(id,4,y),rapidIngress:{rule:'normal'}});
    await liveOK(a,live,order('1-0-0-0',16));
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await liveBlocked(a,live,order('1-1-0-0',20),/Rapid Ingress/i);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
  });
});

test('РЕЗЕРВ-A [23.02,20.04] Aircraft выходит через край в свою фазу Movement',async({browser,baseURL})=>{
  const state=seed([plane],[foe],[0,34],{round:2,setup:reserveForms([0])});
  state.models![0].position=null;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveBlocked(a,live,reservesAct('1-0-0-0',15),/6″.*края/i);
    await liveOK(a,live,reservesAct('1-0-0-0',5.5));
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
    expect(live.current().snapshot.arrivals?.['1-0']?.method).toBe('reserve');
  });
});

for(const fly of [false,true])test('РЕЗЕРВ-A [23.04] Чардж в Aircraft, FLY='+fly,async({browser,baseURL})=>{
  const ground=profile('Атакующий',fly?['INFANTRY','FLY']:['INFANTRY'],{weapons:[blade]});
  await room(browser,baseURL!,seed([ground],[plane],[20,24],{phase:3}),async(a,b,live)=>{
    const action={type:'rollCharge',id:'1-0-0-0',targets:['2-0']};
    if(fly){
      await liveOK(a,live,action);
      expect(live.current().snapshot.charges?.['1-0']?.dice).toHaveLength(2);
    }else await liveBlocked(a,live,action,/AIRCRAFT|FLY|цель|цели|целей|чарджа/i);
  });
});

for(const [label,keywords,enemy,threshold] of [
  ['TOWERING по земле',['VEHICLE','TOWERING'],['INFANTRY'],2],
  ['TOWERING по Aircraft',['VEHICLE','TOWERING'],['VEHICLE','FLY','AIRCRAFT'],3],
  ['Aircraft с TOWERING по земле',['VEHICLE','TOWERING','FLY','AIRCRAFT'],['INFANTRY'],3],
] as const)test('РЕЗЕРВ-A [22.05,23.03] Plunging Fire: '+label,async({browser,baseURL})=>{
  const source=profile('Стрелок',[...keywords],{weapons:[shooter]});
  const target=profile('Цель',[...enemy]);
  await room(browser,baseURL!,seed([source],[target],[17,25],{phase:2}),async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(threshold);
    await expect(a.getByRole('dialog',{name:'Результат атаки'})).toBeVisible();
  });
});

for(const height of [2.95,3])test('РЕЗЕРВ-B [22.05] Plunging Fire с платформы '+height+'″',async({browser,baseURL})=>{
  const polygon=rect(15,16,6,6);
  const state=seed([rifle],[foe],[17,25],{phase:2,
    layout:{...plain,terrain:[{name:'Открытая платформа',category:'exposed',polygon,height,solids:[],platforms:[{polygon,height}]}]}});
  state.models![0].position={x:17,y:19,z:height};
  await room(browser,baseURL!,state,async(a,b,live)=>{
    expect(live.current().snapshot.models![0].position?.z).toBe(height);
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(height>=3?2:3);
    await expect(a.getByRole('dialog',{name:'Результат атаки'})).toBeVisible();
  });
});

for(const wide of [false,true])test('РЕЗЕРВ-B [18.04,06.03] Combat Disembark при '+(wide?'невозможной':'возможной')+' Tactical',async({browser,baseURL})=>{
  const pax=wide?profile('Широкая пехота',['INFANTRY'],{footprint:{shape:'round',diameter:80}}):rifle;
  const state=seed([carrier,pax],[foe],[20,0,38],{
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{
      1:{reserves:[],passengers:[{unit:1,transport:'1-0-0-0'}]},2:{reserves:[],passengers:[]},
    }},
  });
  state.models![1].position=null;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const action={type:'rollCombatDisembark',id:'1-1-0-0'};
    if(!wide){
      await liveBlocked(a,live,action,/найдено место.*Tactical/);
      await liveOK(a,live,{...reservesAct('1-1-0-0',22),mode:'tactical'});
      expect(live.current().snapshot.models![1].battleShocked??false).toBe(false);
    }else{
      await liveBlocked(a,live,{...reservesAct('1-1-0-0',23.5),mode:'combat'},/брос|Combat/);
      await liveOK(a,live,action);
      expect(live.current().snapshot.diceStats?.[1]?.d6?.count).toBe(1);
      expect(live.current().snapshot.models![1].wounds).toBeGreaterThanOrEqual(7);
      await liveOK(a,live,{...reservesAct('1-1-0-0',23.5),mode:'combat'});
      expect(live.current().snapshot.models![1].battleShocked).toBe(true);
      expect(live.current().snapshot.arrivals?.['1-1']?.combat).toBe(true);
    }
    await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
  });
});

for(const x of [18,20])test('РЕЗЕРВ-B [23.02] Обычное движение сквозь Aircraft, x='+x,async({browser,baseURL})=>{
  await room(browser,baseURL!,seed([rifle],[plane],[x,22]),async(a,b,live)=>{
    await liveOK(a,live,{type:'placeModel',id:'1-0-0-0',position:{x:25,y:19},
      waypoints:[{x,y:19},{x:25,y:19}]});
    expect(live.current().snapshot.models![0].position?.x).toBe(25);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
  });
});

for(const x of [29,29.05])test('FIX [22.05] TOWERING: предел 12″, центр цели x='+x,async({browser,baseURL})=>{
  const source=profile('Высокая техника',['VEHICLE','TOWERING'],{weapons:[shooter]});
  await room(browser,baseURL!,seed([source],[foe],[16,x],{phase:2}),async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(x===29?2:3);
    await expect(a.getByRole('dialog',{name:'Результат атаки'})).toBeVisible();
  });
});

for(const [name,sourceKeys,targetKeys,targetZ,height,expected] of [
 ['высота и Towering не складываются',['VEHICLE','TOWERING'],['INFANTRY'],0,3,3],
 ['стрельба с платформы по Aircraft',['INFANTRY'],['VEHICLE','FLY','AIRCRAFT'],0,3,4],
 ['цель тоже на платформе',['INFANTRY'],['INFANTRY'],3,3,4],
] as const)test('FIX [22.05,23.03] '+name,async({browser,baseURL})=>{
  const polygon=rect(14,15,16,7);
  const source=profile('Стрелок',[...sourceKeys],{weapons:[{...shooter,hit:4}]});
  const victim=profile('Цель',[...targetKeys]);
  const state=seed([source],[victim],[17,25],{phase:2,layout:{...plain,terrain:[
    {name:'Открытая площадка',category:'exposed',polygon,height,solids:[],platforms:[{polygon,height}]},
  ]}});
  state.models![0].position={x:17,y:19,z:height};
  state.models![1].position={x:25,y:19,z:targetZ};
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(expected);
  });
});

test('FIX [23.02] Перетаскивание через Aircraft обновляет поле соперника',async({browser,baseURL})=>{
  await room(browser,baseURL!,seed([rifle],[plane],[18,22]),async(a,b,live)=>{
    const token=b.locator('[data-board-model="1-0-0-0"]');
    const initialStyle=await token.getAttribute('style');
    await drag(a,'1-0-0-0',25);
    await expect(token).not.toHaveAttribute('style',initialStyle!);
    await expect.poll(()=>live.current().snapshot.models![0].position?.x).toBeGreaterThan(24.9);
  });
});

test('FIX [23.02] Advance может пройти через Aircraft, но позиция не может перекрывать базу',async({browser,baseURL})=>{
  await room(browser,baseURL!,seed([rifle],[plane],[18,22]),async(a,b,live)=>{
    await a.locator('[data-board-model="1-0-0-0"]').click();
    await a.getByRole('button',{name:'Advance · D6',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.advances?.['1-0']?.roll??0).toBeGreaterThan(0);
    // The full route must fit even the minimum Advance roll (8 + 1 inches).
    await liveOK(a,live,{type:'placeModel',id:'1-0-0-0',position:{x:24.5,y:19}});
    await liveOK(a,live,{type:'placeModel',id:'1-0-0-0',position:{x:22,y:19}});
    await a.getByRole('button',{name:'Завершить фазу',exact:true}).click();
    await expect(a.getByRole('alert').filter({hasText:/Пересечение с моделью/i}).first()).toBeVisible();
    expect(live.current().snapshot.phase).toBe(1);
  });
});

test('FIX [18.05] Две модели законно высаживаются дальше 3″ при занятой внутренней зоне',async({browser,baseURL})=>{
  const blockers=profile('Союзная модель',['INFANTRY'],{count:12,footprint:{shape:'round',diameter:63.5}});
  const cargo=profile('Пассажиры',['INFANTRY'],{count:2});
  const setup={sideWinner:1 as const,defender:1 as const,ready:[1,2] as Seat[],
    formations:{1:{reserves:[],passengers:[{unit:1,transport:'1-0-0-0'}]},2:{reserves:[],passengers:[]}}};
  const state=seed([carrier,cargo,blockers],[foe],[20,0,0,...Array(12).fill(0),45],{phase:2,active:2,setup});
  state.models![0].wounds=0; state.models![1].position=null; state.models![2].position=null;
  state.models!.slice(3,15).forEach((m,i)=>{
    const rad=i<6?2.5:4.5;
    const theta=Math.PI/3*(i<6?i:i-6+.5);
    m.position={x:20+rad*Math.cos(theta),y:19+rad*Math.sin(theta)};
  });
  state.deadlyDemise=['1-0-0-0'];
  state.emergencyDisembarkHazards={'1-0-0-0:1-1':true};
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'arriveUnit',id:'1-1-0-0',placements:[
      {id:'1-1-0-0',position:{x:25.85,y:18.45}},
      {id:'1-1-0-1',position:{x:25.85,y:19.55}},
    ]});
    for(const id of ['1-1-0-0','1-1-0-1']) await expect(b.locator('[data-board-model="'+id+'"]')).toBeVisible();
    expect(live.current().snapshot.models!.slice(1,3).every(model=>model.battleShocked)).toBe(true);
  });
});

const auditLeader = (wounds=45) => ({...profile('Псайкер-командир',['INFANTRY','CHARACTER','PSYKER'],{rules:['Leader'],wounds,save:6}),attachedTo:0});
const auditGuard = profile('Телохранитель',['INFANTRY'],{wounds:45,save:6,toughness:12});
const auditPrecisionGun = {...shooter,name:'Точная винтовка',attacks:36,hit:2,strength:4,ap:-6,keywords:['Precision']};
const auditAntiGun = {...auditPrecisionGun,name:'Антипсайкер',hit:null,keywords:['Torrent','Anti-Psyker 4+','Devastating Wounds']};

async function clearAttackResults(a:Page,b:Page){
  for(const p of [a,b]){
    const report=p.getByRole('dialog',{name:'Результат атаки',exact:true});
    if(await report.isVisible())await report.getByRole('button',{name:'Закрыть',exact:true}).click();
  }
}
for(const use of [true,false])test('ЛИДЕР-C [19.02,24.28] Precision: '+(use?'выбрать видимого лидера':'отказаться от назначения'),async({browser,baseURL})=>{
  const state=seed([profile('Снайпер',['INFANTRY'],{weapons:[auditPrecisionGun]})],[auditGuard,auditLeader()],[15,25,28],{phase:2});
  state.models![2].position!.y=21;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const hero=state.models![2].id, guard=state.models![1].id;
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:guard,weapon:0,allocatePrecision:true});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.attackRollWindow?.precisionTargets).toEqual([hero]);
    const choice=a.getByRole('button',{name:use?'Псайкер-командир · '+hero+' · видимая модель':'Обычный порядок распределения',exact:true});
    await choice.click();
    await expect.poll(()=>live.current().snapshot.lastShot?.losses?.length).toBe(1);
    expect(live.current().snapshot.lastShot?.losses?.[0].id).toBe(use?hero:guard);
    await expect(b.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
  });
});

test('ЛИДЕР-C [19.03,24.03] Anti-Psyker срабатывает по смешанному отряду, но не переназначает раны лидеру',async({browser,baseURL})=>{
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[auditAntiGun]})],[auditGuard,auditLeader()],[15,25,26.5],{phase:2});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const hero=state.models![2].id, guard=state.models![1].id;
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:guard,weapon:0});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.length).toBe(1);
    const shot=live.current().snapshot.lastShot!;
    const pool=shot.dicePools![0];
    expect(pool.wound.threshold).toBe(6);
    expect(pool.wound.rolls.filter(n=>n===4||n===5).length).toBeGreaterThan(0);
    expect(pool.devastatingWounds).toBe(pool.wound.rolls.filter(n=>n>=4).length);
    expect(shot.losses[0].id).toBe(guard);
    expect(live.current().snapshot.models?.find(m=>m.id===hero)?.wounds).toBe(45);
    console.log('mixed keywords',JSON.stringify({normal:pool.wound.threshold,critical:pool.devastatingWounds,dice:pool.wound.rolls}));
  });
});

const auditFiveBase = (count:number) => profile('Отряд с круглыми базами 40 мм',['INFANTRY'],{count,footprint:{shape:'round',diameter:40}});
for(const [label,from,changed,reason] of [
 ['две раздельные пары',[10,12.5,14.8,17.3],[[2,17.5],[3,20]],/связност|когерен/i],
 ['связная цепь шире 9″',[10,12.5,15,17.5,20],[[3,19],[4,22]],/связност|когерен/i],
] as const)test('СТРОЙ-C [03.03] окончание движения: '+label,async({browser,baseURL})=>{
  const state=seed([auditFiveBase(from.length)],[foe],[...from,48]);
  await room(browser,baseURL!,state,async(a,b,live)=>{
    for(const [i,x] of [...changed].reverse())await liveOK(a,live,{type:'placeModel',id:'1-0-0-'+i,position:{x,y:19}});
    await liveBlocked(a,live,{type:'request'},reason);
    expect(live.current().snapshot.phase).toBe(1);
    for(const [i] of changed)await liveOK(a,live,{type:'placeModel',id:'1-0-0-'+i,position:{x:from[i],y:19}});
    await liveOK(a,live,{type:'request'});
    await expect(a.getByRole('button',{name:'Подтвердить',exact:true})).toBeVisible();
  });
});

test('СТРОЙ-C [03.03] две пары после гибели центральной модели: до конца хода убрать две',async({browser,baseURL})=>{
  const state=seed([auditFiveBase(5)],[foe],[10,12.5,15,17.5,20,48],{phase:4,casualtyCoherence:['1-0']});
  state.models![2].wounds=0;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const count=()=>live.current().snapshot.models?.filter(m=>m.owner===1&&m.wounds>0).length;
    expect(count()).toBe(4);
    await liveBlocked(a,live,{type:'finishCoherenceCasualties',ids:['1-0-0-3']},/снимите моделей: 2/);
    await liveBlocked(a,live,{type:'finishCoherenceCasualties',ids:['1-0-0-0','1-0-0-3']},/когерен/i);
    await liveOK(a,live,{type:'removeCoherenceCasualty',id:'1-0-0-3'});
    expect(count()).toBe(3);
    await liveOK(a,live,{type:'removeCoherenceCasualty',id:'1-0-0-4'});
    expect(count()).toBe(2);
    await expect(b.locator('[data-board-model="1-0-0-4"]')).toHaveCount(0);
    await a.getByRole('button',{name:'Завершить фазу',exact:true}).click();
    await a.getByRole('button',{name:'Подтвердить',exact:true}).click();
    await b.getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>[live.current().snapshot.active,live.current().snapshot.phase]).toEqual([2,0]);
  });
});

test('ЛИДЕР-C [19.03 FAQ] после гибели псайкера следующий отряд не получает Anti-Psyker',async({browser,baseURL})=>{
  const own=[profile('Снайпер',['INFANTRY'],{weapons:[{...auditPrecisionGun,strength:24}]}),
    profile('Второй стрелок',['INFANTRY'],{weapons:[auditAntiGun]})];
  const state=seed(own,[auditGuard,auditLeader(1)],[15,17,25,26.5],{phase:2});
  state.models![1].position!.y=22;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const guard=state.models![2].id, hero=state.models![3].id;
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:guard,weapon:0,precisionTarget:hero});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.models?.find(m=>m.id===hero)?.wounds).toBe(0);
    const firstRemainder=live.current().snapshot.models?.find(m=>m.id===guard)?.wounds;
    expect(firstRemainder).toBeGreaterThan(0);
    await expect(a.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
    await clearAttackResults(a,b);
    await liveOK(a,live,{type:'proposeShot',attacker:'1-1-0-0',target:guard,weapon:0});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.wound.threshold).toBe(6);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.wound.rolls.some(n=>n===4||n===5)).toBe(true);
    expect(pool.devastatingWounds).toBe(pool.wound.rolls.filter(n=>n===6).length);
  });
});

test('ЛИДЕР-C [24.28] Precision не предлагает скрытого лидера при видимом телохранителе',async({browser,baseURL})=>{
  const state=seed([profile('Снайпер',['INFANTRY'],{weapons:[auditPrecisionGun]})],
    [auditGuard,auditLeader(),profile('Отдельная скрытая модель',['INFANTRY'])],[15,26,25,27],{phase:2,
      layout:{...plain,terrain:[{name:'Сплошная стена',category:'dense',height:8,polygon:rect(19,17.9,2,2.2),platforms:[]}]}});
  state.models![1].position!.y=22.3;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const guard=state.models![1].id,hero=state.models![2].id,control=state.models![3].id;
    const shot={type:'proposeShot',attacker:'1-0-0-0',weapon:0};
    await liveBlocked(a,live,{...shot,target:control},/видим|Line of Sight/i);
    await liveOK(a,live,{...shot,target:guard,allocatePrecision:true});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>({resolution:!!live.current().snapshot.lastShot||!!live.current().snapshot.attackRollWindow})).toEqual({resolution:true});
    const s=live.current().snapshot;
    if(s.attackRollWindow?.precisionTargets?.includes(hero)){
      console.log('hidden leader offered',JSON.stringify({guard,hero,control,window:s.attackRollWindow}));
      await expect(a.getByRole('button',{name:/Псайкер-командир.*видимая модель/})).toBeVisible();
    }
    expect(s.attackRollWindow?.precisionTargets??[]).not.toContain(hero);
    expect(s.lastShot?.losses[0]?.id).toBe(guard);
  });
});

test('СТРОЙ-C [03.03,03.03.01] при расстановке из резерва нужна одна группа, граница соседства ровно 2″',async({browser,baseURL})=>{
  const group=auditFiveBase(4);
  group.models[0].rules=['Deep Strike'];
  const state=seed([group],[foe],[0,0,0,0,48],{round:2,layout:reserveBoard,setup:reserveForms([0],[0])});
  state.models!.slice(0,4).forEach(m=>{m.position=null;});
  const action=(xs:number[])=>({type:'arriveUnit',id:'1-0-0-0',placements:xs.map((x,i)=>({id:'1-0-0-'+i,position:{x,y:19}}))});
  const step=2+40/25.4;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveBlocked(a,live,action([10,12.5,17.5,20]),/связност|когерен/i);
    await liveBlocked(a,live,action([10,12.5,12.5+step+0.05,22]),/связност|когерен/i);
    await liveOK(a,live,action([10,12.5,12.5+step,18.5]));
    await expect(b.locator('[data-board-model="1-0-0-3"]')).toBeVisible();
  });
});

test('ЛИДЕР-C [24.28] браузерный выбор скрытого персонажа при наличии видимого персонажа',async({browser,baseURL})=>{
  const defender={...auditGuard,models:[...auditGuard.models,
    {...auditLeader().models[0],name:'Скрытый командир'},
    {...auditLeader().models[0],name:'Видимый командир',keywords:['INFANTRY','CHARACTER']}]};
  const state=seed([profile('Снайпер',['INFANTRY'],{weapons:[auditPrecisionGun]})],[defender],[15,25,25,25],{phase:2,
    layout:{...plain,terrain:[{name:'Сплошная стена',category:'dense',height:8,polygon:rect(19,17.9,2,2.2),platforms:[]}]}});
  state.models![1].position!.y=22.3;
  state.models![3].position!.y=23.5;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const [,guard,hidden,seen]=state.models!;
    await drag(a,'1-0-0-0',guard.position!.x,guard.position!.y);
    const whole=a.getByRole('button',{name:'Вся стрельба отряда',exact:true});
    if(await whole.isVisible()) await whole.click();
    const draft=a.getByRole('complementary',{name:'Черновик атаки'});
    await draft.getByRole('button',{name:'Выбрать способности и рассчитать',exact:true}).click();
    const precision=a.getByRole('checkbox',{name:/Precision.*после бросков/});
    await expect(precision).toBeVisible();
    console.log('Draft visible characters',await a.getByLabel(/Precision · видимая модель/).locator('option').allTextContents());
    await precision.check();
    await a.getByRole('button',{name:'Предложить стрельбу',exact:true}).click();
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.attackRollWindow?.stage).toBe('precision');
    const ids=live.current().snapshot.attackRollWindow!.precisionTargets!;
    expect(ids).toContain(seen.id);
    const hiddenOption=a.getByRole('button',{name:/Скрытый командир.*видимая модель/});
    if(ids.includes(hidden.id)){
      await expect(hiddenOption).toBeVisible();
      await hiddenOption.click();
      await expect.poll(()=>live.current().snapshot.lastShot?.losses?.[0]?.id).toBe(hidden.id);
      console.log('Applied Precision to hidden leader',JSON.stringify({id:hidden.id,loss:live.current().snapshot.lastShot!.losses[0]}));
    }
    expect(ids).toEqual([seen.id]);
  });
});

const auditCarnifex=profile('Carnifexes',['TYRANIDS','MONSTER','CARNIFEXES'],{wounds:8,footprint:{shape:'round',diameter:60}});
const auditOldEye=profile('Old One Eye',['TYRANIDS','MONSTER','CHARACTER'],{wounds:9,footprint:{shape:'round',diameter:60},
  rules:['Leader','Alpha Leader'],weapons:[{...blade,name:'Когти, изолированная проверка бросков',attacks:60,hit:2,ap:-1}]});
for(const [kind,shouldReroll] of [['живой телохранитель',true],['погибший телохранитель',true],['начал без телохранителя',false]] as const)
test('СВЯЗКА-D [19.04] Alpha Leader: '+kind,async({browser,baseURL})=>{
  const attached=kind!=='начал без телохранителя';
  const own=attached?[auditCarnifex,{...auditOldEye,attachedTo:0}]:[auditOldEye];
  const foeUnit=profile('Большая цель',['VEHICLE'],{wounds:100});
  const state=seed(own,[foeUnit],attached?[23,20,17.5]:[20,17.5],{phase:4,fightMovement:fightSteps});
  if(kind==='погибший телохранитель')state.models![0].wounds=0;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const source=state.models!.find(m=>m.name==='Old One Eye')!.id;
    if(kind==='погибший телохранитель'){
      expect(state.rosterSources?.[1]?.[1]?.attachedTo).toBe(0);
      expect(state.models?.find(m=>m.id!==source&&m.owner===1)?.wounds).toBe(0);
    }
    await liveOK(a,live,{type:'proposeShot',mode:'melee',attacker:source,target:'2-0-0-0',weapon:0});
    await b.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.length).toBe(1);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    const misses=pool.hit.rolls.filter(n=>n===1).length;
    expect(misses).toBeGreaterThan(0);
    console.log('ALPHA',JSON.stringify({kind,misses,rerolls:pool.hitRerolls.map(r=>r.source)}));
    expect(pool.hitRerolls.filter(r=>r.source==='Alpha Leader')).toHaveLength(shouldReroll?misses:0);
  });
});

async function confirmAuditShotD(defender:Page) {
  const dialog=defender.getByRole('dialog');
  const reroll=dialog.getByRole('checkbox',{name:/Предлагать Command Re-roll/});
  if(await reroll.isVisible())await reroll.uncheck();
  await dialog.getByRole('button',{name:'Подтвердить',exact:true}).click();
}
async function finishAuditAttack(defender:Page, live:Awaited<ReturnType<typeof connect>>, sequence:number) {
  const skip=defender.getByRole('button',{name:'Пропустить переброс этого типа',exact:true});
  for(let i=0;i<4;i++){
    await expect.poll(async()=>live.current().snapshot.lastShot?.sequence===sequence || await skip.isVisible()).toBe(true);
    if(live.current().snapshot.lastShot?.sequence===sequence)return;
    await skip.click();
  }
  await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(sequence);
}
const auditTyrant=(extra:string[]=[])=>({...profile('Hive Tyrant',['TYRANIDS','MONSTER','CHARACTER'],{save:6,toughness:10,wounds:75,
  rules:['Leader',...extra],footprint:{shape:'round',diameter:60}}),attachedTo:0});
const auditTyrantGuard=profile('Tyrant Guard',['TYRANIDS','INFANTRY'],{wounds:4,toughness:8,save:6,rules:['Guardian Organism']});
for(const [inherent,multiplePools] of [[true,false],[false,false],[false,true]] as const)test('СВЯЗКА-D [19.04,24.12] '+(inherent?'контроль встроенного FNP':'Guardian Organism после гибели Guard')+(multiplePools?' в двух группах атак':''),async({browser,baseURL})=>{
  const gun={...auditAntiGun,name:'Контрольная атака',strength:20,keywords:['Torrent'],attacks:30};
  const source=profile('Первый атакующий',['INFANTRY'],{weapons:multiplePools?[gun,{...gun,name:'Второе оружие',strength:19}]:[gun]});
  const state=seed([source,{...source,name:'Второй атакующий'}],[auditTyrantGuard,auditTyrant(inherent?['Feel No Pain 5+']:[])],[15,17,24,27],{phase:2});
  state.models![1].position!.y=22;
  state.models![2].wounds=1;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const guard=state.models![2].id, tyrant=state.models![3].id;
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:guard,weapon:0,...(multiplePools?{additionalWeapons:[{attacker:'1-0-0-0',target:guard,weapon:1}]}:{})});
    await liveOK(b,live,{type:'approve'});
    await finishAuditAttack(b,live,1);
    const current=live.current().snapshot;
    console.log('GUARD DIAGNOSTIC',JSON.stringify({losses:current.lastShot?.losses,models:current.models?.map(m=>[m.id,m.wounds]),threshold:current.lastShot?.dicePools?.[0]?.wound.threshold}));
    expect(current.models?.find(m=>m.id===guard)?.wounds).toBe(0);
    const first=live.current().snapshot.lastShot!;
    expect(first.losses.some(l=>l.id===tyrant&&l.wounds>0)).toBe(true);
    const firstFnP=first.feelNoPainRolls??[];
    expect(firstFnP.some(r=>r.id===guard)).toBe(false);
    if(multiplePools){
      expect(first.dicePools).toHaveLength(2);
      expect(firstFnP.filter(r=>r.id===tyrant&&r.threshold===5).length).toBeGreaterThan(30);
    }
    await expect(a.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
    await clearAttackResults(a,b);
    await liveOK(a,live,{type:'proposeShot',attacker:'1-1-0-0',target:tyrant,weapon:0});
    await liveOK(b,live,{type:'approve'});
    await finishAuditAttack(b,live,2);
    expect(live.current().snapshot.lastShot?.losses?.[0]?.id).toBe(tyrant);
    const secondFnP=live.current().snapshot.lastShot!.feelNoPainRolls??[];
    console.log('GUARDIAN',JSON.stringify({inherent,firstLosses:first.losses,firstFnP:firstFnP.length,secondFnP:secondFnP.length}));
    expect(secondFnP.some(r=>r.id===tyrant&&r.threshold===5)).toBe(inherent);
    expect(firstFnP.some(r=>r.id===tyrant&&r.threshold===5)).toBe(true);
  });
});

const lightFeature={name:'Лёгкая баррикада',category:'light' as const,height:1,polygon:rect(25,24,2,1),platforms:[]};
const exposedFeature={...lightFeature,name:'Открытые обломки',category:'exposed' as const};
const auditObserver=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,attacks:30,range:36}]});
const auditTerrainTarget=(count:number)=>profile('Цель',['INFANTRY'],{count,wounds:40});
for(const [label,obs,setup,last,expected] of [
 ['лёгкий ландшафт: ровно 15″',8,'light',undefined,4],
 ['лёгкий ландшафт: 15.05″',7.95,'light',undefined,0],
 ['лёгкий ландшафт: 15.05″ после выстрела в предыдущем ходе',7.95,'light',4,4],
 ['лёгкий ландшафт: 15.05″ после выстрела два хода назад',7.95,'light',3,0],
 ['открытый ландшафт: 15.05″',7.95,'exposed',undefined,4],
 ['смешанная цель, одна модель вне открытой зоны',8,'mixed',undefined,3],
] as const)test('ВИДИМОСТЬ-D [13.08,13.09] '+label,async({browser,baseURL})=>{
  const mixed=setup==='mixed';
  const area=rect(22.4,15,mixed?2.4:7,11);
  const feature=setup==='light'?lightFeature:mixed?{...exposedFeature,polygon:rect(23,24,1,1)}:exposedFeature;
  const target=auditTerrainTarget(1);
  if(mixed)target.models.push({...target.models[0],name:'Вторая модель',save:6});
  const state=seed([auditObserver],[target],mixed?[obs,24,26.5]:[obs,24],
    {phase:2,round:2,layout:{...plain,terrainAreas:[area],terrain:[feature]},lastRangedAttackTurn:last?{'2-0':last}:undefined});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const cmd={type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0};
    if(!expected){await liveBlocked(a,live,cmd,/видим|обнаружен/i);return;}
    await liveOK(a,live,cmd);
    await confirmAuditShotD(b);
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.length).toBe(1);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    console.log('COVER',JSON.stringify({label,threshold:pool.hit.threshold,skillRule:pool.hit.skillRule}));
    expect(pool.hit.threshold).toBe(expected);
  });
});

for(const c of ['light','dense','exposed'] as const)test('ВИДИМОСТЬ-D [13.10] между стрелком и целью: '+c,async({browser,baseURL})=>{
  // Объект в стороне от луча; проверяется перекрытие всей областью, а не моделью стены.
  const area=rect(18,12,5,15);
  const feature={name:'Предмет в конце зоны',category:c,height:1,polygon:rect(20,25,1,1),platforms:[]};
  const state=seed([auditObserver],[profile('Техника',['VEHICLE'],{wounds:40})],[14,28],
    {phase:2,layout:{...plain,terrainAreas:[area],terrain:[feature]}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const cmd={type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0};
    if(c!=='exposed'){await liveBlocked(a,live,cmd,/видим/i);return;}
    await liveOK(a,live,cmd);
    await confirmAuditShotD(b);
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(3);
  });
});

test('СВЯЗКА-D [19.04.01] Guardian Organism проверка при живом Tyrant Guard',async({browser,baseURL})=>{
  const rifle=profile('Снайпер',['INFANTRY'],{weapons:[{...auditPrecisionGun,strength:20}]});
  const state=seed([rifle],[auditTyrantGuard,auditTyrant()],[15,23,26],{phase:2});
  state.models![2].position!.y=20.5;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const guard=state.models![1].id,tyrant=state.models![2].id;
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:guard,weapon:0,allocatePrecision:true});
    await confirmAuditShotD(b);
    await expect.poll(()=>live.current().snapshot.attackRollWindow?.precisionTargets).toEqual([tyrant]);
    await a.getByRole('button',{name:/Hive Tyrant.*видимая модель/}).click();
    await finishAuditAttack(b,live,1);
    const s=live.current().snapshot;
    expect(s.models?.find(m=>m.id===guard)?.wounds).toBe(4);
    const losses=s.lastShot?.losses??[], fnp=s.lastShot?.feelNoPainRolls??[];
    expect(losses.some(l=>l.id===tyrant&&l.wounds>0)).toBeTruthy();
    console.log('GUARD LIVING',JSON.stringify({losses,guardWounds:4,fnP:fnp.length}));
    expect(fnp.some(r=>r.id===tyrant&&r.threshold===5)).toBe(true);
  });
});

const auditFirstObs=profile('Наблюдатель',['INFANTRY'],{weapons:[{...shooter,range:36,attacks:20}]});
const auditFirstTarget=profile('Скрывающаяся пехота',['INFANTRY'],{wounds:45});
function auditDenseSide(partial:boolean){
  return {...plain,terrainAreas:[rect(5,11,38,17)],terrain:[
    {name:'Плотная стена',category:'dense' as const,height:8,polygon:partial?rect(24,13,.4,6.05):rect(24,23,.4,3),platforms:[]},
  ]};
}
const auditShot=(target='2-0-0-0',attacker='1-0-0-0')=>({type:'proposeShot',attacker,target,weapon:0});
async function expectShotE(a:Page,b:Page,live:Awaited<ReturnType<typeof connect>>,action= auditShot()){
  const before=live.current().snapshot.lastShot?.sequence??0;
  await liveOK(a,live,action);
  await confirmAuditShotD(b);
  await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(before+1);
}
for(const [gap,partial,upgrade,legal] of [
  [12,true,false,true],[12.05,true,false,false],[15,false,false,true],[15.05,false,false,false],
  [9,true,true,true],[9.05,true,true,false],[12,false,true,true],[12.05,false,true,false],
] as const)test('ЛАНДШАФТ-E [13.09.01,13.11.01] '+(partial?'край стены':'полная видимость')+' '+gap+'″ '+(upgrade?'с апгрейдом':'без апгрейда'),async({browser,baseURL})=>{
  const defender=upgrade?{...profile("Von Ryan's Leapers",['TYRANIDS','INFANTRY'],{wounds:45,footprint:{shape:'round',diameter:40}}),
    enhancements:['Cryptophotaic Camouflage (Upgrade)']}:auditFirstTarget;
  const offset=upgrade?(40+25.4)/50.8:1;
  const state=seed([auditFirstObs],[defender],[30-gap-offset,30],
    {phase:2,layout:auditDenseSide(partial),...(upgrade?{rosterDetachments:{2:['Ambush Predators']}}:{})});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    if(legal) await expectShotE(a,b,live);
    else await liveBlocked(a,live,auditShot(),/обнаружен|видим/i);
    console.log('DENSE-BORDER',JSON.stringify({gap,partial,upgrade,legal}));
  });
});

const solidFrame=(bottom:number,top:number)=>({...plain,terrainAreas:[rect(12,12,19,15)],terrain:[{
  name:'Стена с замкнутым проёмом',category:'dense' as const,polygon:rect(22,13,.45,12),height:8,platforms:[],
  solids:bottom===top?[{polygon:rect(22,13,.45,12),bottom:0,top:8}]:[{polygon:rect(22,13,.45,12),bottom:0,top:bottom},{polygon:rect(22,13,.45,12),bottom:top,top:8},
    {polygon:rect(22,13,.45,3),bottom,top},{polygon:rect(22,22,.45,3),bottom,top}],
}]});
for(const [kind,lo,hi,allowed] of [['проём целиком ниже 3″',1.7,2.8,false],['проём целиком выше 3″',3.2,4.5,true],['сплошная стена',3,3,false]] as const)
test('ЛАНДШАФТ-E [13.11] '+kind,async({browser,baseURL})=>{
  const state=seed([auditFirstObs],[profile('Модель техники',['VEHICLE'],{wounds:45})],[19,25],
    {phase:2,layout:solidFrame(lo,hi)});
  for(const piece of state.models!)piece.parts=[{kind:'platform',x:0,y:0,angle:0,width:25.4,length:25.4,height:101.6}];
  await room(browser,baseURL!,state,async(a,b,live)=>{
    if(allowed){await expectShotE(a,b,live);return;}
    const response=await gameCommand(a,live.current().code,auditShot());
    console.log('SOLID',JSON.stringify({kind,lo,hi,...response}));
    if(response.type==='ack') {
      await confirmAuditShotD(b);
      await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.length).toBe(1);
    }
    expect(response.type).toBe('error');
    expect(response.error).toMatch(/видим/i);
  });
});

test('ЛАНДШАФТ-E [13.06.01] через дверь можно пройти, но нельзя закончить ход поперёк проёма',async({browser,baseURL})=>{
  const door={...plain,terrainAreas:[rect(12,12,19,15)],terrain:[{
    name:'Плотная стена с дверью',category:'dense' as const,polygon:rect(22,13,.45,12),height:8,platforms:[],
    solids:[{polygon:rect(22,13,.45,4.5),bottom:0,top:8},{polygon:rect(22,20.5,.45,4.5),bottom:0,top:8},
      {polygon:rect(22,13,.45,12),bottom:2.8,top:8}],
  }]};
  const place=(x:number)=>({type:'placeModel',id:'1-0-0-0',position:{x,y:19}});
  for(const x of [26,22.225]){
    const state=seed([auditFirstObs],[foe],[19,39],{layout:door,phase:1});
    await room(browser,baseURL!,state,async(a,b,live)=>{
      const pos=await gameCommand(a,live.current().code,place(x));
      console.log('DOOR-MOVE',JSON.stringify({x,pos}));
      if(x===26){expect(pos.type).toBe('ack');await liveOK(a,live,{type:'request'});return;}
      if(pos.type==='error'){expect(pos.error).toMatch(/позиц|террейн|ландшафт|поверх/i);return;}
      await expect.poll(()=>live.current().snapshot.models?.[0]?.position?.x).toBeCloseTo(x,3);
      const end=await gameCommand(a,live.current().code,{type:'request'});
      if(end.type==='ack'){
        await a.getByRole('button',{name:'Подтвердить',exact:true}).click();
        await b.getByRole('button',{name:'Подтвердить',exact:true}).click();
        await expect.poll(()=>live.current().snapshot.phase).toBe(2);
      }
      console.log('DOOR-END',JSON.stringify({x,end,phase:live.current().snapshot.phase}));
      expect(end.type).toBe('error');
    });
  }
});

test('РАЗВЕДКА-E [06.01.01] Hypersensory Adaptations: видимость Lictor, а не всего войска',async({browser,baseURL})=>{
  const lictor=profile('Lictor',['TYRANIDS','INFANTRY']);
  const scout=profile('Другой разведчик',['TYRANIDS','INFANTRY'],{weapons:[shooter]});
  const occluded=profile('Цель за стеной',['VEHICLE']);
  const visible=profile('Цель в поле зрения',['VEHICLE']);
  const far=profile('Дальняя открытая цель',['VEHICLE']);
  const effect=(target:string)=>({type:'useHypersensoryAdaptations',unit:'1-0',target});
  for(const cleared of [false,true]){
    const state=seed([lictor,scout],[occluded,visible,far],[14,19,25,19,32],
      {phase:2,phaseOpening:'1:1:2',rosterDetachments:{1:['Ambush Predators']},scores:{1:cp(1)},layout:
      {...plain,terrain:[{name:'Сплошная стена',category:'dense',height:8,polygon:rect(18,15,1,5.8),platforms:[]}]}});
    state.models![0].position!.y=cleared?25:19;
    state.models![1].position!.y=30;
    state.models![3].position!.y=24;
    state.models![4].position!.y=25;
    await room(browser,baseURL!,state,async(a,b,live)=>{
      await liveBlocked(a,live,effect('2-2'),/видимую цель/);
      const open=a.getByRole('button',{name:'Hypersensory Adaptations · 1 CP',exact:true}).first();
      await open.click();
      const enemy=a.getByRole('button',{name:'Цель за стеной · 1 CP',exact:true});
      await expect(a.getByRole('button',{name:'Цель в поле зрения · 1 CP',exact:true})).toBeVisible();
      await expect(a.getByRole('button',{name:'Дальняя открытая цель · 1 CP',exact:true})).toHaveCount(0);
      if(cleared){
        await enemy.click();
        await expect.poll(()=>live.current().snapshot.scores?.[1]?.cp).toBe(0);
        expect(live.current().snapshot.rosterStratagemEffects?.['Stratagem Detection:1:2-0']).toBe('1:1:2');
        return;
      }
      await expect(enemy).toHaveCount(0);
      await liveBlocked(a,live,effect('2-0'),/видимую цель/);
      await a.getByRole('dialog').getByRole('button',{name:'Отмена',exact:true}).click();
      await expectShotE(a,b,live,auditShot('2-0-0-0','1-1-0-0'));
    });
  }
});

for(const fired of [false,true])test('РАЗВЕДКА-E [13.09.01 FAQ] Rangers '+(fired?'выстрелили':'выбраны и пропустили стрельбу'),async({browser,baseURL})=>{
  const rangers=profile('Rangers',['AELDARI','INFANTRY'],{weapons:[{...shooter,name:'Ranger rifle',range:36,attacks:1}],
    wounds:40,footprint:{shape:'round',diameter:32}});
  const scene={...plain,terrainAreas:[rect(22,15,7,11)],terrain:[lightFeature]};
  const state=seed([auditFirstObs],[rangers],[7,24],{phase:2,active:2,firstPlayer:2,layout:scene,rosterDetachments:{2:['Path of the Outcast']},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(b,live,{type:'selectShootingUnit',id:'2-0-0-0'});
    if(fired){
      await expectShotE(b,a,live,auditShot('1-0-0-0','2-0-0-0'));
      await clearAttackResults(b,a);
    }else await liveOK(b,live,{type:'selectShootingUnit',id:'2-0-0-0',finish:true});
    expect(!!live.current().snapshot.lastRangedAttackTurn?.['2-0']).toBe(fired);
    for(const [active,phase] of [[2,3],[2,4],[1,0],[1,1],[1,2]]){
      const mover=active===2||phase===0?b:a, peer=mover===a?b:a;
      await liveOK(mover,live,{type:'request'});
      await liveOK(mover,live,{type:'approve'});
      await liveOK(peer,live,{type:'approve'});
      await expect.poll(()=>[live.current().snapshot.active,live.current().snapshot.phase]).toEqual([active,phase]);
    }
    if(fired){await expectShotE(a,b,live);return;}
    const res=await gameCommand(a,live.current().code,auditShot());
    console.log('PASS-HIDDEN',JSON.stringify({res,shotMark:live.current().snapshot.lastRangedAttackTurn?.['2-0'],shooting:live.current().snapshot.shooting}));
    expect(res.type).toBe('error');
    expect(res.error).toMatch(/обнаружен|видим/i);
  });
});

test('РАЗВЕДКА-E [06.01.01] Hypersensory +6″ только для отмеченной цели и видно другому стрелку',async({browser,baseURL})=>{
  const lictor=profile('Lictor',['TYRANIDS','INFANTRY']);
  const scout=profile('Другой стрелок',['TYRANIDS','INFANTRY'],{weapons:[{...shooter,range:36}]});
  const marked=profile('Метка',['INFANTRY'],{wounds:45});
  const other=profile('Не отмечен',['INFANTRY'],{wounds:45});
  const state=seed([lictor,scout],[marked,other],[17,7,26,26],{phase:2,phaseOpening:'1:1:2',
    rosterDetachments:{1:['Ambush Predators']},scores:{1:cp(1),2:cp(0)},layout:{...plain,terrainAreas:[rect(23,13,7,13)],terrain:[lightFeature]}});
  state.models![0].position!.y=22;
  state.models![1].position!.y=20;
  state.models![2].position!.y=17;
  state.models![3].position!.y=22;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const shoot=(id:string)=>auditShot(id,'1-1-0-0');
    await liveBlocked(a,live,shoot('2-0-0-0'),/видим|обнаружен/i);
    await liveOK(a,live,{type:'useHypersensoryAdaptations',unit:'1-0',target:'2-0'});
    await liveBlocked(a,live,shoot('2-1-0-0'),/видим|обнаружен/i);
    await expectShotE(a,b,live,shoot('2-0-0-0'));
  });
});

for(const [ignore, vehicle, screen, threshold] of [
  [false,false,false,4], [true,false,false,3], [false,true,false,3],
  [false,true,true,4], [true,true,true,3],
] as const)test('УКРЫТИЕ-F [13.08] '+JSON.stringify({ignore,vehicle,screen,threshold}),async({browser,baseURL})=>{
  const rifle={...shooter,name:'Контроль укрытия',range:36,hit:3,attacks:20,keywords:ignore?['Ignores Cover']:[]};
  const shooterUnit=profile('Стрелок',['INFANTRY'],{weapons:[rifle]});
  const targetUnit=profile('Цель',[vehicle?'VEHICLE':'INFANTRY'],{wounds:45,footprint:{shape:'round',diameter:50}});
  const terrain=screen?[{name:'Узкая стена',category:'dense' as const,height:3,platforms:[],polygon:rect(23,19,.4,1.15)}]:[];
  const state=seed([shooterUnit],[targetUnit],[19,27],{phase:2,layout:{...plain,terrain,terrainAreas:[rect(26,15,3,10)]}});
  for(const model of state.models!)model.position!.y=20;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await expectShotE(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(threshold);
  });
});

const mortalPsychophage=profile('Psychophage (изолированный профиль)',['TYRANIDS','MONSTER','PSYCHOPHAGE'],{
  wounds:10,toughness:9,movement:12,save:3,rules:['Feel No Pain 5+'],
  // One attack isolates allocation; the printed WS/S/AP/D and critical keywords are unchanged.
  weapons:[{...blade,name:'Talons and betentacled maw',attacks:1,hit:3,strength:6,ap:-2,damage:2,
    keywords:['Devastating Wounds','Anti-Psyker 4+']}],
});
const mortalSquad=(psyker=false,fnP=false)=>profile('Двухранные модели',
  ['INFANTRY',...(psyker?['PSYKER']:[])],{count:2,wounds:2,toughness:3,save:6,rules:fnP?['Feel No Pain 5+']:[]});
const hp16=(s:Snapshot)=>s.models!.filter(m=>m.owner===2).map(m=>m.wounds);
function injured16(s:Snapshot){s.models![1].wounds=1;s.models![2].position!.y+=1.25;return s;}
test('УРОН-G [06.02,15.06] Crushing Impact переносит обычную смертельную рану на следующую модель',async({browser,baseURL})=>{
  test.setTimeout(120000);
  let two=false;
  for(let attempt=0;attempt<9&&!two;attempt++){
    const s=injured16(seed([mortalPsychophage],[mortalSquad()],[18,24,24],{phase:3,scores:{1:cp(1),2:cp(0)},
      charges:{'1-0':{phase:'1:1:3',dice:[6,6],moved:false,targets:['2-0']}}}));
    await room(browser,baseURL!,s,async(a,b,live)=>{
      await liveOK(a,live,{type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:22.6,y:19}}]});
      expect(live.current().snapshot.crushingImpactWindow).toBe('1-0');
      await liveOK(a,live,{type:'useCrushingImpact',id:'1-0-0-0',target:'2-0'});
      const after=live.current().snapshot;
      const log=live.current().events.slice().reverse().find(e=>e.label.includes('Crushing Impact')&&e.label.includes('D6:'))?.label??'';
      const dice=(/D6: ([1-6](?:, [1-6])*)/.exec(log)?.[1]??'').split(', ').map(Number);
      expect(dice).toHaveLength(9);
      const mortals=Math.min(6,dice.filter(d=>d>=5).length);
      const expected=[Math.max(0,1-mortals),Math.max(0,2-Math.max(0,mortals-1))];
      expect(hp16(after)).toEqual(expected);
      expect(after.lastShot).toBeUndefined();
      expect(after.scores?.[1]?.cp).toBe(0);
      if(!expected[0])await expect(b.locator('[data-board-model="2-0-0-0"]')).toHaveCount(0);
      console.log('MORTAL-SPILL',JSON.stringify({dice,mortals,hp:hp16(after)}));
      two=mortals>=2;
    });
  }
  expect(two,'нужен реальный бросок минимум с двумя смертельными ранами').toBeTruthy();
});

for(const variant of ['обычная рана D2','Devastating Wounds D2','Devastating Wounds D2 с FNP'] as const)
test('УРОН-G [06.02,06.02.01,24.10] '+variant,async({browser,baseURL})=>{
  test.setTimeout(150000);
  const critical=variant!=='обычная рана D2', fnP=variant.endsWith('FNP');
  let hitBranch=false;
  for(let attempt=0;attempt<13&&!hitBranch;attempt++){
    const s=injured16(seed([mortalPsychophage],[mortalSquad(critical,fnP)],[22.6,24,24],
      {phase:4,fightMovement:fightSteps,scores:{1:cp(0),2:cp(0)}}));
    await room(browser,baseURL!,s,async(a,b,live)=>{
      await liveOK(a,live,{type:'proposeShot',mode:'melee',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
      await liveOK(b,live,{type:'approve'});
      await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
      const after=live.current().snapshot, shot=after.lastShot!, pool=shot.dicePools![0];
      if(critical ? (pool.devastatingWounds??0)!==1 : !!pool.devastatingWounds || pool.saves.length!==1 || !pool.damage.length)return;
      expect(pool.saves).toHaveLength(critical?0:1);
      expect(hp16(after)[1]).toBe(2);
      if(fnP){
        expect(shot.feelNoPainRolls?.length??0).toBeGreaterThan(0);
        expect(shot.feelNoPainRolls?.every(r=>r.id==='2-0-0-0'&&r.threshold===5)).toBeTruthy();
      }else{
        expect(hp16(after)).toEqual([0,2]);
        await expect(b.locator('[data-board-model="2-0-0-0"]')).toHaveCount(0);
      }
      const outcome=JSON.stringify({variant,wound:pool.wound.rolls,saves:pool.saves.length,hp:hp16(after),fnP:shot.feelNoPainRolls??[]});
      console.log('DAMAGE-G',outcome);hitBranch=true;
    });
  }
  expect(hitBranch,'реальный бросок нужной ветви').toBeTruthy();
});

for(const use of [true,false])test('УРОН-G [24.28.01,15.03] Epic Challenge + Devastating Wounds: '+(use?'выбор видимого лидера':'обычное распределение'),async({browser,baseURL})=>{
  test.setTimeout(150000);
  const broodlord=profile('Broodlord (изолированный профиль)',['TYRANIDS','INFANTRY','CHARACTER'],{weapons:[
    {...blade,name:'Broodlord claws and talons',attacks:1,hit:2,strength:6,ap:-2,damage:3,keywords:['Twin-linked','Devastating Wounds']},
  ]});
  const guard=profile('Телохранитель',['INFANTRY'],{toughness:13,wounds:4,save:6});
  const hero={...profile('Видимый лидер',['INFANTRY','CHARACTER'],{save:6,wounds:2,rules:['Leader']}),attachedTo:0};
  let critical=false;
  for(let i=0;i<15&&!critical;i++){
    const s=seed([broodlord],[guard,hero],[22.6,24,23.6],{phase:4,
      charges:{'1-0':{phase:'1:1:3',dice:[6,6],moved:true,targets:['2-0']}},
      fightMovement:fightSteps,scores:{1:cp(1),2:cp(0)}});
    s.models![2].position!.y=20.25;
    s.models![2].wounds=1;
    await room(browser,baseURL!,s,async(a,b,live)=>{
      await liveOK(a,live,{type:'useEpicChallenge',id:'1-0-0-0'});
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
      await liveOK(a,live,{type:'proposeShot',mode:'melee',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0,allocatePrecision:true});
      await liveOK(b,live,{type:'approve'});
      await expect.poll(()=>live.current().snapshot.attackRollWindow?.stage==='precision'||!!live.current().snapshot.lastShot).toBe(true);
      if(!live.current().snapshot.attackRollWindow)return;
      expect(live.current().snapshot.attackRollWindow?.precisionTargets).toEqual(['2-0-1-0']);
      await a.getByRole('button',{name:use?/Видимый лидер.*видимая модель/:/Обычный порядок распределения/}).click();
      await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
      const end=live.current().snapshot,pool=end.lastShot!.dicePools![0];
      expect(pool.devastatingWounds).toBe(1);expect(pool.saves).toHaveLength(0);
      expect(hp16(end)).toEqual(use?[4,0]:[1,1]);
      await expect(b.locator('[data-board-model="2-0-1-0"]')).toHaveCount(use?0:1);
      console.log('PRECISION-MORTAL',JSON.stringify({use,hp:hp16(end),saves:pool.saves.length}));critical=true;
    });
  }
  expect(critical,'наблюдался одиночный крит с окном Precision').toBeTruthy();
});

test('УРОН-G [04.03.02] деление четырёх атак ближнего боя 1+3, нулевая доля запрещена',async({browser,baseURL})=>{
  const state=seed([profile('Боец',['INFANTRY'],{weapons:[{...blade,attacks:4}]})],
    [profile('Первая цель',['INFANTRY']),profile('Вторая цель',['INFANTRY'])],[20,21.5,18.5],
    {phase:4,fightMovement:fightSteps,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const attack={type:'proposeShot',mode:'melee',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0};
    await liveBlocked(a,live,{...attack,splitTargets:[{target:'2-1-0-0',attacks:4}]},/атак|распредел/i);
    await liveOK(a,live,{...attack,splitTargets:[{target:'2-1-0-0',attacks:3}]});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    expect(live.current().snapshot.lastShot?.declarations?.map(entry=>entry.attacks)).toEqual([1,3]);
    expect(live.current().snapshot.lastShot?.dicePools?.map(entry=>entry.attackCounts)).toEqual([[1],[3]]);
    console.log('SPLIT-G',[1,3]);
  });
});

test('УРОН-G [04.03.03,04.03.04] Unseen Lurkers: переназначение цели не расходует выстрел',async({browser,baseURL})=>{
  const shooterUnit=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,range:36}]});
  const target=profile('Vanguard',['TYRANIDS','INFANTRY','VANGUARD INVADER'],{wounds:20});
  const replacement=profile('Другая цель',['TYRANIDS','INFANTRY'],{wounds:20});
  const s=seed([shooterUnit],[target,replacement],[13,33,25],{phase:2,rosterDetachments:{2:['Vanguard Onslaught']},scores:{1:cp(0),2:cp(1)}});
  s.models![2].position!.y=22;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const shot=(target:string)=>({type:'proposeShot',attacker:'1-0-0-0',target,weapon:0});
    await liveOK(a,live,shot('2-0-0-0'));
    await liveOK(b,live,{type:'useRosterStratagem',rule:'Unseen Lurkers',units:['2-0']});
    expect(live.current().snapshot.pending).toBeNull();
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(0);
    expect(live.current().snapshot.lastRangedAttackTurn?.['1-0']).toBeUndefined();
    await liveBlocked(a,live,shot('2-0-0-0'),/Unseen Lurkers/);
    await expectShotE(a,b,live,shot('2-1-0-0'));
    expect(live.current().snapshot.lastRangedAttackTurn?.['1-0']).toBe(3);
    expect(live.current().snapshot.shooting?.targets?.['1-0']).toEqual(['2-1']);
    console.log('RETARGET-G',JSON.stringify({vanguard:hp16(live.current().snapshot)[0],target:'2-1',used:live.current().snapshot.lastRangedAttackTurn?.['1-0']}));
  });
});

for(const [half,near,expected] of [[false,true,5],[true,false,2],[true,true,3]] as const)
test('ПОТЕРИ-H [05.04.02,02.02.01] Melta и деление урона '+JSON.stringify({half,near,expected}),async({browser,baseURL})=>{
  const gun={...shooter,name:'Контрольная Melta',range:24,hit:null,attacks:12,strength:20,ap:-6,damage:3,keywords:['Melta 2','Torrent']};
  const source=profile('Стрелок',['INFANTRY'],{weapons:[gun]});
  const target=profile('Демон-принц',['HERETIC ASTARTES','MONSTER'],{wounds:90,toughness:4,save:6,rules:half?['Formidably Resilient']:[]});
  const s=seed([source],[target],[12,near?20:26],{phase:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await expectShotE(a,b,live);
    const d=live.current().snapshot.lastShot!.dicePools![0].damage;
    expect(d.length).toBeGreaterThan(0);
    console.log('MOD-H',JSON.stringify({half,near,expected,rolled:[...new Set(d.map(r=>r.rolled))]}));
    expect([...new Set(d.map(r=>r.rolled))]).toEqual([expected]);
  });
});

test('ПОТЕРИ-H [05.04.03] атака дошла до расчёта урона, но FNP сохранил рану',async({browser,baseURL})=>{
  const gun={...shooter,hit:null,attacks:12,strength:20,ap:-6,damage:1,keywords:['Torrent']};
  const target=profile('Цель FNP 2+',['INFANTRY'],{wounds:60,toughness:4,save:6,rules:['Feel No Pain 2+']});
  const s=seed([profile('Стрелок',['INFANTRY'],{weapons:[gun]})],[target],[12,20],{phase:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await expectShotE(a,b,live);
    const end=live.current().snapshot, shot=end.lastShot!, d=shot.dicePools![0].damage;
    expect(d.some(x=>x.rolled===1&&x.lost===0)).toBeTruthy();
    expect(end.models![1].wounds).toBe(60-d.reduce((total,x)=>total+x.lost,0));
    expect(shot.feelNoPainRolls?.some(r=>r.rolled>=2&&r.threshold===2)).toBeTruthy();
    console.log('FNP-H',JSON.stringify({resolved:d.length,ignored:d.filter(r=>!r.lost).length,hp:end.models![1].wounds}));
  });
});

for(const use of [true,false])test('ПОТЕРИ-H [05.04.04,05.04.05] Mortarion Boon of Death '+(use?'применён':'отклонён'),async({browser,baseURL})=>{
  test.setTimeout(80000);
  let covered=false;
  const gun={...blade,name:'Клинок',attacks:20,hit:2,strength:20,ap:-6,damage:5};
  const source=profile('Атакующий',['INFANTRY'],{wounds:4,weapons:[gun]});
  const target=profile('Боец Гвардии Смерти',['DEATH GUARD','INFANTRY'],{wounds:4,save:6,weapons:[gun]});
  const mort=profile('Mortarion',['DEATH GUARD','MONSTER','CHARACTER'],{wounds:16,rules:['Boon of Death']});
  const s=seed([source],[target,mort],[20,21.3,26],{phase:4,fightMovement:fightSteps,scores:{1:cp(0),2:cp(0)}});
  for(let attempt=0;attempt<6&&!covered;attempt++)await room(browser,baseURL!,structuredClone(s),async(a,b,live)=>{
    const hit=(attacker:string,target:string)=>({type:'proposeShot',mode:'melee',attacker,target,weapon:0});
    await liveOK(a,live,hit('1-0-0-0','2-0-0-0'));
    await liveBlocked(b,live,{type:'approve'},/Boon of Death/);
    await liveOK(b,live,{type:'resolveBoonOfDeath',id:'2-1-0-0',...(use?{target:'2-0'}:{})});
    await liveOK(b,live,{type:'approve'});
    const first=live.current().snapshot;
    expect(first.models![1].wounds).toBe(0);
    const label=live.current().events.slice().reverse().find(e=>/Boon of Death · 2-0-0-0 · D6:/.test(e.label))?.label??'';
    const roll=Number(/Boon of Death · 2-0-0-0 · D6: ([1-6])/.exec(label)?.[1]);
    if(use)expect(roll).toBeGreaterThanOrEqual(1);
    expect(first.retainedFighters?.['2-0-0-0']).toBe(use&&roll>=2?'Boon of Death':undefined);
    if(!use||roll===1){
      await expect(b.locator('[data-board-model="2-0-0-0"]')).toHaveCount(0);
      if(!use)covered=true;
      console.log('BOON-H',JSON.stringify({use,roll:use?roll:null,retained:false}));
      return;
    }
    expect(first.models![1].position).not.toBeNull();
    await clearAttackResults(a,b);
    await expect(b.locator('[data-board-model="2-0-0-0"]')).toBeVisible();
    await liveOK(b,live,hit('2-0-0-0','1-0-0-0'));
    await liveOK(a,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(2);
    expect(live.current().snapshot.models![0].wounds).toBe(0);
    expect(live.current().snapshot.models![1].position).toBeNull();
    expect(live.current().snapshot.retainedFighters?.['2-0-0-0']).toBeUndefined();
    covered=true;
    console.log('BOON-H',JSON.stringify({roll,retained:true,struckBack:true,removed:true}));
  });
  expect(covered,'подтверждён проход Boon of Death или отказ').toBeTruthy();
});

test('ПОТЕРИ-H [05.04.04,05.04.06] Deadly Demise сохраняет базу для замера 6″ и срабатывает после залпа',async({browser,baseURL})=>{
  test.setTimeout(100000);
  let triggered=false;
  for(let i=0;i<8&&!triggered;i++){
    const gun={...shooter,range:30,hit:null,attacks:15,strength:20,ap:-6,damage:2,keywords:['Torrent']};
    const source=profile('Стрелок',['INFANTRY'],{weapons:[gun]});
    const exploded=profile('Cyclops (изолированная геометрия)',['ASTRA MILITARUM','VEHICLE'],{wounds:2,save:6,
      rules:['Deadly Demise 1','Unstable Payload']});
    const s=seed([source,profile('Ровно 6″',['INFANTRY']),profile('Дальше 6″',['INFANTRY'])],[exploded],
      [9,17,31.05,24],{phase:2,scores:{1:cp(0),2:cp(0)}});
    s.models![0].position!.y=24;
    await room(browser,baseURL!,s,async(a,b,live)=>{
      await expectShotE(a,b,live,auditShot('2-0-0-0','1-0-0-0'));
      const first=live.current().snapshot;
      expect(first.lastShot?.dicePools?.[0]?.attackCounts).toEqual([15]);
      expect(first.models![3].wounds).toBe(0);
      expect(first.models![3].position?.x).toBe(24);
      expect(first.deadlyDemise).toContain('2-0-0-0');
      expect(first.models![1].wounds).toBe(8);
      await liveOK(b,live,{type:'resolveDeadlyDemise',id:'2-0-0-0'});
      const after=live.current().snapshot;
      const log=live.current().events.slice().reverse().find(e=>e.label.includes('Deadly Demise')&&e.label.includes('D6:'))?.label??'';
      const die=Number(/D6: ([1-6])/.exec(log)?.[1]);
      expect(die).toBeGreaterThanOrEqual(1);
      triggered=die>=4;
      expect(after.models![1].wounds).toBe(triggered?7:8);
      expect(after.models![2].wounds).toBe(8);
      expect(after.deadlyDemise ?? []).not.toContain('2-0-0-0');
      await expect(b.locator('[data-board-model="2-0-0-0"]')).toHaveCount(0);
      console.log('DEMISE-H',JSON.stringify({die,near:after.models![1].wounds,far:after.models![2].wounds}));
    });
  }
  expect(triggered,'хотя бы один бросок активирует детонацию').toBeTruthy();
});

test('ЗАМЕР-H [05.04.06] Reclaim Biomass измеряется от последней модели отряда, а не от первой потери',async({browser,baseURL})=>{
  const source=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,range:36,hit:null,attacks:25,strength:20,ap:-6,damage:2,keywords:['Torrent']}]});
  const unit=profile('Гибнущий отряд',['TYRANIDS','INFANTRY'],{count:2,wounds:2,save:6});
  const harvester=(name:string)=>profile(name,['TYRANIDS','MONSTER','HARVESTER'],{wounds:10});
  const s=seed([source],[unit,harvester('Возле первой потери'),harvester('Возле последней потери')],[10,23,20,13,30],
    {phase:2,rosterDetachments:{2:['Assimilation Swarm']},scores:{1:cp(0),2:cp(1)}});
  s.models![0].position!.y=25;
  s.models![2].wounds=1; // Original token order is deliberately opposite to casualty order.
  s.models![3].wounds=5;
  s.models![4].wounds=5;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShot());
    await liveOK(b,live,{type:'approve'});
    // Explicit approval omits Command Re-roll and keeps the Harvester's CP intact.
    await finishAuditAttack(b,live,1);
    const end=live.current().snapshot;
    expect(end.models!.slice(1,3).map(m=>m.wounds)).toEqual([0,0]);
    const order=end.manualStratagemCasualties?.models.filter(m=>m.id.startsWith('2-0-')).map(m=>m.id);
    console.log('LAST-H',JSON.stringify({order,lastExpected:'2-0-0-0'}));
    expect(order).toEqual(['2-0-0-1','2-0-0-0']);
    const regen=(source:string,heal:string)=>({type:'useAssimilationRegeneration',rule:'Reclaim Biomass',source,unit:source,heal});
    await liveBlocked(b,live,regen('2-1','2-1-0-0'),/Reclaim Biomass/);
    await liveOK(b,live,regen('2-2','2-2-0-0'));
    expect(live.current().snapshot.models!.slice(3,5).map(m=>m.wounds)).toEqual([5,expect.any(Number)]);
    expect(live.current().snapshot.models![4].wounds).toBeGreaterThan(5);
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(0);
  });
});

for(const [attached,dead,threshold] of [[false,false,3],[true,false,3],[true,true,2]] as const)
test('БРОНЯ-H [05.02.01] смешанная Toughness '+JSON.stringify({attached,dead,threshold}),async({browser,baseURL})=>{
  const low=profile('T3',['INFANTRY'],{toughness:3,wounds:35,save:5});
  low.models.push({...low.models[0],name:'T5',toughness:5,save:6});
  const leader={...profile('Лидер T9',['INFANTRY','CHARACTER'],{toughness:9,wounds:40,save:6,rules:['Leader']}),attachedTo:0};
  const attack=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,name:'Контроль S6',hit:null,attacks:5,strength:6,ap:-2,keywords:['Torrent']}]});
  const s=seed([attack],attached?[low,leader]:[low],attached?[12,22,23,24]:[12,22,23],
    {phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models![2].position!.y=20.4;
  if(attached)s.models![3].position!.y=21.5;
  if(dead)s.models![2].wounds=0;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await expectShotE(a,b,live);
    const actual=live.current().snapshot.lastShot!.dicePools![0].wound.threshold;
    expect(actual).toBe(threshold);
    console.log('TOUGH-H',JSON.stringify({attached,dead,threshold:actual}));
  });
});

for(const variant of ['living','destroyed','not-warlord'] as const)test('РАУНД-H [07.01–07.02] Strategic Commander '+variant,async({browser,baseURL})=>{
  const keywords=['TYRANIDS','MONSTER','CHARACTER'];
  const swarmlord=profile('The Swarmlord',variant==='not-warlord'?keywords:[...keywords,'WARLORD'],{rules:['Strategic Commander']});
  const captain=profile('Командир',variant==='not-warlord'?[...keywords,'WARLORD']:keywords);
  const state=seed([swarmlord,captain],[foe],[12,16,44],{phase:4,round:1,active:2,scores:{1:cp(2),2:cp(3)},fightMovement:{...fightSteps,phase:'1:2:4'}});
  if(variant==='destroyed') state.models![0].wounds=0;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await b.getByRole('button',{name:'Завершить фазу',exact:true}).click();
    await b.getByRole('button',{name:'Подтвердить',exact:true}).click();
    expect(live.current().snapshot.round).toBe(1);
    expect(live.current().snapshot.scores).toEqual(state.scores);
    await a.getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>[live.current().snapshot.round,live.current().snapshot.phase,live.current().snapshot.active]).toEqual([2,0,1]);
    const s=live.current().snapshot, label=live.current().events.at(-1)?.label??'';
    expect([s.scores?.[1]?.cp,s.scores?.[2]?.cp]).toEqual([variant==='living'?4:3,4]);
    expect(label.includes('Strategic Commander: +1 CP')).toBe(variant==='living');
    if(variant==='living')expect(label.indexOf('Strategic Commander: +1 CP')).toBeLessThan(label.indexOf('обоим +1 CP'));
    console.log('STRATEGIC',JSON.stringify({variant,cp:[s.scores?.[1]?.cp,s.scores?.[2]?.cp],label}));
  });
});

for (const attacks of [1,12]) test('РАСПРЕД-H [05.03,05.04.01] скрытый лидер после телохранителя; A='+attacks, async({browser,baseURL})=>{
  const weapon={...auditPrecisionGun,name:'Обычные выстрелы',hit:null,attacks,strength:30,ap:-8,keywords:['Torrent']};
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[weapon]})],
    [profile('Телохранитель',['INFANTRY'],{wounds:1,save:6}),auditLeader(),profile('Скрытая отдельная цель',['INFANTRY'])],[15,26,25,27],{phase:2,
      layout:{...plain,terrain:[{name:'Сплошная стена',category:'dense',height:8,polygon:rect(19,17.9,2,2.2),platforms:[]}]}});
  state.models![1].position!.y=22.3;
  const [source,guard,leader,other]=state.models!;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const shot={type:'proposeShot',attacker:source.id,weapon:0};
    await liveBlocked(a,live,{...shot,target:other.id},/видим|Line of Sight/i);
    await liveOK(a,live,{...shot,target:guard.id});
    await confirmAuditShotD(b);
    await finishAuditAttack(b,live,1);
    const result=live.current().snapshot.lastShot!;
    const wounds=result.dicePools![0].wound.rolls.filter(d=>d>=2).length;
    if(attacks>1)expect(wounds).toBeGreaterThan(1);
    expect(live.current().snapshot.models!.find(m=>m.id===guard.id)?.wounds).toBe(wounds?0:1);
    expect(live.current().snapshot.models!.find(m=>m.id===leader.id)!.wounds).toBe(Math.max(0,leader.wounds-Math.max(0,wounds-1)));
    if(wounds)await expect(b.locator('[data-board-model="'+guard.id+'"]')).toHaveCount(0);
    console.log('HIDDEN-ALLOC',JSON.stringify({attacks,wounds,losses:result.losses}));
  });
});

for(const criticalFirst of [true,false])test('РАСПРЕД-H [05.03.02] Piercing Talons '+(criticalFirst?'криты первыми':'обычные первыми'),async({browser,baseURL})=>{
  const weapon={name:'Prime talons',count:1,range:null,attacks:7,hit:2,strength:6,ap:-1,damage:2,keywords:[]};
  const prime={...profile('Winged Tyranid Prime',['TYRANIDS','INFANTRY','CHARACTER'],{weapons:[weapon]}),
    enhancements:['Piercing Talons']};
  const gargoyle=profile('Gargoyle',['TYRANIDS','INFANTRY'],{wounds:1,save:6,toughness:3});
  const leader={...profile('Winged Tyranid Prime',['TYRANIDS','INFANTRY','CHARACTER'],{wounds:6,save:4,rules:['Leader']}),attachedTo:0};
  const state=seed([prime],[gargoyle,leader],[20,21.5,22.5],{phase:4,fightMovement:fightSteps,rosterDetachments:{1:['Unending Swarm']}});
  let observed=false;
  for(let attempt=0;attempt<12&&!observed;attempt++)await room(browser,baseURL!,state,async(a,b,live)=>{
    const [source,guard,hero]=state.models!;
    await liveOK(a,live,{type:'proposeShot',mode:'melee',attacker:source.id,target:guard.id,weapon:0});
    await confirmAuditShotD(b);
    await expect.poll(()=>!!(live.current().snapshot.attackRollWindow||live.current().snapshot.lastShot)).toBe(true);
    const window=live.current().snapshot.attackRollWindow;
    if(!window)return;
    expect(window).toMatchObject({rule:'Piercing Talons',stage:'savePoolOrder',owner:1});
    const button=(p:Page)=>p.getByRole('button',{name:criticalFirst?/^Сначала Critical Wounds/:/^Сначала обычные Wounds/});
    await expect(button(b)).toHaveCount(0);
    let rejected=await gameCommand(b,live.current().code,{type:'resolveAttackRoll',choice:criticalFirst?'change':'keep'});
    expect(rejected.type,JSON.stringify(rejected)).toBe('error');
    await button(a).click();
    await finishAuditAttack(b,live,1);
    const result=live.current().snapshot.lastShot!, rolls=result.saveRolls, {ordinary,critical}=window.savePools!;
    // Compare both orders with the same actual stream of rolled saves. The first save
    // is always lost by the Gargoyle; the Prime saves on 5+ or 6+ depending on AP.
    const hp=(critFirst:boolean)=>Math.max(0,6-2*rolls.slice(1).filter((die,index)=>
      die<(critFirst===(index+1<(critFirst?critical:ordinary))?6:5)).length);
    const end=live.current().snapshot;
    const details=result.dicePools![0].saves;
    const expectedAp=[...Array(criticalFirst?critical:ordinary).fill(criticalFirst?-2:-1),
      ...Array(criticalFirst?ordinary:critical).fill(criticalFirst?-1:-2)];
    expect(details.map(d=>d.ap)).toEqual(expectedAp.slice(0,details.length));
    expect(details[0]).toMatchObject({id:guard.id,saved:false});
    expect(details.slice(1).every(d=>d.id===hero.id&&d.threshold===4-d.ap&&d.saved===(d.final>=d.threshold))).toBe(true);
    expect(end.models!.find(m=>m.id===guard.id)?.wounds).toBe(0);
    expect(end.models!.find(m=>m.id===hero.id)?.wounds).toBe(Math.max(0,6-2*details.slice(1).filter(d=>!d.saved).length));
    await expect(b.locator('[data-board-model="'+guard.id+'"]')).toHaveCount(0);
    console.log('PIERCING-POOL',JSON.stringify({criticalFirst,ordinary,critical,rolls,chosen:hp(criticalFirst),otherOrder:rolls.length===ordinary+critical?hp(!criticalFirst):undefined}));
    observed=true;
  });
  expect(observed,'a live resolution with both pools offered and verified').toBe(true);
});

for (const reverse of [false,true]) test('ГРУППА-H [05.03,05.04.01] текущая группа не меняется, '+(reverse?'порядок Б→А':'порядок А→Б'),async({browser,baseURL})=>{
  const gun={...auditPrecisionGun,name:'Обычные одиночные атаки',hit:null,strength:30,ap:-8,attacks:2,keywords:['Torrent']};
  const target={name:'Смешанный отряд',models:[
    profile('Группа Альфа',['INFANTRY'],{count:2,wounds:2,save:6}).models[0],
    profile('Группа Бета',['INFANTRY'],{count:2,wounds:3,save:5}).models[0],
    profile('Группа Гамма',['INFANTRY'],{wounds:4,save:6}).models[0],
    profile('Командир',['CHARACTER','INFANTRY'],{wounds:4,save:6}).models[0],
    profile('Погибший',['INFANTRY'],{wounds:8,save:4}).models[0],
  ]};
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[gun]})],[target],[14,23,24.2,25.4,26.6,27.8,29,30.2],{phase:2});
  const [source,a1,a2,b1,b2,,hero,dead]=state.models!;
  a1.wounds=1;b1.wounds=1;hero.wounds=1;dead.wounds=0;
  let observed=false;
  for(let attempt=0;attempt<6&&!observed;attempt++)await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:source.id,target:a1.id,weapon:0});
    const pending=live.current().snapshot.pending;
    expect(pending?.type).toBe('shot');
    if(pending?.type!=='shot')throw new Error('No attack');
    const groups=pending.defenceGroups!;
    expect(groups.map(g=>[g.id,g.priority])).toEqual([[a1.id,0],[b1.id,0],['2-0-2-0',1],[hero.id,2]]);
    await liveBlocked(b,live,{type:'approve',allocationOrder:[groups[2].id,a1.id,b1.id,hero.id]},/приоритет распределения/i);
    const groupBox=b.getByRole('group',{name:'Порядок групп защиты'});
    await expect(groupBox.getByRole('listitem')).toHaveCount(4);
    if(reverse)await groupBox.getByRole('button',{name:'Выше',exact:true}).click();
    await confirmAuditShotD(b);
    await finishAuditAttack(b,live,1);
    const result=live.current().snapshot.lastShot!;
    if(result.dicePools![0].wound.rolls.filter(d=>d>=2).length!==2)return;
    const expected=reverse?[b1.id,b2.id]:[a1.id,a2.id];
    console.log('CORE-ALLOC',JSON.stringify({reverse,expected,losses:result.losses}));
    expect(result.losses.map(l=>l.id)).toEqual(expected);
    observed=true;
  });
  expect(observed,'a volley of two wounds').toBe(true);
});

for(const overwatch of [false,true])test('ПОРЯДОК-I [07.02.01] Infernus / Driven from Cover · '+(overwatch?'Fire Overwatch':'своя стрельба'),async({browser,baseURL})=>{
  const infernus=profile('Infernus Squad',['ADEPTUS ASTARTES','INFANTRY'],{rules:['Driven from Cover'],
    weapons:[{name:'Pyreblaster',count:1,range:12,attacks:24,hit:null,strength:5,ap:0,damage:1,keywords:['Torrent','Ignores Cover']}]});
  const target=profile('Цель огнемёта',['INFANTRY'],{wounds:60,save:4});
  const state=seed([infernus],[target],[20,29],{active:overwatch?2:1,phase:overwatch?1:2,
    ...(overwatch?{pending:{type:'transition' as const,approvals:[],reaction:1 as const}}:{}),scores:{1:cp(1),2:cp(0)}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    if(overwatch){
      const collapse=a.getByRole('dialog').getByRole('button',{name:'Свернуть',exact:true});
      if(await collapse.isVisible())await collapse.click();
      await a.locator('[data-board-model="1-0-0-0"]').click();
      await a.getByRole('button',{name:'Fire Overwatch',exact:true}).click();
      await a.getByLabel('Целевой отряд').selectOption('2-0-0-0');
      await a.getByRole('button',{name:/^Предложить Fire Overwatch/}).click();
    } else {
      await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    }
    await confirmAuditShotD(b);
    await finishAuditAttack(b,live,1);
    const s=live.current().snapshot;
    const shot=s.lastShot!.dicePools![0];
    const hits=shot.resolvedHits.length+shot.automaticHits;
    expect(hits).toBeGreaterThan(0);
    if(overwatch){
      expect(s.pending).toMatchObject({type:'transition',reaction:1});
      expect(s.scores?.[1]?.cp).toBe(0);
      expect(s.postShotChoice?.map(c=>c.rule)??[]).not.toContain('Driven from Cover');
      expect(s.postShotEffects?.['2-0']?.some(e=>e.rule==='Driven from Cover')??false).toBe(false);
    }else{
      expect(s.postShotChoice).toContainEqual(expect.objectContaining({rule:'Driven from Cover',targets:['2-0']}));
      await liveOK(a,live,{type:'resolvePostShotImpact',id:'1-0-0-0',target:'2-0'});
      expect(live.current().snapshot.postShotEffects?.['2-0']).toContainEqual(expect.objectContaining({rule:'Driven from Cover'}));
    }
    console.log('PHASELOCK',JSON.stringify({overwatch,hits,effects:live.current().snapshot.postShotEffects?.['2-0']?.map(e=>e.rule)??[]}));
  });
});

for(const leave of [true,false])test('ПОРЯДОК-I [07.02] Invisible Hunter до Vital Link · '+(leave?'уйти с точки':'остаться на точке'),async({browser,baseURL})=>{
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
  const scoring=profile('Удерживающий точку',['INFANTRY'],{oc:2});
  const challenger=profile('Tyranid Lictor',['INFANTRY','TYRANIDS','VANGUARD INVADER'],{oc:2});
  const state=seed([scoring],[challenger],[25,30],{phase:2,round:2,
    layout:{...plain,objectives:[{name:'Центральная цель 1',marker:{x:27.5,y:19}}]},
    setup:{sideWinner:1,defender:1,ready:[1,2]},scores:{1:cp(0),2:cp(1)},rosterDetachments:{2:['Vanguard Onslaught']},
    missions:{pack:vitalPack,queued:[],players:{1:{...common,primary:'Vital Link'},2:{...common,primary:'Destroyer’s Wrath'}}}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'beginObjectiveMissionAction',unit:'1-0',objective:0});
    for(const phase of [2,3,4]){
      await a.getByRole('button',{name:'Завершить фазу',exact:true}).click();
      await a.getByRole('button',{name:'Подтвердить',exact:true}).click();
      await b.getByRole('button',{name:'Подтвердить',exact:true}).click();
      if(phase<4)await expect.poll(()=>live.current().snapshot.phase).toBe(phase+1);
    }
    await expect.poll(()=>{const pending=live.current().snapshot.pending;return pending?.type==='transition'&&pending.endTurn===true;}).toBe(true);
    const ready=live.current().snapshot;
    await liveBlocked(a,live,{type:'settleTurnMissions'},/эффектов конца хода/);
    if(leave)await liveOK(b,live,{type:'useInvisibleHunter',units:['2-0']});
    // Close the effects on both sides before either sees the scoring review.
    const effects=(p:Page)=>p.getByRole('dialog',{name:'Эффекты конца хода',exact:true});
    for(const p of [a,b])await effects(p).getByRole('button',{name:'Завершить эффекты',exact:true}).click();
    await expect.poll(()=>{const pending=live.current().snapshot.pending;return pending?.type==='transition'&&pending.missionsSettled===true;}).toBe(true);
    await liveBlocked(b,live,{type:'useInvisibleHunter',units:['2-0']},/недопустим|выберите допустимые/i);
    const award=(p:Page)=>p.getByRole('dialog',{name:'Подсчёт миссий',exact:true});
    await award(a).getByRole('button',{name:'Завершить ход',exact:true}).click();
    await award(b).getByRole('button',{name:'Завершить ход',exact:true}).click();
    await expect.poll(()=>[live.current().snapshot.round,live.current().snapshot.phase,live.current().snapshot.active]).toEqual([2,0,2]);
    const end=live.current().snapshot;
    const links=end.missionObjectiveTokens?.filter(t=>t.kind==='link')??[];
    console.log('END-TURN',JSON.stringify({leave,early:ready.primaryObjectiveActions?.[0]?.completed??null,
      final:end.primaryObjectiveActions?.[0]?.completed,links:links.length,reserved:!end.models?.[1].position,
      cp:end.scores?.[2]?.cp}));
    expect(links).toHaveLength(Number(leave));
    expect(end.primaryObjectiveActions?.[0]?.completed).toBe(leave);
    expect(!end.models?.[1].position).toBe(leave);
    expect(ready.primaryObjectiveActions?.[0]?.completed).toBeUndefined();
  });
});

for(const variant of ['identical','different-W','different-InSv'] as const)test('ГРУППЫ-I [05.03] '+variant,async({browser,baseURL})=>{
  const gun={...auditPrecisionGun,name:'Обычная атака',strength:30,attacks:2,damage:4,hit:null,ap:-6,keywords:['Torrent']};
  const target={name:'Две модели',models:[
    profile('Первая модель',['INFANTRY'],{wounds:6,save:4,invulnerable:5}).models[0],
    profile('Вторая модель',['INFANTRY'],{wounds:variant==='different-W'?5:6,save:4,invulnerable:variant==='different-InSv'?4:5,
      rules:['Formidably Resilient']}).models[0],
  ]};
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[gun]})],[target],[14,23,24.2],{phase:2});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    const pending=live.current().snapshot.pending;
    expect(pending?.type).toBe('shot'); if(pending?.type!=='shot')throw new Error('No attack');
    const labels=pending.defenceGroups?.map(x=>x.label)??[];
    console.log('DEF-GROUPS',JSON.stringify({variant,labels}));
    expect(labels).toHaveLength(variant==='identical'?1:2);
    const groupBox=b.getByRole('group',{name:'Порядок групп защиты'});
    if(variant==='identical')await expect(groupBox).toHaveCount(0); else await expect(groupBox.getByRole('listitem')).toHaveCount(2);
  });
});

for(const pledgeMet of [false,true])test('ПОРЯДОК-I [07.02–07.03] Vital Link перед концом раунда · клятва '+(pledgeMet?'выполнена':'сорвана'),async({browser,baseURL})=>{
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
  const state=seed([profile('Держащий контест',['INFANTRY'],{oc:2}),profile('Вторая цель',['INFANTRY'])],[profile('Эксальтед WARLORD',['EMPEROR’S CHILDREN','CHARACTER','WARLORD'],{oc:3})],
    [25,44,30],{phase:2,round:2,active:2,
      layout:{...plain,objectives:[{name:'Центральная цель 1',marker:{x:27.5,y:19}}]},
      setup:{sideWinner:1,defender:1,ready:[1,2]},scores:{1:cp(0),2:cp(0)},rosterDetachments:{2:['Coterie of the Conceited']},
      coterie:{2:{round:2,pledge:1,points:0,declared:true,warlord:'2-0-0-0',livingEnemies:['1-0','1-1'],...(pledgeMet?{destroyedEnemies:['1-1']}: {})}},
      missions:{pack:vitalPack,queued:[],players:{1:{...common,primary:'Destroyer’s Wrath'},2:{...common,primary:'Vital Link'}}}});
  state.models![2].wounds=1;
  if(pledgeMet)state.models![1].wounds=0;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(b,live,{type:'beginObjectiveMissionAction',unit:'2-0',objective:0});
    for(const phase of [2,3,4]){
      await b.getByRole('button',{name:'Завершить фазу',exact:true}).click();
      await b.getByRole('button',{name:'Подтвердить',exact:true}).click();
      await a.getByRole('button',{name:'Подтвердить',exact:true}).click();
      if(phase<4)await expect.poll(()=>live.current().snapshot.phase).toBe(phase+1);
    }
    await expect(a.getByRole('dialog',{name:'Подсчёт миссий',exact:true})).toBeVisible();
    const ready=live.current().snapshot, roundCloseLabels=live.current().events.map(e=>e.label);
    console.log('ROUND-ORDER',JSON.stringify({pledgeMet,window:'turn-scoring',warlord:ready.models?.[2].wounds,
      turnSettled:ready.primaryObjectiveActions?.[0]?.completed,pactResolved:roundCloseLabels.some(x=>x.includes('обещание сорвано'))}));
    expect(ready.round).toBe(2);
    expect(ready.models?.[2].wounds).toBe(1);
    expect(ready.missionObjectiveTokens?.filter(t=>t.kind==='link')).toHaveLength(1);
    expect(roundCloseLabels.some(x=>x.includes('обещание сорвано'))).toBe(false);
    for(const p of [b,a])await p.getByRole('dialog',{name:'Подсчёт миссий',exact:true}).getByRole('button',{name:'Завершить ход',exact:true}).click();
    await expect.poll(()=>[live.current().snapshot.round,live.current().snapshot.active]).toEqual([3,1]);
    expect(live.current().snapshot.models?.[2].wounds).toBe(pledgeMet?1:0);
    expect(live.current().snapshot.coterie?.[2]?.points??0).toBe(Number(pledgeMet));
    expect(live.current().events.at(-1)?.label).toContain(pledgeMet?'+1 Pact Points':'обещание сорвано');
  });
});

for(const protectedModel of [false,true])test('ГРУППЫ-I [05.03,05.04.02] защита сохраняется внутри одной группы · '+(protectedModel?'деление':'обычный урон'),async({browser,baseURL})=>{
  const gun={...auditPrecisionGun,name:'Один обычный выстрел',attacks:1,strength:30,damage:4,hit:null,keywords:['Torrent']};
  const target={name:'Две модели',models:[
    profile('Без деления',['INFANTRY'],{wounds:6,save:4}).models[0],
    profile('С делением',['INFANTRY'],{wounds:6,save:4,rules:['Formidably Resilient']}).models[0],
  ]};
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[gun]})],[target],[14,23,24.2],{phase:2});
  let observed=false;
  for(let i=0;i<8&&!observed;i++)await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    await confirmAuditShotD(b);
    await expect.poll(()=>!!(live.current().snapshot.attackRollWindow||live.current().snapshot.lastShot)).toBe(true);
    const choice=live.current().snapshot.attackRollWindow;
    if(!choice)return; // A natural 1 failed to wound.
    expect(choice).toMatchObject({stage:'casualty',owner:2,casualtyTargets:['2-0-0-0','2-0-1-0']});
    const casualtyTarget=protectedModel?'2-0-1-0':'2-0-0-0';
    await liveOK(b,live,{type:'resolveAttackRoll',choice:{casualtyTarget}});
    await finishAuditAttack(b,live,1);
    const after=live.current().snapshot;
    expect(after.lastShot?.losses).toEqual([{id:casualtyTarget,wounds:protectedModel?2:4}]);
    expect(after.models?.filter(m=>m.owner===2).map(m=>m.wounds)).toEqual(protectedModel?[6,4]:[2,6]);
    console.log('GROUP-DAMAGE',JSON.stringify({protectedModel,losses:after.lastShot?.losses}));
    observed=true;
  });
  expect(observed,'a real wound with both models offered for allocation').toBe(true);
});

async function closeRulePhase(player:Page,otherPlayer:Page) {
  await player.getByRole('button',{name:'Завершить фазу',exact:true}).click();
  await player.getByRole('button',{name:'Подтвердить',exact:true}).click();
  await otherPlayer.getByRole('button',{name:'Подтвердить',exact:true}).click();
}
const knightAudit=(name:string,rules:string[]=['Code Chivalric'])=>
  profile(name,['IMPERIAL KNIGHTS','VEHICLE','CHARACTER'],{wounds:26,oc:4,rules});
const victoryPlayers = () => {
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
  return {1:{...common,primary:'Destroyer’s Wrath'},2:{...common,primary:'Vital Link'}};
};
for (const [title, owner, remaining, expectedShock] of [
  ['Old One Eye · своя фаза',1,4,false],
  ['Old One Eye · чужая фаза и предел W',2,8,false],
  ['Rhino · своя фаза',1,5,false],
  ['Rhino · ровно половина после лечения',1,4,true],
  ['Rhino · чужая фаза',2,5,false],
  ['Magaera · своя фаза',1,13,true],
  ['Magaera · чужая фаза',2,13,false],
] as const) test('КОМАНДА-J [07.02.02,08.01–08.05] '+title,async({browser,baseURL})=>{
  const old=title.startsWith('Old One Eye'), rhino=title.startsWith('Rhino'), magaera=!old&&!rhino;
  const healed=old?profile('Old One Eye',['TYRANIDS','MONSTER','CHARACTER'],{wounds:9,rules:['Unstoppable Monster']})
    :rhino?profile('Sororitas Rhino',['ADEPTA SORORITAS','VEHICLE'],{wounds:10,rules:['Self Repair']})
    :knightAudit('Questoris Knight Magaera',['Repair Auto-simulacra']);
  const name=healed.name, rule=healed.models[0].rules![0];
  const state=seed([owner===1?healed:foe],[owner===2?healed:foe],[12,44],
    {round:1,phase:4,active:2,fightMovement:{...fightSteps,phase:'1:2:4'},scores:{1:cp(0),2:cp(0)}});
  state.models!.find(m=>m.owner===owner)!.wounds=remaining;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await closeRulePhase(b,a);
    await expect.poll(()=>[live.current().snapshot.round,live.current().snapshot.phase,live.current().snapshot.active]).toEqual([2,0,1]);
    const hp=()=>live.current().snapshot.models!.find(m=>m.owner===owner)!.wounds;
    const entry=live.current().events.at(-1)?.label??'', roll=Number(entry.match(/D3: (\d)/)?.[1]);
    const openingHP=hp();
    const startEffect=old||(rhino&&owner===1);
    expect(openingHP).toBe(old?Math.min(9,remaining+roll):remaining+Number(rhino&&owner===1));
    expect(entry.includes(rule)).toBe(startEffect);
    await a.getByRole('button',{name:'Завершить фазу',exact:true}).click();
    const shock=a.getByRole('dialog',{name:'Проверка Battle-shock',exact:true});
    if(expectedShock){
      await expect(shock).toContainText(name);
      expect(hp()).toBe(openingHP);
      await shock.getByRole('button',{name:'Бросить 2D6',exact:true}).click();
      await expect.poll(()=>live.current().snapshot.battleShockResults?.length).toBe(1);
      for(const p of [a,b])await p.getByRole('dialog',{name:'Результат Battle-shock',exact:true})
        .getByRole('button',{name:'Продолжить',exact:true}).click();
      await a.getByRole('button',{name:'Завершить фазу',exact:true}).click();
    }else{
      await expect(a.getByRole('button',{name:'Подтвердить',exact:true})).toBeVisible();
      await expect(shock).toHaveCount(0);
    }
    await a.getByRole('button',{name:'Подтвердить',exact:true}).click();
    await b.getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.phase).toBe(1);
    const exit=live.current().events.at(-1)?.label??'';
    const endEffect=magaera&&owner===1;
    expect(hp()).toBe(openingHP+(endEffect?Number(exit.match(/D3: (\d)/)?.[1]):0));
    expect(exit.includes(rule)).toBe(endEffect);
    console.log('COMMAND-J',JSON.stringify({title,owner,remaining,openingHP,finalHP:hp(),expectedShock,entry,exit}));
    if(startEffect)expect(entry.indexOf(rule)).toBeLessThan(entry.indexOf('обоим +1 CP'));
  });
});
for (const variant of ['leave','stay-random','tie'] as const) test('РЫЦАРИ-J [07.02,14.02.01] Realm · '+variant,async({browser,baseURL})=>{
  const guard={...knightAudit('Носитель Mysterious Guardian'),enhancements:['Mysterious Guardian']};
  const state=seed([guard,knightAudit('Рыцарь держит вторую точку')],[foe],[12,27,44],{round:2,phase:4,active:2,
    fightMovement:{...fightSteps,phase:'2:2:4'},armyFactions:{1:'Imperial Knights'},rosterDetachments:{1:['Freeblade Company']},
    setup:{sideWinner:1,defender:1,ready:[1,2]},chivalricOaths:{1:{deed:'realm',quality:'valour',...(variant==='stay-random'?{random:true as const}:{})}},scores:{1:cp(0),2:cp(0)},
    layout:{...plain,objectives:[12,27,44].map(x=>({name:'Цель '+x,marker:{x,y:19}}))},
    missions:{pack:vitalPack,queued:[],players:victoryPlayers()}});
  if(variant==='tie')state.models![1].position={x:32,y:26};
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await closeRulePhase(b,a);
    const effects=(p:Page)=>p.getByRole('dialog',{name:'Эффекты конца хода',exact:true});
    await expect(effects(a)).toBeVisible();
    const before=live.current().snapshot;
    console.log('REALM-J',JSON.stringify({variant,cp:before.scores?.[1]?.cp,oath:before.chivalricOaths?.[1]?.honoured}));
    expect(before.chivalricOaths?.[1]?.honoured).toBe(variant==='tie'?undefined:true);
    expect(before.scores?.[1]?.cp).toBe(variant==='tie'?0:variant==='leave'?1:2);
    if(variant==='leave'){
      await liveOK(a,live,{type:'returnToReserves',id:'1-0-0-0',mode:'reserve',source:{kind:'datasheet',rule:'Mysterious Guardian'}});
      expect(live.current().snapshot.models?.[0].position).toBeNull();
    }
    for(const p of [a,b])await effects(p).getByRole('button',{name:'Завершить эффекты',exact:true}).click();
    for(const p of [a,b])await p.getByRole('dialog',{name:'Подсчёт миссий',exact:true}).getByRole('button',{name:'Завершить ход',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.round).toBe(3);
    const end=live.current().snapshot;
    expect(Boolean(end.models?.[0].position)).toBe(variant!=='leave');
    expect(end.chivalricOaths?.[1]?.honoured).toBe(variant==='tie'?undefined:true);
    expect(end.scores?.[1]?.cp).toBe(variant==='tie'?1:variant==='leave'?2:3);
  });
});
for(const kills of [2,3])test('РЫЦАРИ-J [07.03] Tally после подсчёта хода · '+kills+' уничтоженных в R2',async({browser,baseURL})=>{
  const state=seed([knightAudit('Рыцарь')],[profile('Последний держатель',['INFANTRY'],{oc:2}),foe,foe],[12,27,44,51],{round:2,phase:4,active:2,
    fightMovement:{...fightSteps,phase:'2:2:4'},armyFactions:{1:'Imperial Knights'},
    layout:{...plain,objectives:[{name:'Цель',marker:{x:27,y:19}}]},
    chivalricOaths:{1:{deed:'tally',quality:'valour',destroyed:{'2-1':2,'2-2':2,'2-3':kills===3?2:1}}},
    scores:{1:cp(0),2:cp(0)},missions:{pack:vitalPack,queued:[],players:victoryPlayers()},
    setup:{sideWinner:1,defender:1,ready:[1,2]}});
  state.models![2].wounds=0; state.models![3].wounds=0;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await closeRulePhase(b,a);
    const review=(p:Page)=>p.getByRole('dialog',{name:'Подсчёт миссий',exact:true});
    await expect(review(a)).toBeVisible();
    const during=live.current().snapshot;
    console.log('TALLY-J',JSON.stringify({kills,stage:'turn-review',cp:during.scores?.[1]?.cp,honoured:during.chivalricOaths?.[1]?.honoured}));
    expect(during.chivalricOaths?.[1]?.honoured).toBeUndefined();
    expect(during.scores?.[1]?.cp).toBe(0);
    for(const p of [a,b])await review(p).getByRole('button',{name:'Завершить ход',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.round).toBe(3);
    const end=live.current().snapshot, log=live.current().events.at(-1)?.label??'';
    console.log('TALLY-J',JSON.stringify({kills,stage:'next-round',cp:end.scores?.[1]?.cp,log}));
    expect(end.chivalricOaths?.[1]?.honoured).toBe(kills===3?true:undefined);
    expect(end.scores?.[1]?.cp).toBe(kills===3?2:1);
    if(kills===3)expect(log.indexOf('Honoured')).toBeLessThan(log.indexOf('обоим +1 CP'));
  });
});

for(const [variant,holding,points,turnPoints,finalPoints] of [
  ['чужой дом удержан, есть лимит',true,38,42,45],
  ['чужой дом удержан, все 10 VP',true,22,26,36],
  ['чужой дом не удержан',false,38,38,38],
] as const)test('ФИНАЛ-J [07.03] Vital Link в конце R5 · '+variant,async({browser,baseURL})=>{
  const pack=missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
  const layout={...plain,objectives:[
    {name:'Домашняя цель защитника 1',marker:{x:12,y:19}},
    {name:'Центральная цель 2',marker:{x:30,y:19}},
    {name:'Домашняя цель атакующего 3',marker:{x:48,y:19}}]};
  const state=seed([foe],[profile('Захватчик',['INFANTRY'],{oc:4})],[35,holding?12:18],{round:5,phase:4,active:2,
    fightMovement:{...fightSteps,phase:'5:2:4'},setup:{sideWinner:1,defender:1,ready:[1,2]},layout,
    scores:{1:cp(0),2:{...cp(0),primary:points}}, missions:{pack,queued:[1,2],dispositionQueued:[1,2],
      dispositions:{1:'Purge the Foe',2:'Priority Assets'},players:victoryPlayers()}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await closeRulePhase(b,a);
    const review=(p:Page)=>p.getByRole('dialog',{name:'Подсчёт миссий',exact:true});
    await expect(review(a)).toBeVisible();
    expect(live.current().snapshot.finalScoring).toBeFalsy();
    expect(live.current().snapshot.scores?.[2]?.primary).toBe(turnPoints);
    for(const p of [b,a]){
      // The previous click can leave the pointer over the secondary mission list.
      await review(p).getByRole('heading',{name:'Подсчёт миссий'}).hover();
      await review(p).getByRole('button',{name:'Завершить ход',exact:true}).click();
    }
    await expect.poll(()=>live.current().snapshot.finalScoring).toBe(true);
    const after=live.current().snapshot;
    expect([after.round,after.active,after.scores?.[1]?.cp,after.scores?.[2]?.cp]).toEqual([5,2,0,0]);
    expect(after.scores?.[2]?.primary).toBe(finalPoints);
    await b.getByText('Прочие настройки',{exact:true}).click();
    await expect(b.getByText('Итоговый счёт',{exact:true})).toBeVisible();
    await b.getByRole('button',{name:'Предложить итоговый счёт',exact:true}).click();
    await a.getByRole('button',{name:'Подтвердить',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.finished).toBeTruthy();
    expect(live.current().snapshot.scores?.[2]?.primary).toBe(finalPoints);
    console.log('FINAL-J',JSON.stringify({holding,before:points,turnPoints,after:after.scores?.[2]?.primary,round:after.round,finalScoring:after.finalScoring}));
  });
});

for(const own of [true,false])test('САМО-J [08.03–08.04] Rhino Primaris · '+(own?'фаза владельца':'чужая фаза'),async({browser,baseURL})=>{
  const primaris=profile('Rhino Primaris',['ADEPTUS ASTARTES','VEHICLE'],{wounds:10,rules:['Self-repair']});
  const state=seed([own?primaris:foe],[own?foe:primaris],[12,44],
    {round:1,phase:4,active:2,fightMovement:{...fightSteps,phase:'1:2:4'},scores:{1:cp(0),2:cp(0)}});
  const target=state.models!.find(m=>m.unit==='Rhino Primaris')!;
  target.wounds=5;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await closeRulePhase(b,a);
    await expect.poll(()=>[live.current().snapshot.round,live.current().snapshot.phase]).toEqual([2,0]);
    const hp=()=>live.current().snapshot.models!.find(m=>m.id===target.id)!.wounds;
    const enter=live.current().events.at(-1)?.label??'';
    console.log('SELF-J',JSON.stringify({own,stage:'start',wounds:hp(),enter}));
    expect(hp()).toBe(5);
    if(own){
      await a.getByRole('dialog',{name:'Combat Doctrines',exact:true})
        .getByRole('button',{name:'Пропустить',exact:true}).click();
      await expect.poll(()=>live.current().snapshot.combatDoctrines?.[1]?.turn).toBe(5);
      await liveBlocked(a,live,{type:'useCommandHealing',id:target.id,rule:'Self-repair'},/лечени/i);
      await a.getByRole('button',{name:'Завершить фазу',exact:true}).click();
      const roll=a.getByRole('dialog',{name:'Проверка Battle-shock',exact:true}).getByRole('button',{name:'Бросить 2D6',exact:true});
      await expect.poll(async()=>Boolean(live.current().snapshot.battleShockResults?.length)||await roll.isVisible()).toBe(true);
      if(!live.current().snapshot.battleShockResults?.length)await roll.click();
      await expect.poll(()=>live.current().snapshot.battleShockResults?.length).toBe(1);
      expect(hp()).toBe(5);
      for(const p of [a,b])await p.getByRole('dialog',{name:'Результат Battle-shock',exact:true})
        .getByRole('button',{name:'Продолжить',exact:true}).click();
      await a.getByRole('button',{name:'Завершить фазу',exact:true}).click();
      await expect.poll(hp).toBe(6);
      expect(live.current().snapshot.phase).toBe(0);
      expect(live.current().events.at(-1)?.label).toContain('Self-repair');
      await a.getByRole('button',{name:'Подтвердить',exact:true}).click();
      await b.getByRole('button',{name:'Подтвердить',exact:true}).click();
    }else{
      await liveBlocked(b,live,{type:'useCommandHealing',id:target.id,rule:'Self-repair'},/лечени/i);
      await closeRulePhase(a,b);
    }
    await expect.poll(()=>live.current().snapshot.phase).toBe(1);
    expect(hp()).toBe(own?6:5);
    console.log('SELF-J',JSON.stringify({own,stage:'movement',wounds:hp()}));
  });
});

const statusK={1:cp(0),2:cp(0)};
const beamK={name:'Conversion beam cannon',count:1,range:24,attacks:48,hit:3,strength:10,ap:-2,damage:3,
  keywords:['Conversion','Sustained Hits D3']};
for(const [variant,gap,damaged,stealth,overwatch,chaos] of [
  ['Armiger: ровно 12″',12,true,false,false,false],
  ['Armiger: за 12″, попадание на 4+',12.05,true,false,false,false],
  ['Armiger: за 12″, 4 не проходит обычный порог 5+',12.05,true,true,false,false],
  ['War Dog: за 12″, 4 не проходит обычный порог 5+',12.05,true,true,false,true],
  ['Armiger: Fire Overwatch не даёт крит даже на 6',12.05,true,true,true,false],
] as const) test('КРИТ-K [05.01.01,15.09] '+variant,async({browser,baseURL})=>{
  const source=profile(chaos?'War Dog Moirax':'Armiger Moirax',[chaos?'CHAOS KNIGHTS':'IMPERIAL KNIGHTS','VEHICLE','WALKER'],{
    wounds:14,toughness:9,save:3,rules:['Damaged 5'],weapons:[beamK]});
  // The boosted dice volume samples each natural face in one live volley.
  // Card mechanics and range are unchanged; this is a controlled audit profile.
  const target=profile('Контрольная мишень',['INFANTRY'],{wounds:140,toughness:7,save:4,rules:stealth?['Stealth']:[]});
  const state=seed([source],[target],[12,13+gap],{phase:overwatch?1:2,active:overwatch?2:1,
    ...(overwatch?{pending:{type:'transition' as const,approvals:[],reaction:1 as const}}:{}),
    scores:{...statusK,1:cp(overwatch?1:0)}});
  if(damaged)state.models![0].wounds=5;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    if(overwatch){
      const collapse=a.getByRole('dialog').getByRole('button',{name:'Свернуть',exact:true});
      if(await collapse.isVisible())await collapse.click();
      await a.locator('[data-board-model="1-0-0-0"]').click();
      await a.getByRole('button',{name:'Fire Overwatch',exact:true}).click();
      await a.getByLabel('Целевой отряд').selectOption('2-0-0-0');
      await a.getByRole('button',{name:/^Предложить Fire Overwatch/}).click();
    }else{
      await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    }
    await liveOK(b,live,{type:'approve'});
    await finishAuditAttack(b,live,1);
    const end=live.current().snapshot;
    const pool=end.lastShot!.dicePools![0];
    const hits=pool.hit.rolls;
    expect(hits).toContain(4);
    expect(hits).toContain(5);
    expect(hits).toContain(6);
    const threshold=overwatch?6:stealth?5:4;
    const count=hits.filter(n=>n>=threshold).length;
    const expectedCrits=overwatch?0:hits.filter(n=>n>=(gap>12?threshold:6)).length;
    console.log('CRIT-K',JSON.stringify({variant,gap,threshold,hitThreshold:pool.hit.threshold,expectedCrits,
      raw4:hits.filter(n=>n===4).length,hits:pool.hit.successes?.filter(Boolean).length,expectedHits:count,extraHits:pool.extraHits,
      woundRolls:pool.wound.rolls.length,cp:end.scores?.[1]?.cp}));
    expect(pool.hit.threshold).toBe(threshold);
    expect(pool.hit.successes).toEqual(hits.map(n=>n>=threshold));
    expect(pool.extraHits).toBeGreaterThanOrEqual(expectedCrits);
    expect(pool.extraHits).toBeLessThanOrEqual(3*expectedCrits);
    // Sum per-crit D3 entries when present; do not count the extra hits as criticals.
    const extras=pool.sustainedRolls??[];
    expect(extras).toHaveLength(expectedCrits);
    expect(pool.extraHits).toBe(extras.reduce((s,n)=>s+n,0));
    expect(pool.wound.rolls).toHaveLength(count+(pool.extraHits??0));
    if(overwatch){
      expect(end.scores?.[1]?.cp).toBe(0);
      expect(end.pending).toMatchObject({type:'transition',reaction:1});
    }
    await expect(a.getByRole('dialog',{name:'Результат атаки'})).toBeVisible();
  });
});

for(const belowHalf of [true,false])test('КРИТ-K [05.01.01] Inflamed Infections · '+(belowHalf?'4 становится попаданием при WS 5+':'при половине W сырой 4 мимо'),async({browser,baseURL})=>{
  const weapon={name:'Контрольный клинок',count:1,range:null,attacks:60,hit:5,strength:4,ap:0,damage:1,keywords:['Lethal Hits']};
  const source=profile('Plague Surgeon',['DEATH GUARD','INFANTRY','CHARACTER'],{rules:['Inflamed Infections'],weapons:[weapon]});
  const target=profile('Отряд для проверки порога',['INFANTRY'],{wounds:140,toughness:4,save:4});
  const state=seed([source],[target],[20,21.7],{phase:4,phaseOpening:'1:1:4',fightMovement:fightSteps,scores:statusK});
  state.models![1].wounds=belowHalf?69:70;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'markForTimedEffect',id:'1-0-0-0',rule:'Inflamed Infections',target:'2-0'});
    await liveOK(a,live,{type:'proposeShot',mode:'melee',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    await liveOK(b,live,{type:'approve'});
    await a.getByRole('dialog',{name:'Lethal Hits'}).getByRole('button',{name:'Применить ко всем',exact:true}).click();
    await finishAuditAttack(b,live,1);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    const expectCrits=pool.hit.rolls.filter(n=>n>=(belowHalf?4:5)).length;
    expect(pool.hit.rolls).toContain(4);
    expect(pool.hit.threshold).toBe(5);
    expect(pool.automaticWounds).toBe(expectCrits);
    expect(pool.hit.successes?.filter(Boolean)).toHaveLength(expectCrits);
    console.log('INFECTION-K',JSON.stringify({belowHalf,batchedAttacks:pool.hit.rolls.length,raw4:pool.hit.rolls.filter(n=>n===4).length,
      expectCrits,actual:pool.automaticWounds,after:live.current().snapshot.models?.[1]?.wounds}));
  });
});

const hotK={name:'Plasma pistol – Supercharge',count:1,range:12,attacks:1,hit:3,strength:8,ap:-3,damage:2,keywords:['Pistol','Hazardous']};
const coldK={...hotK,name:'Plasma pistol – Standard',strength:7,ap:-2,damage:1,keywords:['Pistol']};
for(const variant of ['deck-fail-2','deck-pass-3','deck-standard','deck-missed-still-hazard','infantry-non-bearer','vehicle-multi-weapon'] as const)
test('РИСК-K [06.02,06.03,06.03.01,24.14,24.15] '+variant,async({browser,baseURL})=>{
  test.setTimeout(85000);
  const deck=variant.startsWith('deck'), infantry=variant==='infantry-non-bearer', multi=variant==='vehicle-multi-weapon';
  const crew=profile('Sister Superior',['ADEPTA SORORITAS','INFANTRY'],{wounds:1,weapons:[hotK,coldK]});
  const rhino=profile('Sororitas Rhino',['ADEPTA SORORITAS','VEHICLE','TRANSPORT'],{wounds:10,rules:['Firing Deck 2'],
    transport:{capacity:12,accepts:['INFANTRY']},weapons:[{...shooter,name:'Storm bolter'}]});
  const unit={name:'Отряд плазмы',models:[
    profile('Стрелок с плазмой',['INFANTRY'],{wounds:2,weapons:[{...hotK,attacks:7}]}).models[0],
    profile('Раненый без плазмы',['INFANTRY'],{wounds:2}).models[0],
  ]};
  const mech=profile('Техника с двумя опасными орудиями',['VEHICLE'],{wounds:10,weapons:[
    {...shooter,name:'Первое опасное орудие',attacks:9,keywords:['Hazardous']},
    {...shooter,name:'Второе опасное орудие',attacks:4,keywords:['Hazardous']},
    {...shooter,name:'Не выбрано опасное орудие',attacks:10,keywords:['Hazardous']}]});
  const foeK=profile('Видимая цель',['VEHICLE'],{wounds:60,toughness:6,save:3});
  const state=seed(deck?[rhino,crew]:infantry?[unit]:[mech],[foeK],deck||infantry?[20,21.2,28]:[20,28],{
    phase:2,scores:statusK,...(deck?{setup:{sideWinner:1,defender:1,ready:[1,2],formations:{
      1:{reserves:[],passengers:[{unit:1,transport:'1-0-0-0'}]},2:{reserves:[],passengers:[]}}}}:{})});
  if(deck)state.models![1].position=null;
  if(infantry)state.models![1].wounds=1;
  const desired=variant==='deck-fail-2'?2:variant==='deck-pass-3'?3:undefined;
  let observed=false;
  for(let attempt=0;attempt<28&&!observed;attempt++) await room(browser,baseURL!,state,async(a,b,live)=>{
    const attacker='1-0-0-0',target='2-0-0-0';
    await liveOK(a,live,{type:'proposeShot',attacker,target,weapon:variant==='deck-standard'?1:0,
      ...(deck?{passenger:'1-1-0-0'}:{}),...(multi?{additionalWeapons:[{attacker,target,weapon:1}]}:{})});
    await liveOK(b,live,{type:'approve'});
    await finishAuditAttack(b,live,1);
    const end=live.current().snapshot, attack=end.lastShot!, hazards=attack.hazardRolls??[];
    expect(hazards).toHaveLength(multi?2:variant==='deck-standard'?0:1);
    const failed=hazards.filter(x=>x.roll<=2).length;
    const hp=end.models!.filter(m=>m.owner===1).map(m=>m.wounds);
    if(deck){
      expect(attack.declarations?.[0]?.passenger).toBe('1-1-0-0');
      expect(hp).toEqual([10-3*failed,1]);
      expect(end.models?.[1]?.position).toBeNull();
    }else if(infantry){
      expect(hp).toEqual([2,1-failed]);
    }else{
      expect(hp).toEqual([10-3*failed]);
    }
    observed=desired!==undefined?hazards[0]?.roll===desired:multi?failed===1:infantry?failed===1:
      variant==='deck-missed-still-hazard'?attack.dicePools?.[0]?.hits===0:true;
    if(observed) console.log('HAZARD-K',JSON.stringify({variant,rolls:hazards.map(x=>x.roll),failed,hp,
      attacks:attack.dicePools?.map(x=>x.attackCounts),missed:attack.dicePools?.[0]?.hits===0}));
  });
  expect(observed,'the requested branch occurred on real dice').toBe(true);
});

for(const snap of [true,false])test('СНЭП-K [15.09] Valour · '+(snap?'запрет переброса попаданий':'обычная стрельба даёт переброс попадания'),async({browser,baseURL})=>{
  const gun={...shooter,name:'Контрольный залп Valour',attacks:20,hit:3,strength:5};
  const source=profile('Armiger Moirax',['IMPERIAL KNIGHTS','VEHICLE'],{wounds:14,rules:['Code Chivalric'],weapons:[gun]});
  const target=profile('Видимая цель',['INFANTRY'],{wounds:50,toughness:4,save:4});
  const state=seed([source],[target],[20,30],{phase:snap?1:2,active:snap?2:1,chivalricOaths:{1:{deed:'realm',quality:'valour'}},
    ...(snap?{pending:{type:'transition' as const,approvals:[],reaction:1 as const}}:{}),scores:{...statusK,1:cp(snap?1:0)}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    if(snap){
      const collapse=a.getByRole('dialog').getByRole('button',{name:'Свернуть',exact:true});
      if(await collapse.isVisible())await collapse.click();
      await a.locator('[data-board-model="1-0-0-0"]').click();
      await a.getByRole('button',{name:'Fire Overwatch',exact:true}).click();
      await a.getByLabel('Целевой отряд').selectOption('2-0-0-0');
      await a.getByRole('button',{name:/^Предложить Fire Overwatch/}).click();
    }else{
      await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    }
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>Boolean(live.current().snapshot.lastShot||live.current().snapshot.attackRollWindow)).toBe(true);
    const first=live.current().snapshot.attackRollWindow;
    console.log('VALOUR-K',JSON.stringify({snap,stage:first?.stage??null,rule:first?.rule??null,
      alreadyResolved:!!live.current().snapshot.lastShot}));
    if(!snap)expect(first).toMatchObject({rule:'Valour',stage:'hit',owner:1});
    if(snap)expect(first?.stage).not.toBe('hit');
    for(let i=0;i<4&&!live.current().snapshot.lastShot;i++){
      const window=live.current().snapshot.attackRollWindow!;
      expect(window.rule).toBe('Valour');
      await liveOK(a,live,{type:'resolveAttackRoll',choice:'pass'});
    }
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.hitRerolls).toHaveLength(0);
    if(snap){
      expect(pool.hit.critical).toBeUndefined();
      expect(pool.hit.successes).toEqual(pool.hit.rolls.map(x=>x===6));
    }
  });
});

for(const variant of ['без CHARACTER','живой CHARACTER','уничтоженный CHARACTER'] as const)test('ПУЛ-K [04.03.01 FAQ,05.03] Precision · '+variant,async({browser,baseURL})=>{
  const withCharacter=variant==='живой CHARACTER', hasLeader=variant!=='без CHARACTER';
  const ordinary={name:'Обычная винтовка',count:1,range:24,attacks:8,hit:3,strength:5,ap:0,damage:1,keywords:[]};
  const precision={...ordinary,name:'Точная винтовка',keywords:['Precision']};
  const rifles={name:'Стрелки',models:[
    profile('Обычный стрелок',['INFANTRY'],{weapons:[ordinary]}).models[0],
    profile('Точный стрелок',['INFANTRY'],{weapons:[precision]}).models[0],
  ]};
  const target=profile('Здоровый телохранитель',['INFANTRY'],{wounds:80,toughness:5,save:4});
  const defender=hasLeader?[target,{...profile('Видимый лидер',['INFANTRY','CHARACTER'],{wounds:6,toughness:5,save:3,rules:['Leader']}),attachedTo:0}]:[target];
  const state=seed([rifles],defender,hasLeader?[18,19.2,26,27.3]:[18,19.2,26],{phase:2,scores:statusK});
  if(hasLeader&&!withCharacter) state.models![3].wounds=0;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0,
      additionalWeapons:[{attacker:'1-0-1-0',target:'2-0-0-0',weapon:0}]});
    await liveOK(b,live,{type:'approve'});
    await finishAuditAttack(b,live,1);
    const shot=live.current().snapshot.lastShot!;
    const pools=shot.dicePools!;
    expect(shot.declarations).toHaveLength(2);
    console.log('POOL-K',JSON.stringify({variant,withCharacter,observed:pools.map(p=>({weapon:p.weapon,attackCounts:p.attackCounts}))}));
    expect(pools.map(p=>p.attackCounts)).toEqual(withCharacter?[[8],[8]]:[[8,8]]);
    await expect(a.getByRole('dialog',{name:'Результат атаки'})).toBeVisible();
  });
});

test('СЕЙВ-K [05.03.01,05.04.01] бросок сохраняется для второй группы, даже если первой нужен 7+',async({browser,baseURL})=>{
  const gun={name:'Контроль AP −2',count:1,range:24,attacks:30,hit:null,strength:10,ap:-2,damage:1,keywords:['Torrent']};
  const fragile=profile('Раненый Sv6+',['INFANTRY'],{wounds:2,toughness:5,save:6}).models[0];
  const armoured=profile('Свежий Sv2+',['INFANTRY'],{wounds:50,toughness:5,save:2}).models[0];
  const destroyed=profile('Уничтоженный Sv3+',['INFANTRY'],{wounds:3,toughness:5,save:3}).models[0];
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[gun]})],[{name:'Группы защиты',models:[fragile,armoured,destroyed]}],
    [18,26,27.2,28.4],{phase:2,scores:statusK});
  state.models![1].wounds=1;
  state.models![3].wounds=0;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0});
    const pending=live.current().snapshot.pending;
    if(pending?.type!=='shot')throw new Error('Expected a declared attack');
    expect(pending.defenceGroups).toHaveLength(2);
    await expect(b.getByRole('group',{name:'Порядок групп защиты'}).getByRole('listitem')).toHaveCount(2);
    await liveOK(b,live,{type:'approve'});
    await finishAuditAttack(b,live,1);
    const end=live.current().snapshot,pool=end.lastShot!.dicePools![0];
    expect(pool.saves.length).toBeGreaterThan(10);
    expect(pool.saves.map(x=>x.original)).toEqual(pool.saves.map(x=>x.original).sort((x,y)=>x-y));
    expect(pool.saves[0]).toMatchObject({id:'2-0-0-0',threshold:7,saved:false});
    expect(pool.saves.slice(1).every(x=>x.id==='2-0-1-0'&&x.threshold===4&&x.saved===(x.final>=4))).toBe(true);
    expect(pool.saves.slice(1).some(x=>x.saved)).toBe(true);
    console.log('SAVE-K',JSON.stringify({thresholds:[7,4],count:pool.saves.length,saved:pool.saves.filter(x=>x.saved).length,
      groupFirst:pool.saves[0].id,losses:end.lastShot!.losses}));
  });
});

test('СЕЙВ-K [05.03,06.02,24.10] Devastating после обычного урона внутри первого из двух пулов',async({browser,baseURL})=>{
  const devastating={name:'Контрольная атака Devastating',count:1,range:24,attacks:28,hit:null,strength:15,ap:-3,damage:3,
    keywords:['Torrent','Devastating Wounds']};
  const regular={...devastating,name:'Другой профиль',attacks:7,strength:11,damage:1,keywords:['Torrent']};
  const frag=profile('Раненый Sv6+',['INFANTRY'],{wounds:2,toughness:5,save:6}).models[0];
  const tough=profile('Свежий Sv4+',['INFANTRY'],{wounds:150,toughness:5,save:4}).models[0];
  const enemy={name:'Две группы',models:[frag,tough]};
  const state=seed([profile('Стрелок',['INFANTRY'],{weapons:[devastating,regular]})],[enemy],[18,26,27.2],{phase:2,scores:statusK});
  state.models![1].wounds=1;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0,
      additionalWeapons:[{attacker:'1-0-0-0',target:'2-0-0-0',weapon:1}]});
    await liveOK(b,live,{type:'approve'});
    await finishAuditAttack(b,live,1);
    const shot=live.current().snapshot.lastShot!;
    const [first,second]=shot.dicePools!;
    expect(first.weapon).toBe(devastating.name);
    expect(second.weapon).toBe(regular.name);
    const normal=first.damage.filter(d=>!d.mortal), mortal=first.damage.filter(d=>d.mortal);
    expect(normal.length).toBeGreaterThan(0);
    expect(mortal.length).toBeGreaterThan(0);
    expect(first.damage).toEqual([...normal,...mortal]);
    expect(normal[0]).toMatchObject({id:'2-0-0-0',rolled:3,lost:1});
    expect(mortal.every(d=>d.id==='2-0-1-0'&&d.rolled===3)).toBe(true);
    expect(second.damage.every(d=>!d.mortal&&d.id==='2-0-1-0')).toBe(true);
    console.log('DEV-K',JSON.stringify({firstNormal:normal[0],devastating:first.devastatingWounds,firstMortal:mortal[0],
      secondDamage:second.damage.length}));
  });
});

test('РИСК-K [04.03.03,24.15] выбранное Hazardous учитывается, когда цель убита первым пулом',async({browser,baseURL})=>{
  const fixed={name:'Первый безопасный профиль',count:1,range:24,attacks:24,hit:null,strength:30,ap:-8,damage:2,keywords:['Torrent']};
  const hot={...fixed,name:'Следующий выбранный профиль',attacks:1,damage:1,keywords:['Torrent','Hazardous']};
  const state=seed([profile('Техника',['VEHICLE'],{wounds:10,weapons:[fixed,hot]})],
    [profile('Последняя модель цели',['INFANTRY'],{wounds:1,save:6})],[18,26],{phase:2,scores:statusK});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const attacker='1-0-0-0',target='2-0-0-0';
    await liveOK(a,live,{type:'proposeShot',attacker,target,weapon:0,additionalWeapons:[{attacker,target,weapon:1}]});
    await liveOK(b,live,{type:'approve'});
    await finishAuditAttack(b,live,1);
    const end=live.current().snapshot,attack=end.lastShot!;
    expect(end.models?.find(m=>m.id===target)?.wounds).toBe(0);
    expect(attack.declarations).toHaveLength(2);
    expect(attack.dicePools?.map(p=>p.weapon)).toEqual([fixed.name]);
    expect(attack.hazardRolls).toHaveLength(1);
    console.log('HAZARD-K',JSON.stringify({variant:'target-destroyed-after-selection',hazards:attack.hazardRolls?.map(x=>x.roll),
      executedPools:attack.dicePools?.length,declared:attack.declarations?.length}));
  });
});

for(const dice of [1,2] as const)test('РИСК-K [06.03.01 FAQ] Dread Mob · '+dice+'D6 способности, один риск на отряд при выборе двух',async({browser,baseURL})=>{
  const guns={...shooter,name:'Rokkit launcha',attacks:3,hit:4,strength:9,ap:-2,damage:3};
  const squad=profile('Killa Kans',['ORKS','VEHICLE','WALKER'],{count:3,wounds:5,weapons:[guns]});
  const target=profile('Видимая мишень',['VEHICLE'],{wounds:70,toughness:9,save:4});
  const state=seed([squad],[target],[18,19.2,20.4,27],{phase:2,scores:statusK,rosterDetachments:{1:['Dread Mob']}});
  state.models![1].wounds=4;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const attacker='1-0-0-0',victim='2-0-0-0';
    await liveOK(a,live,{type:'tryDatButton',id:attacker,dice});
    const result=live.current().snapshot.rosterStratagemEffects?.['Try Dat Button!:1-0']?.split('/').slice(1);
    expect(new Set(result).size).toBe(dice);
    await liveOK(a,live,{type:'proposeShot',attacker,target:victim,weapon:0,additionalWeapons:[1,2].map(i=>
      ({attacker:'1-0-0-'+i,target:victim,weapon:0}))});
    await liveOK(b,live,{type:'approve'});
    await finishAuditAttack(b,live,1);
    const end=live.current().snapshot, shot=end.lastShot!, hazards=shot.hazardRolls??[];
    expect(shot.declarations).toHaveLength(3);
    expect(hazards).toHaveLength(dice-1);
    if(dice===2)expect(hazards[0].source).toBe('Try Dat Button!');
    const failed=hazards.some(x=>x.roll<=2);
    const hp=end.models!.filter(x=>x.owner===1).map(x=>x.wounds);
    expect(hp).toEqual([5,failed?1:4,5]);
    console.log('DREAD-K',JSON.stringify({dice,hp,models:3,result,hazards:hazards.map(x=>x.roll)}));
  });
});

for(const [variant, wallTop, nearX, threshold] of [
  ['видна только дальняя; без укрытия',19.55,25.5,3],
  ['видна часть дальней; с укрытием',20.75,25.5,4],
  ['обе полностью закрыты',22,25.5,0],
  ['обе за дальностью',19.55,26.05,0],
] as const)test('ЦЕЛЬ-Q [04.02.03 FAQ,13.08] '+variant,async({browser,baseURL})=>{
  const source=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,name:'Контрольное оружие',range:12,attacks:18}]});
  const target=profile('Цель из двух моделей',['INFANTRY'],{count:2,wounds:80});
  const state=seed([source],[target],[13,nearX,26.35],{phase:2,scores:{1:cp(0),2:cp(0)},
    layout:{...plain,terrain:[{name:'Сплошная стена',category:'dense',height:8,polygon:rect(24.3,17.5,.25,wallTop-17.5),platforms:[]}]}});
  state.models![2].position!.y=21;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    if(!threshold){
      await liveBlocked(a,live,auditShot(),wallTop===22?/линии видимости|не вид/i:/дальности оружия/i);
      return;
    }
    await drag(a,'1-0-0-0',nearX,19);
    const whole=a.getByRole('button',{name:'Вся стрельба отряда',exact:true});
    if(await whole.isVisible())await whole.click();
    const calc=a.getByRole('complementary',{name:'Черновик атаки'}).getByRole('button',{name:'Рассчитать',exact:true});
    await expect(calc).toBeEnabled();
    await calc.click();
    await expect.poll(()=>live.current().snapshot.pending?.type).toBe('shot');
    await liveOK(b,live,{type:'approve'});
    console.log('TARGET-STATE-Q',JSON.stringify({window:live.current().snapshot.attackRollWindow?.stage,last:live.current().snapshot.lastShot?.sequence, staged:live.current().snapshot.pending?.type}));
    const choice=live.current().snapshot.attackRollWindow;
    if(choice?.stage==='casualty'){
      expect(choice.casualtyTargets).toContain('2-0-0-0');
      await liveOK(b,live,{type:'resolveAttackRoll',choice:{casualtyTarget:'2-0-0-0'}});
    }
    await finishAuditAttack(b,live,1);
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(threshold);
    console.log('TARGET-Q',JSON.stringify({variant,threshold,range:12,near:nearX-14,far:Math.hypot(13.35,2)-1}));
  });
});

for(const [variant, near, wallTop, threat] of [['разные модели',25.5,19.55,true],['нет дальности',26.05,19.55,false],['нет видимости',25.5,22,false]] as const)
test('ЦЕЛЬ-Q [04.02.03 FAQ,15.10] подсказка Smokescreen: '+variant,async({browser,baseURL})=>{
  const source=profile('Стрелок из-за угла',['INFANTRY'],{weapons:[{...shooter,range:12}]});
  const target=profile('Дымовой отряд',['INFANTRY','SMOKE'],{count:2,wounds:80});
  const state=seed([source],[target],[13,near,26.35],{phase:2,phaseOpening:'1:1:2',scores:{1:cp(0),2:cp(1)},
    layout:{...plain,terrain:[{name:'Сплошная стена',category:'dense',height:8,polygon:rect(24.3,17.5,.25,wallTop-17.5),platforms:[]}]}});
  state.models![2].position!.y=21;
  state.models![1].wounds=79;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const smoke=b.getByRole('dialog',{name:'Smokescreen',exact:true});
    await expect(smoke).toContainText(threat?'Возможные стрелки по дальности и видимости: Стрелок из-за угла':'По текущим позициям подходящих стрелков не видно.');
    if(!threat)return;
    await smoke.getByRole('button',{name:'Пропустить · Smokescreen',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.smokescreenClosed).toBe('1:1:2');
    await liveOK(a,live,auditShot());
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(3);
  });
});

for(const blocked of [true,false])test('РЕАКЦИЯ-Q [04.03.03,FAQ T’au] Kroot Packmates: '+(blocked?'полная отмена':'фактический промах'),async({browser,baseURL})=>{
  const shooterUnit=profile('Стрелок',['VEHICLE'],{weapons:[{...shooter,name:'Контрольный профиль 24″',range:24,attacks:1,hit:6}]});
  const carnivore=profile('Kroot Carnivores',['T’AU EMPIRE','KROOT','INFANTRY'],{wounds:100,rules:['Stealth']});
  const rider=profile('Krootox Rider',['T’AU EMPIRE','KROOT','BEASTS'],{rules:['Kroot Packmates'],weapons:[{...shooter,range:36,attacks:4}]});
  const s=seed([shooterUnit],[carnivore,rider],[10,31,36],{phase:2,rosterDetachments:{2:['Kroot Hunting Pack']},
    scores:{1:cp(0),2:cp(blocked?1:0)}});
  s.models![2].position!.y=21.5;
  let observed=false;
  for(let attempt=0;attempt<8&&!observed;attempt++)await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShot());
    await liveOK(b,live,{type:'resolveKrootPackmates',unit:'2-1'});
    if(blocked){
      await liveOK(b,live,{type:'useRosterStratagem',rule:'Hidden Hunters',units:['2-0']});
      const end=live.current().snapshot;
      expect(end.pending).toBeNull();
      expect(end.proximityMove?.options.some(option=>option.rule==='Kroot Packmates')).toBeFalsy();
      expect(end.lastShot).toBeFalsy();
      expect(end.scores?.[2]?.cp).toBe(0);
      await liveBlocked(a,live,auditShot('2-1-0-0'),/дальности оружия/i);
      observed=true;
    }else{
      await liveOK(b,live,{type:'approve'});
      await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
      const hit=live.current().snapshot.lastShot!.dicePools![0].hit;
      if(hit.successes?.some(Boolean))return;
      expect(hit.successes).toEqual([false]);
      expect(live.current().snapshot.proximityMove?.options.some(option=>option.rule==='Kroot Packmates')).toBe(true);
      observed=true;
    }
  });
  expect(observed,'подтверждена полная отмена или выстрел без единого попадания').toBe(true);
});

test('РАЗДЕЛ-Q [04.03.02] разные цели получают отдельные пулы и отдельный урон',async({browser,baseURL})=>{
  const s=seed([profile('Боец',['INFANTRY'],{weapons:[{...blade,attacks:18,hit:2,strength:20,ap:-6,damage:1}]})],
    [profile('Восточная цель',['INFANTRY'],{wounds:80}),profile('Западная цель',['INFANTRY'],{wounds:80}),profile('Вне зоны',['INFANTRY'],{wounds:80})],
    [20,21.5,18.5,24],{phase:4,fightMovement:fightSteps,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action={type:'proposeShot',mode:'melee',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0};
    await liveBlocked(a,live,{...action,splitTargets:[{target:'2-1-0-0',attacks:18}]},/атак|распредел/i);
    await liveBlocked(a,live,{...action,splitTargets:[{target:'2-2-0-0',attacks:9}]},/зоны боя|доступ/i);
    await liveOK(a,live,{...action,splitTargets:[{target:'2-1-0-0',attacks:9}]});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const last=live.current().snapshot.lastShot!;
    expect(last.dicePools?.map(pool=>pool.attackCounts)).toEqual([[9],[9]]);
    const wounded=last.losses.map(loss=>loss.id);
    expect(wounded).toEqual(expect.arrayContaining(['2-0-0-0','2-1-0-0']));
    expect(wounded).not.toContain('2-2-0-0');
  });
});

for(const replace of [true,false])test('РЕАКЦИЯ-Q [04.03.03] две цели после Unseen Lurkers: '+(replace?'новая цель для одного оружия':'только оставшееся оружие'),async({browser,baseURL})=>{
  const gun={...shooter,range:36,attacks:4};
  const source=profile('Стрелок с двумя орудиями',['INFANTRY'],{weapons:[{...gun,name:'Первое орудие'},{...gun,name:'Второе орудие'}]});
  const target=profile('Vanguard',['TYRANIDS','INFANTRY','VANGUARD INVADER'],{wounds:20});
  const another=profile('Вторая цель',['TYRANIDS','INFANTRY'],{wounds:20});
  const third=profile('Новая цель',['TYRANIDS','INFANTRY'],{wounds:20});
  const state=seed([source],[target,another,third],[12,31.05,25,23],{phase:2,
    rosterDetachments:{2:['Vanguard Onslaught']},scores:{1:cp(0),2:cp(1)}});
  state.models![2].position!.y=23;
  state.models![3].position!.y=15;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const attacker='1-0-0-0', vanguard='2-0-0-0', next='2-1-0-0', replacement='2-2-0-0';
    await liveOK(a,live,{type:'proposeShot',attacker,target:vanguard,weapon:0,
      additionalWeapons:[{attacker,target:next,weapon:1}]});
    await liveOK(b,live,{type:'useRosterStratagem',rule:'Unseen Lurkers',units:['2-0']});
    expect(live.current().snapshot.lastRangedAttackTurn?.['1-0']).toBeUndefined();
    const shot=replace?{type:'proposeShot',attacker,target:replacement,weapon:0,additionalWeapons:[{attacker,target:next,weapon:1}]}:
      {type:'proposeShot',attacker,target:next,weapon:1};
    await liveOK(a,live,shot);
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const final=live.current().snapshot;
    expect(final.shooting?.targets?.['1-0']?.slice().sort()).toEqual(replace?['2-1','2-2']:['2-1']);
    expect(final.lastShot?.dicePools?.map(pool=>pool.attackCounts)).toEqual(replace?[[4],[4]]:[[4]]);
    expect(final.models?.find(model=>model.id===vanguard)?.wounds).toBe(20);
  });
});

const auditSidearm={...shooter,name:'Боевой пистолет',range:12,keywords:['Close-quarters']};
const auditCarbine={...shooter,name:'Боевой карабин',range:24,attacks:4};
const auditShotW=(weapon:number,target='2-0-0-0',attacker='1-0-0-0')=>({type:'proposeShot',attacker,target,weapon});
const auditQTarget=profile('Цель для аудита',['INFANTRY'],{wounds:70});
for(const vehicle of [false,true])test('ОРУЖИЕ-R [04.01.02,24.07] пистолет и карабин на '+(vehicle?'технике':'одном пехотинце'),async({browser,baseURL})=>{
  const s=seed([profile('Стрелок',vehicle?['VEHICLE']:['INFANTRY'],{weapons:[auditSidearm,auditCarbine]})],[auditQTarget],[15,23],
    {phase:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const shoot={...auditShotW(0),additionalWeapons:[{attacker:'1-0-0-0',target:'2-0-0-0',weapon:1}]};
    if(!vehicle)await liveBlocked(a,live,shoot,/Pistol и Close-quarters/);
    await liveOK(a,live,vehicle?shoot:auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    expect(live.current().snapshot.lastShot?.dicePools?.flatMap(p=>p.attackCounts)).toEqual(vehicle?[3,4]:[3]);
  });
});

for(const engaged of [false,true])test('ОРУЖИЕ-R [04.01.02,10.06,24.07] '+(engaged?'в бою: только пистолет и только своя цель':'разные модели одного отряда могут выбрать разные классы оружия'),async({browser,baseURL})=>{
  const unit=profile('Два бойца',['INFANTRY'],{count:2,weapons:[auditSidearm,auditCarbine]});
  const s=seed([unit],[auditQTarget,{...auditQTarget,name:'Другая цель'}],[15,15,engaged?16.5:23,24],{phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=21; s.models![3].position!.y=24;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(engaged){
      await liveBlocked(a,live,auditShotW(1),/Close-quarters/);
      await liveBlocked(a,live,auditShotW(0,'2-1-0-0'),/выберите отряд, с которым ведёте бой/);
      await liveOK(a,live,auditShotW(0,'2-0-0-0','1-0-0-1'));
    }else{
      await liveOK(a,live,{...auditShotW(0),additionalWeapons:[{attacker:'1-0-0-1',target:'2-1-0-0',weapon:1}]});
    }
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const end=live.current().snapshot;
    expect(end.lastShot?.dicePools?.flatMap(p=>p.attackCounts)).toEqual(engaged?[3]:[3,4]);
    expect(end.shooting?.targets?.['1-0']?.slice().sort()).toEqual(engaged?['2-0']:['2-0','2-1']);
  });
});

for(const phase of [2,4] as const)test('ОРУЖИЕ-R [04.01.01] нет '+(phase===2?'дальнобойного':'рукопашного')+' оружия',async({browser,baseURL})=>{
  const s=seed([profile('Боец',['INFANTRY'],{weapons:[phase===2?blade:auditCarbine]})],[auditQTarget],[20,phase===2?24:21.5],
    {phase,fightMovement:fightSteps,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,{...auditShotW(0),...(phase===4?{mode:'melee'}:{})},/оружи|профил/i);
    expect(live.current().snapshot.lastShot).toBeUndefined();
  });
});

for(const [variant, x, y] of [['прячется за стеной',30,22],['выходит из дальности',40,14],['остаётся доступной целью',29,15]] as const)
test('СИГИЛ-R [04.03.03] Sigil of Exigence: '+variant,async({browser,baseURL})=>{
  const source=profile('Стрелок',['INFANTRY'],{weapons:[auditCarbine,{...auditCarbine,name:'Второй боевой карабин',attacks:5}]});
  const sigil={...profile('Brotherhood Champion',['GREY KNIGHTS','INFANTRY','CHARACTER'],{wounds:75}),enhancements:['Sigil of Exigence']};
  const s=seed([source],[sigil,auditQTarget],[13,25,24],{phase:2,
    rosterDetachments:{2:['Sanctic Spearhead']},scores:{1:cp(0),2:cp(0)},
    layout:{...plain,terrain:[{name:'Стена',category:'dense',height:8,polygon:rect(27,19,0.4,5),platforms:[]}]}});
  s.models![2].position!.y=16;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const attack={...auditShotW(0),additionalWeapons:[{attacker:'1-0-0-0',target:'2-1-0-0',weapon:1}]};
    await liveOK(a,live,attack);
    await liveBlocked(b,live,{type:'resolveSigilOfExigence',id:'2-0-0-0',placements:[{id:'2-0-0-0',position:{x:22,y:19}}]},/больше 8/);
    await liveOK(b,live,{type:'resolveSigilOfExigence',id:'2-0-0-0',placements:[{id:'2-0-0-0',position:{x,y}}]});
    const moved=live.current().snapshot;
    expect(moved.models?.find(m=>m.id==='2-0-0-0')?.position).toEqual({x,y});
    expect(moved.lastShot).toBeUndefined();
    if(variant==='остаётся доступной целью'){
      expect(moved.pending?.type).toBe('shot');
    }else{
      expect(moved.pending?.type==='shot' && moved.pending.sigilRetarget?.slots[0]?.slot).toBe(0);
      expect(moved.pending?.type==='shot' && moved.pending.sigilRetarget?.slots[0]?.targets.some(t=>t.id==='2-0-0-0')).toBe(false);
      await liveOK(a,live,{type:'resolveSigilRetarget',targets:[]});
    }
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    expect(live.current().snapshot.lastShot?.dicePools?.map(p=>p.attackCounts)).toEqual(variant==='остаётся доступной целью'?[[4],[5]]:[[5]]);
  });
});

for(const [name, nearX, wallTop, legal] of [
  ['разные модели дают дальность и видимость',25.5,19.55,true],
  ['обе модели за дальностью',26.05,19.55,false],
  ['ни одна модель не видна',25.5,22,false],
] as const)test('ВНЕШНИЕ-R [04.02.03 FAQ,04.03.03] Sigil: '+name,async({browser,baseURL})=>{
  const source=profile('Стрелок',['INFANTRY'],{weapons:[{...auditCarbine,range:12}]});
  const bearer=profile('Brotherhood Champion',['GREY KNIGHTS','INFANTRY','CHARACTER'],{wounds:75}).models[0];
  const guard=profile('Сопровождающий',['GREY KNIGHTS','INFANTRY'],{wounds:75}).models[0];
  const s=seed([source],[{name:'Отряд Sigil',models:[bearer,guard],enhancements:['Sigil of Exigence']}],
    [13,22,23.4],{phase:2,rosterDetachments:{2:['Sanctic Spearhead']},scores:{1:cp(0),2:cp(0)},
      layout:{...plain,terrain:[{name:'Стена',category:'dense',height:8,polygon:rect(24.3,17.5,.25,wallTop-17.5),platforms:[]}]}});
  s.models![2].position!.y=20;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'declareManualAttack',id:'1-0-0-0',targets:['2-0']});
    expect(live.current().snapshot.manualAttack?.targets).toEqual(['2-0']);
    await liveOK(b,live,{type:'resolveSigilOfExigence',id:'2-0-0-0',placements:[
      {id:'2-0-0-0',position:{x:nearX,y:19}},{id:'2-0-1-0',position:{x:26.35,y:21}},
    ]});
    const state=live.current().snapshot;
    expect(state.models!.filter(m=>m.owner===2).map(m=>m.position)).toEqual([{x:nearX,y:19},{x:26.35,y:21}]);
    if(!legal)await liveOK(a,live,{type:'resolveSigilRetarget',targets:[]});
    expect(live.current().snapshot.manualAttack?.targets??[]).toEqual(legal?['2-0']:[]);
  });
});

test('ИНТЕРФЕЙС-R [04.01.02,24.07] смена класса оружия второго бойца в черновике',async({browser,baseURL})=>{
  const unit=profile('Два бойца',['INFANTRY'],{count:2,weapons:[auditCarbine,auditSidearm]});
  const s=seed([unit],[auditQTarget],[15,15,23],{phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=21;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await drag(a,'1-0-0-0',23);
    await a.getByRole('checkbox',{name:/Боевой карабин/}).check();
    await a.getByRole('button',{name:'Добавить в атаку'}).click();
    await drag(a,'1-0-0-1',23);
    await a.getByRole('checkbox',{name:/Боевой карабин/}).check();
    await a.getByRole('checkbox',{name:/Боевой пистолет/}).check();
    await expect(a.getByRole('checkbox',{name:/Боевой карабин/})).not.toBeChecked();
    await a.getByRole('button',{name:'Добавить в атаку'}).click();
    await a.getByRole('complementary',{name:'Черновик атаки'}).getByRole('button',{name:'Рассчитать',exact:true}).click();
    await a.getByRole('button',{name:'Рассчитать в этом порядке',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.pending?.type).toBe('shot');
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    expect(live.current().snapshot.lastShot?.dicePools?.flatMap(p=>p.attackCounts)).toEqual([4,3]);
  });
});

test('ЦЕЛИ-R [04.02.01,04.02.02] защита только после объявления цели и только для объявленного отряда',async({browser,baseURL})=>{
  const gun={...auditCarbine,name:'Первый профиль'};
  const s=seed([profile('Стрелок',['INFANTRY'],{weapons:[gun,{...gun,name:'Второй профиль'}]})],
    [profile('Первая цель',['CHAOS KNIGHTS','VEHICLE'],{wounds:75}),profile('Вторая цель',['CHAOS KNIGHTS','VEHICLE'],{wounds:75}),
      profile('Необъявленная цель',['CHAOS KNIGHTS','VEHICLE'],{wounds:75})],[13,25,25,25],{phase:2,
      rosterDetachments:{2:['Traitoris Lance']},scores:{1:cp(0),2:cp(1)}});
  s.models![2].position!.y=23; s.models![3].position!.y=15;
  const darkness=(unit:string)=>({type:'useRosterStratagem',rule:'Storm of Darkness',units:[unit]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(b,live,darkness('2-0'),/недоступ|недопустим|выберите/i);
    await liveOK(a,live,{...auditShotW(0),additionalWeapons:[{attacker:'1-0-0-0',target:'2-1-0-0',weapon:1}]});
    await liveBlocked(b,live,darkness('2-2'),/недоступ|недопустим|выберите/i);
    await liveOK(b,live,darkness('2-0'));
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const end=live.current().snapshot;
    expect(end.lastShot?.dicePools?.map(p=>p.hit.threshold)).toEqual([4,3]);
    expect(end.scores?.[2]?.cp).toBe(0);
  });
});

const auditIndirectGun={...shooter,name:'Контрольный пусковой профиль',range:36,attacks:30,keywords:['Indirect Fire']};
const auditDirectGun={...shooter,name:'Контрольный прямой профиль',range:36,attacks:30};
const auditIndirectTarget=profile('Цель непрямой стрельбы',['INFANTRY'],{wounds:90});
const auditIndirectSource=profile('Платформа',['VEHICLE'],{weapons:[auditIndirectGun,auditDirectGun]});
const auditIndirectObserver=profile('Наблюдатель',['INFANTRY']);
function auditIndirectScene(observer: 'absent'|'seen'|'blocked', moved:boolean){
  const s=seed(observer==='absent'?[auditIndirectSource]:[auditIndirectSource,auditIndirectObserver],
    [auditIndirectTarget,{...auditIndirectTarget,name:'Открытая цель'}],observer==='absent'?[13,25,25]:[13,20,25,25],
    {phase:2,scores:{1:cp(0),2:cp(0)},
      layout:{...plain,terrain:[{name:'Стена',category:'dense',height:8,polygon:rect(20.5,17,.4,4),platforms:[]}]}});
  s.models!.at(-1)!.position!.y=26;
  if(observer==='seen')s.models![1].position!.y=24.5;
  if(moved){
    const m=s.models![0];
    m.position!.x=14;
    m.movementUsed={phase:"1:1:1",distance:1};
    m.movedOnTurn=3;
  }
  return s;
}
for(const [title, observer, moved, visible, indirect, floor, explicit] of [
  ['смешанная атака без наблюдателя','absent',false,false,true,6,false],
  ['стационарная платформа видит через союзника','seen',false,false,true,4,false],
  ['движение лишает улучшенного порога','seen',true,false,true,6,false],
  ['указанный наблюдатель не видит цель','blocked',false,false,true,6,true],
  ['видимая цель в непрямом режиме','absent',false,true,true,4,false],
  ['тот же профиль в обычном режиме','absent',false,true,false,3,false],
] as const)test('НЕПРЯМАЯ-S [10.07,24.19] '+title,async({browser,baseURL})=>{
  const s=auditIndirectScene(observer,moved);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(!visible)await liveBlocked(a,live,auditShotW(0),/линии видимости/i);
    const action={...auditShotW(0,visible?'2-1-0-0':'2-0-0-0'),...(indirect?{indirect:true}:{}),
      ...(!visible?{additionalWeapons:[{attacker:'1-0-0-0',target:'2-1-0-0',weapon:1}]}:{})};
    if(explicit) {
      const res=await gameCommand(a,live.current().code,{...action,spotter:'1-1-0-0'});
      expect(res.type,JSON.stringify(res)).toBe('error');
      expect(res.error).toMatch(/наблюдател|видим/i);
    }
    await liveOK(a,live,action);
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const ps=live.current().snapshot.lastShot!.dicePools!;
    expect(ps).toHaveLength(visible?1:2);
    const launch=ps[0].hit;
    expect(launch.threshold).toBe(floor);
    expect(launch.rolls.some(d=>d===floor-1)).toBe(true);
    expect(launch.rolls.some(d=>d===floor)).toBe(true);
    expect(launch.successes).toEqual(launch.rolls.map(d=>d>=floor));
    if(!visible){
      expect(ps[1].hit.threshold).toBe(3);
      expect(ps[1].hit.successes).toEqual(ps[1].hit.rolls.map(d=>d>=3));
    }
    console.log('INDIRECT-S',JSON.stringify({title,floor,threshold:launch.threshold,direct:ps[1]?.hit.threshold}));
  });
});

test('ПЕРЕБРОС-S [10.07] Valour предлагает переброс попадания только прямому профилю смешанной атаки',async({browser,baseURL})=>{
  const source=profile('Armiger Moirax',['IMPERIAL KNIGHTS','VEHICLE'],{wounds:14,rules:['Code Chivalric'],
    weapons:[auditIndirectGun,auditDirectGun]});
  const s=seed([source],[auditIndirectTarget,{...auditIndirectTarget,name:'Вторая цель'}],[13,22,25],{phase:2,
    chivalricOaths:{1:{deed:'realm',quality:'valour'}},scores:{1:cp(0),2:cp(0)}});
  s.models![2].position!.y=23;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),indirect:true,additionalWeapons:[{attacker:'1-0-0-0',target:'2-1-0-0',weapon:1}]});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>Boolean(live.current().snapshot.attackRollWindow||live.current().snapshot.lastShot)).toBe(true);
    const hitWeapons:string[]=[];
    for(let i=0;i<6&&!live.current().snapshot.lastShot;i++){
      const w=live.current().snapshot.attackRollWindow!;
      expect(w.rule).toBe('Valour');
      if(w.stage==='hit')hitWeapons.push(w.weapon!);
      await liveOK(a,live,{type:'resolveAttackRoll',choice:'pass'});
    }
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    expect(hitWeapons).toEqual([auditDirectGun.name]);
  });
});

test('ПРОФИЛЬ-S [10.07,24.19] штатный Exorcist: пусковая установка и тяжёлый болтер по разным целям',async({browser,baseURL})=>{
  const s=auditIndirectScene('seen',false);
  const exorcist=profile('Exorcist',['ADEPTA SORORITAS','VEHICLE'],{wounds:11,weapons:[
    {...auditIndirectGun,name:'Exorcist missile launcher',attacks:'D6+2',strength:10,ap:-3,damage:'D6'},
    {...auditDirectGun,name:'Heavy bolter',attacks:3,strength:5,ap:-1,damage:2,keywords:['Sustained Hits 1']},
  ]});
  const seeded=seed([exorcist,auditIndirectObserver],[auditIndirectTarget,{...auditIndirectTarget,name:'Открытая цель'}],[13,20,25,25],
    {phase:2,scores:{1:cp(0),2:cp(0)},layout:s.layout});
  seeded.models![1].position!.y=24.5;seeded.models![3].position!.y=26;
  await room(browser,baseURL!,seeded,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),indirect:true,additionalWeapons:[{attacker:'1-0-0-0',target:'2-1-0-0',weapon:1}]});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const [launcher,bolter]=live.current().snapshot.lastShot!.dicePools!;
    expect(launcher.attackCounts[0]).toBeGreaterThanOrEqual(3);expect(launcher.attackCounts[0]).toBeLessThanOrEqual(8);
    expect(bolter.attackCounts).toEqual([3]);
    expect([launcher.hit.threshold,bolter.hit.threshold]).toEqual([4,3]);
  });
});

for(const [distance, indirect, threshold] of [[0,true,4],[1,true,6],[3,false,3],[3.05,false,4]] as const)
test('ПРОФИЛЬ-S [24.16,10.07] Biovore: '+distance+'″ / '+(indirect?'непрямой':'прямой')+' режим',async({browser,baseURL})=>{
  const scene=auditIndirectScene('seen',false);
  const bio=profile('Biovore',['TYRANIDS','INFANTRY'],{weapons:[{...auditIndirectGun,name:'Spore Mine launcher',hit:4,
    attacks:24,keywords:['Heavy','Indirect Fire']}]});
  const s=seed([bio,auditIndirectObserver],[auditIndirectTarget,{...auditIndirectTarget,name:'Открытая цель'}],
    [13+distance,20,25,25],{phase:2,scores:{1:cp(0),2:cp(0)},layout:scene.layout});
  s.models![1].position!.y=24.5; s.models![3].position!.y=27;
  if(distance){s.models![0].movedOnTurn=3;s.models![0].movementUsed={phase:'1:1:1',distance};}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0,indirect?'2-0-0-0':'2-1-0-0'),...(indirect?{indirect:true}:{})});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const hit=live.current().snapshot.lastShot!.dicePools![0].hit;
    expect(hit.threshold).toBe(threshold);
    expect(hit.successes).toEqual(hit.rolls.map(d=>d>=threshold));
  });
});

test('ПРОФИЛЬ-S [04.01.03] Hunter только по технике/монстрам и по одному профилю на винтовку',async({browser,baseURL})=>{
  const weapon={...shooter,name:'Melta rifle - standard',range:18,attacks:1,strength:10,ap:-4,damage:'D6',keywords:['Melta 2']};
  const hunter={...weapon,name:'Melta rifle - hunter',hit:2,strength:12};
  const s=seed([profile('Eradicator Squad',['ADEPTUS ASTARTES','INFANTRY'],{count:2,weapons:[weapon,hunter]})],
    [profile('Тяжёлая цель',['MONSTER'],{toughness:11,wounds:60}),auditIndirectTarget],[14,14,24,24],
    {phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=21;s.models![3].position!.y=23;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,auditShotW(1,'2-1-0-0'),/Hunter.*Monster|Hunter.*Vehicle/i);
    await liveBlocked(a,live,{...auditShotW(1),additionalWeapons:[{attacker:'1-0-0-0',target:'2-1-0-0',weapon:0}]},/экземпляр|профил/i);
    await liveOK(a,live,{...auditShotW(1),additionalWeapons:[{attacker:'1-0-0-1',target:'2-1-0-0',weapon:0}]});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const last=live.current().snapshot.lastShot!;
    expect(last.declarations?.map(d=>[d.attacker,d.weapon,d.targetId])).toEqual([
      ['1-0-0-0',hunter.name,'2-0'],['1-0-0-1',weapon.name,'2-1']
    ]);
    expect(last.dicePools?.map(p=>[p.attackCounts,p.hit.threshold])).toEqual([[[1],2],[[1],3]]);
  });
});

for(const variant of ['перенос','без замены','цель остаётся'] as const)test('НАЗНАЧЕНИЕ-T [04.03.03] Sigil — '+variant,async({browser,baseURL})=>{
  const gun={...auditCarbine,range:48,attacks:4};
  const source=profile('Armiger Helverin',['IMPERIAL KNIGHTS','VEHICLE'],{weapons:[
    {...gun,name:'Helverin autocannon A'},{...gun,name:'Helverin autocannon B'}]});
  const sigil={...profile('Brotherhood Champion',['GREY KNIGHTS','INFANTRY','CHARACTER'],{wounds:80}),enhancements:['Sigil of Exigence']};
  const s=seed([source],[sigil,{...auditQTarget,name:'Исходная цель B'},{...auditQTarget,name:'Новая цель C'}],[13,25,23,27],
    {phase:2,rosterDetachments:{2:['Sanctic Spearhead']},scores:{1:cp(0),2:cp(0)},
     layout:{...plain,terrain:[{name:'Стена',category:'dense',height:8,polygon:rect(27,19,.4,5),platforms:[]}]}});
  s.models![2].position!.y=15;s.models![3].position!.y=25;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const attacker='1-0-0-0', bearer='2-0-0-0', locked='2-1-0-0', next='2-2-0-0';
    const initial={...auditShotW(0,bearer),additionalWeapons:[{attacker,target:locked,weapon:1}]};
    await liveOK(a,live,initial);
    await liveOK(b,live,{type:'resolveSigilOfExigence',id:bearer,placements:[{id:bearer,
      position:variant==='цель остаётся'?{x:30,y:14}:{x:30,y:22}}]});
    if(variant!=='цель остаётся'){
      await liveBlocked(a,live,{...auditShotW(0,next),additionalWeapons:[{attacker,target:next,weapon:1}]},/Sigil.*переназнач/i);
      await liveBlocked(b,live,{type:'approve'},/Sigil.*переназнач/i);
      await liveBlocked(a,live,{type:'cancel'},/Sigil.*переназнач/i);
      await liveBlocked(a,live,{type:'resolveSigilRetarget',targets:[{slot:1,target:next}]},/Sigil.*переназнач/i);
      const panel=a.getByRole('dialog',{name:'Sigil of Exigence · переназначение'});
      await expect(panel).toContainText('Helverin autocannon A');
      await expect(panel).toContainText('Исходная цель B');
      if(variant==='перенос')await panel.getByRole('combobox').selectOption({label:'Новая цель C'});
      await panel.getByRole('button',{name:'Подтвердить переназначение'}).click();
      await expect.poll(()=>{
        const pending=live.current().snapshot.pending;
        return pending?.type==='shot' && !pending.sigilRetarget;
      }).toBe(true);
      await liveBlocked(a,live,{type:'cancel'},/Sigil.*сохранённые/i);
    }
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const result=live.current().snapshot.lastShot!;
    expect(result.declarations?.map(d=>[d.weapon,d.targetId])).toEqual(variant==='цель остаётся'?
      [['Helverin autocannon A','2-0'],['Helverin autocannon B','2-1']]:variant==='перенос'?
      [['Helverin autocannon A','2-2'],['Helverin autocannon B','2-1']]:[['Helverin autocannon B','2-1']]);
    expect(result.dicePools?.flatMap(p=>p.attackCounts)).toEqual(variant==='без замены'?[4]:[4,4]);
  });
});

for(const replace of [false,true])test('ВНЕШНИЕ-T [04.03.03] Sigil: внешние кубы сохраняют вторую цель '+(replace?'при замене первой':'при отказе от первой'),async({browser,baseURL})=>{
  const source=profile('Стрелок',['INFANTRY'],{weapons:[auditCarbine]});
  const sigil={...profile('Brotherhood Champion',['GREY KNIGHTS','INFANTRY','CHARACTER'],{wounds:80}),enhancements:['Sigil of Exigence']};
  const s=seed([source],[sigil,{...auditQTarget,name:'Изначальная внешняя цель'},{...auditQTarget,name:'Новая внешняя цель'}],[13,25,23,27],
    {phase:2,rosterDetachments:{2:['Sanctic Spearhead']},scores:{1:cp(0),2:cp(0)},
     layout:{...plain,terrain:[{name:'Стена',category:'dense',height:8,polygon:rect(27,19,.4,5),platforms:[]}]}});
  s.models![2].position!.y=15;s.models![3].position!.y=25;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'declareManualAttack',id:'1-0-0-0',targets:['2-0','2-1']});
    await liveOK(b,live,{type:'resolveSigilOfExigence',id:'2-0-0-0',placements:[{id:'2-0-0-0',position:{x:30,y:22}}]});
    await liveBlocked(a,live,{type:'resolveSigilRetarget',targets:[{slot:1,target:'2-2'}]},/Sigil.*переназнач/i);
    const dialog=a.getByRole('dialog',{name:'Sigil of Exigence · переназначение'});
    await expect(dialog).toContainText('Изначальная внешняя цель');
    if(replace)await dialog.getByRole('combobox').selectOption({label:'Новая внешняя цель'});
    await dialog.getByRole('button',{name:'Подтвердить переназначение'}).click();
    await expect.poll(()=>live.current().snapshot.manualAttack?.targets).toEqual(replace?['2-1','2-2']:['2-1']);
    await liveBlocked(a,live,{type:'cancelManualAttack'},/Sigil.*сохранённых/i);
    await liveOK(a,live,{type:'proposeManualShooting',attacker:'1-0-0-0',
      targets:(replace?['2-1','2-2']:['2-1']).map(unit=>({unit,hit:true})),remaining:[]});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.shooting?.targets?.['1-0']).toEqual(replace?['2-1','2-2']:['2-1']);
  });
});

for(const advanced of [true,false])test('РЕЖИМ-T [10.05,10.07,24.04] '+(advanced?'после Advance — только Assault':'после Indirect — нельзя начать действие'),async({browser,baseURL})=>{
  const gun={...auditCarbine,name:'Штурмовой профиль',keywords:['Assault','Indirect Fire']};
  const source=profile('Пехотинец',['INFANTRY'],{weapons:[gun,auditCarbine]});
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
  const s=seed([source],[auditQTarget],[15,24],{phase:2,round:2,
    scores:{1:cp(0),2:cp(0)},layout:{...plain,objectives:[{name:'Центральная цель 1',marker:{x:15,y:19}}]},
    setup:{sideWinner:1,defender:1,ready:[1,2]},
    missions:{pack:vitalPack,queued:[],players:{1:{...common,primary:'Vital Link'},2:{...common,primary:'Destroyer’s Wrath'}}},
    ...(advanced?{advances:{'1-0':{turn:5,roll:3}}}:{})});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(advanced){
      await liveBlocked(a,live,auditShotW(1),/После Advance.*Assault/i);
      await liveBlocked(a,live,{...auditShotW(0),indirect:true},/без Advance/i);
    }
    await liveOK(a,live,{...auditShotW(0),...(!advanced?{indirect:true}:{})});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    await liveBlocked(a,live,{type:'beginObjectiveMissionAction',unit:'1-0',objective:0},/не может выполнить действие/i);
  });
});

test('РЕЖИМ-T [10.07] связанная боем техника не использует Indirect',async({browser,baseURL})=>{
  const s=seed([auditIndirectSource],[auditIndirectTarget],[15,16.5],{phase:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,{...auditShotW(0),indirect:true},/непрямой стрельбой/i);
    await liveOK(a,live,auditShotW(1));
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
  });
});

test('РЕЖИМ-T [10.07] Command Re-roll попаданий только для прямого оружия',async({browser,baseURL})=>{
  const s=auditIndirectScene('absent',false);
  s.scores={1:cp(1),2:cp(0)};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),indirect:true,commandReroll:true,additionalWeapons:[
      {attacker:'1-0-0-0',target:'2-1-0-0',weapon:1}]});
    await liveOK(b,live,{type:'approve'});
    let witness=false;
    for(let i=0;i<10&&!live.current().snapshot.lastShot;i++){
      const w=live.current().snapshot.attackRollWindow!;
      if(w.stage==='hit'){
        expect(w.weapon).toBe(auditDirectGun.name);
        witness=true;
      }
      await liveOK(a,live,{type:'resolveAttackRoll',choice:'pass'});
    }
    expect(witness).toBe(true);
    expect(live.current().snapshot.lastShot?.sequence).toBe(1);
  });
});

test('МЕЛТА-T [04.01.04,24.25] одинаковое оружие: бонус Melta только в ближнем пуле',async({browser,baseURL})=>{
  const melta={...auditCarbine,name:'Контрольная Melta',range:18,hit:null,attacks:15,strength:20,ap:-6,damage:3,keywords:['Melta 2','Torrent']};
  const source=profile('Два стрелка',['INFANTRY'],{count:2,weapons:[melta]});
  const s=seed([source],[profile('Ближняя цель',['INFANTRY'],{wounds:100}),profile('Дальняя цель',['INFANTRY'],{wounds:100})],
    [14,14,23.5,25],{phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=21;s.models![3].position!.y=24;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),additionalWeapons:[{attacker:'1-0-0-1',target:'2-1-0-0',weapon:0}]});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const [near,far]=live.current().snapshot.lastShot!.dicePools!;
    expect([near,far].map(p=>[...new Set(p.damage.map(d=>d.rolled))])).toEqual([[5],[3]]);
  });
});

test('НАЗНАЧЕНИЕ-T [04.03.03] та же цель остаётся законной для второго профиля',async({browser,baseURL})=>{
  const source=profile('Орудийная платформа',['VEHICLE'],{weapons:[
    {...auditCarbine,name:'Короткий профиль',range:12},
    {...auditCarbine,name:'Длинный профиль',range:48},
  ]});
  const sigil={...profile('Brotherhood Champion',['GREY KNIGHTS','INFANTRY','CHARACTER'],{wounds:80}),enhancements:['Sigil of Exigence']};
  const s=seed([source],[sigil,{...auditQTarget,name:'Замена короткого'}],[13,24,23],
    {phase:2,rosterDetachments:{2:['Sanctic Spearhead']},scores:{1:cp(0),2:cp(0)}});
  s.models![2].position!.y=23;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),additionalWeapons:[{attacker:'1-0-0-0',target:'2-0-0-0',weapon:1}]});
    await liveOK(b,live,{type:'resolveSigilOfExigence',id:'2-0-0-0',placements:[{id:'2-0-0-0',position:{x:31,y:19}}]});
    const pending=live.current().snapshot.pending;
    expect(pending?.type==='shot' && pending.sigilRetarget?.slots.map(slot=>slot.slot)).toEqual([0]);
    await liveOK(a,live,{type:'resolveSigilRetarget',targets:[{slot:0,target:'2-1-0-0'}]});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    expect(live.current().snapshot.lastShot!.declarations?.map(d=>d.targetId)).toEqual(['2-1','2-0']);
  });
});

for(const two of [true,false])test('НАЗНАЧЕНИЕ-T [04.03.03,04.03.04] '+(two?'две копии профиля сходятся на одной цели':'нет замены: фактической стрельбы нет'),async({browser,baseURL})=>{
  const source=profile('Орудийная платформа',['VEHICLE'],{weapons:[{...auditCarbine,name:'Спаренный тестовый профиль',range:12,count:two?2:1}]});
  const sigil={...profile('Brotherhood Champion',['GREY KNIGHTS','INFANTRY','CHARACTER'],{wounds:80}),enhancements:['Sigil of Exigence']};
  const s=seed([source],two?[sigil,{...auditQTarget,name:'Сохранённая цель'}]:[sigil],two?[13,24,23]:[13,24],
    {phase:2,rosterDetachments:{2:['Sanctic Spearhead']},scores:{1:cp(0),2:cp(0)}});
  if(two)s.models![2].position!.y=22;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),weaponCount:1,...(two?{additionalWeapons:[{attacker:'1-0-0-0',target:'2-1-0-0',weapon:0,weaponCount:1}]}:{})});
    await liveOK(b,live,{type:'resolveSigilOfExigence',id:'2-0-0-0',placements:[{id:'2-0-0-0',position:{x:40,y:19}}]});
    if(!two){
      const p=live.current().snapshot.pending;
      expect(p?.type==='shot' && p.sigilRetarget?.slots[0]?.targets).toEqual([]);
    }
    await liveOK(a,live,{type:'resolveSigilRetarget',targets:two?[{slot:0,target:'2-1-0-0'}]:[]});
    if(two){
      await liveOK(b,live,{type:'approve'});
      await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
      expect(live.current().snapshot.lastShot?.declarations).toMatchObject([{targetId:'2-1',copies:2}]);
      expect(live.current().snapshot.lastShot?.dicePools?.flatMap(p=>p.attackCounts)).toEqual([4,4]);
    }else{
      expect(live.current().snapshot.pending).toBeNull();
      expect(live.current().snapshot.lastShot).toBeUndefined();
      expect(live.current().snapshot.lastRangedAttackTurn?.['1-0']).toBeUndefined();
    }
  });
});

for (const mode of ['все','ни одного','один','вне ауры','Sustained'] as const)
test('КРИТ-U [24.23] Onslaught: '+mode,async({browser,baseURL})=>{
  const sustained=mode==='Sustained';
  // Controlled attack count makes criticals virtually certain; real Tyrant Onslaught grants Lethal Hits.
  const weapon={...auditCarbine,name:'Контрольный Spore Mine Launcher',attacks:80,hit:6,
    strength:1,damage:2,keywords:['Devastating Wounds','Anti-Vehicle 2+',...(sustained?['Sustained Hits 1']:[])]};
  const source=profile('Biovore',['TYRANIDS','INFANTRY'],{weapons:[weapon]});
  const tyrant=profile('Hive Tyrant',['TYRANIDS','MONSTER'],{rules:['Onslaught']});
  const s=seed([source,tyrant],[profile('Защищённая цель',['VEHICLE'],{wounds:600,toughness:10,save:2})],
    [12,mode==='вне ауры'?3:8,20],{phase:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.attackRollWindow?.stage??(live.current().snapshot.lastShot?'finished':null)).not.toBeNull();
    let selected=0;
    if(mode!=='вне ауры'){
      expect(live.current().snapshot.attackRollWindow?.stage).toBe('lethalHits');
      const dialog=a.getByRole('dialog',{name:'Lethal Hits',exact:true});
      await expect(dialog).toBeVisible();
      const count=live.current().snapshot.attackRollWindow!.lethalCriticalHits!;
      expect(count).toBeGreaterThanOrEqual(2);
      selected=mode==='все'?count:mode==='ни одного'?0:1;
      if(mode==='один'){
        await liveBlocked(b,live,{type:'resolveAttackRoll',choice:{lethalAutoWounds:1}},/своего броска/i);
        await liveBlocked(a,live,{type:'resolveAttackRoll',choice:{lethalAutoWounds:count+1}},/автоматических ранений/i);
      }
      if(mode==='все')await dialog.getByRole('button',{name:'Применить ко всем',exact:true}).click();
      else if(mode==='ни одного')await dialog.getByRole('button',{name:'Бросить за все попадания',exact:true}).click();
      else{
        await dialog.getByLabel('Автоматические ранения',{exact:true}).fill('1');
        await dialog.getByRole('button',{name:'Подтвердить выбор',exact:true}).click();
      }
    }
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const shot=live.current().snapshot.lastShot!;
    const pool=shot.dicePools![0];
    expect(pool.automaticWounds).toBe(selected);
    expect(pool.wound.rolls).toHaveLength(pool.hits-selected);
    if(mode==='все'){
      expect(pool.saves).toHaveLength(selected);
      expect(pool.devastatingWounds??0).toBe(0);
    }
    if(mode==='ни одного'){
      const criticalWounds=pool.wound.rolls.filter(die=>die>=2).length;
      expect(criticalWounds).toBeGreaterThan(0);
      expect(pool.saves).toHaveLength(0);
      expect(pool.damage.filter(d=>d.mortal).map(d=>d.rolled)).toEqual(Array(criticalWounds).fill(2));
    }
    if(sustained)expect(pool.extraHits).toBe(pool.hits/2);
  });
});

async function finishAllocationsU(a:Page,b:Page,live:Awaited<ReturnType<typeof connect>>){
  for(let i=0;i<18&&!live.current().snapshot.lastShot;i++){
    const w=live.current().snapshot.attackRollWindow;
    if(w?.stage==='casualty')await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:{casualtyTarget:w.casualtyTargets![0]}});
    else if(w?.stage==='lethalHits')await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:{lethalAutoWounds:w.lethalCriticalHits}});
    else if(w)await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:'pass'});
    else break;
  }
  await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
}

for(const mode of ['разные бойцы','делится основной профиль','делится дополнительный профиль'] as const)
test('РУБКА-U [24.06] '+mode,async({browser,baseURL})=>{
  const split=mode!=='разные бойцы';
  const choppa={...blade,name:'Big Choppa',attacks:4,hit:6,strength:1,keywords:['Cleave 2']};
  const profile2=profile('Контрольный отряд A',['INFANTRY'],{wounds:70,count:10,toughness:10,save:2});
  const other=profile('Контрольный отряд B',['INFANTRY'],{wounds:70,count:5,toughness:10,save:2});
  const boyz={name:'Boyz',models:[profile('Nob',['ORKS','INFANTRY'],{weapons:[choppa]}).models[0],
    profile('Boy',['ORKS','INFANTRY'],{weapons:[{...blade,attacks:2,hit:6,strength:2}]}).models[0]]};
  const s=seed([boyz],[profile2,other],[20,19,...Array(10).fill(21.5),...Array(5).fill(18.5)],
    {phase:4,fightMovement:fightSteps,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position={x:18.6,y:20.6};
  s.models!.slice(2).forEach((m,i)=>{m.position!.y=19+(i>=10?i-10:i)*1.05;});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const atk={type:'proposeShot',mode:'melee',attacker:'1-0-0-0',target:'2-0-0-0',weapon:0};
    if(mode==='делится основной профиль'){
      await liveBlocked(a,live,{...atk,splitTargets:[{target:'2-1-0-0',attacks:4}]},/разделите фиксированное число атак/i);
      await liveOK(a,live,{...atk,splitTargets:[{target:'2-1-0-0',attacks:1}]});
    }else if(mode==='делится дополнительный профиль'){
      await liveOK(a,live,{...atk,attacker:'1-0-1-0',target:'2-1-0-0',
        additionalWeapons:[{attacker:'1-0-0-0',target:'2-0-0-0',weapon:0,splitTargets:[{target:'2-1-0-0',attacks:1}]}]});
    }else{
      await liveOK(a,live,{...atk,additionalWeapons:[{attacker:'1-0-1-0',target:'2-1-0-0',weapon:0}]});
    }
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const choppaPools=live.current().snapshot.lastShot!.dicePools!.filter(p=>p.weapon==='Big Choppa');
    expect(Object.fromEntries(choppaPools.map(p=>[p.target,p.attackCounts]))).toEqual(
      split?{'Контрольный отряд A':[3],'Контрольный отряд B':[1]}:{'Контрольный отряд A':[8]});
  });
});

for(const [size,bonus] of [[4,0],[5,1],[9,1],[10,2]] as const)
test('ВЗРЫВ-U [24.05] Blast: при объявлении '+size+' моделей',async({browser,baseURL})=>{
  const bolter={...auditCarbine,name:'Контрольный Heavy Bolter',attacks:24,hit:null,strength:20,ap:-6,damage:1,keywords:['Torrent']};
  const blast={...auditCarbine,name:'Контрольные Exorcist Rockets',attacks:4,hit:6,strength:1,keywords:['Blast']};
  const source=profile('Exorcist',['VEHICLE'],{weapons:[bolter,blast]});
  const s=seed([source],[profile('Контрольная пехота',['INFANTRY'],{count:size,wounds:80,toughness:8})],
    [14,...Array(size).fill(22)],{phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models!.slice(1).forEach((m,i)=>{m.position!.y=19+i*1.06;});
  s.models![1].wounds=1;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),additionalWeapons:[{attacker:'1-0-0-0',target:'2-0-0-0',weapon:1}]});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const current=live.current().snapshot;
    expect(current.models!.filter(m=>m.owner===2&&m.wounds>0)).toHaveLength(size-1);
    const pools=current.lastShot!.dicePools!;
    expect(pools.map(p=>[p.weapon,p.attackCounts])).toEqual([[bolter.name,[24]],[blast.name,[4+bonus]]]);
  });
});

test('ВЗРЫВ-U [24.05] Preservation Imperative отменяет Blast только по выбранному отряду',async({browser,baseURL})=>{
  const blast={...auditCarbine,name:'Контрольные ракеты Blast 2',attacks:4,hit:6,strength:1,keywords:['Blast 2']};
  const target=profile('Termagants',['TYRANIDS','INFANTRY','ENDLESS MULTITUDE'],{count:5,wounds:90,toughness:8});
  const s=seed([profile('Exorcist',['VEHICLE'],{weapons:[{...blast,count:2}]})],
    [target,{...target,name:'Второй отряд Termagants'}],[14,...Array(10).fill(22)],
    {phase:2,scores:{1:cp(0),2:cp(1)},rosterDetachments:{2:['Unending Swarm']}});
  s.models!.slice(1).forEach((m,i)=>{m.position!.y=18+i*1.1;});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),weaponCount:1,additionalWeapons:[{attacker:'1-0-0-0',target:'2-1-0-0',weapon:0,weaponCount:1}]});
    await liveOK(b,live,{type:'useRosterStratagem',rule:'Preservation Imperative',units:['2-0']});
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(0);
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.map(p=>p.attackCounts)).toEqual([[4],[6]]);
    expect(live.current().snapshot.models!.filter(m=>m.owner===2&&m.wounds>0)).toHaveLength(10);
  });
});

for(const intervenes of [true,false])test('КОПЬЁ-U [11.04,15.11,24.21] '+(intervenes?'Heroic Intervention с перемещением':'сам только принял чардж'),async({browser,baseURL})=>{
  const sweep={...blade,name:'Reaper chain-cleaver - sweep',attacks:8,hit:2,strength:8,ap:-2};
  const knight=profile('Armiger Warglaive',['IMPERIAL KNIGHTS','VEHICLE','WALKER','ARMIGER'],{rules:['Impetuous Glory'],weapons:[sweep],wounds:20,toughness:9});
  const foe=profile('Psychophage',['TYRANIDS','MONSTER'],{wounds:40,toughness:9,weapons:[{...blade,hit:6,strength:1,attacks:1}]});
  const otherFirst=fighter('Второй активный Fights First',true);
  const s=seed(intervenes?[foe,otherFirst]:[foe],intervenes?[knight,{...knight,name:'Другой Knight'}]:[knight],
    intervenes?[20,18,23.2,18.5]:[20,18.5],
    {phase:3,pending:{type:'transition',approvals:[1],reaction:2},fightMovement:fightSteps,
      charges:{'1-0':{phase:'1:1:3',dice:[3,3],moved:true,successful:true,target:intervenes?'2-1':'2-0'}},
      scores:{1:cp(0),2:cp(2)},armyFactions:{2:'Imperial Knights'},rosterDetachments:{2:['Valourstrike Lance']}});
  if(intervenes)s.models![1].position!.y=21.2;
  let saw=false;
  for(let attempt=0;attempt<4&&!saw;attempt++)await room(browser,baseURL!,s,async(a,b,live)=>{
    if(intervenes){
      await liveOK(b,live,{type:'rollCountercharge',id:'2-0-0-0',mode:'defend',targets:['1-0']});
      const roll=live.current().snapshot.charges!['2-0'];
      if(roll.failed)return;
      expect(roll.successful).toBeFalsy();
      await liveOK(b,live,{type:'reformUnit',id:'2-0-0-0',moves:[{id:'2-0-0-0',position:{x:21,y:19}}]});
      expect(live.current().snapshot.charges!['2-0']).toMatchObject({moved:true,successful:true,countercharge:'defend'});
      expect(live.current().snapshot.scores?.[2]?.cp).toBe(1);
    }
    await liveOK(b,live,{type:'finishReaction'});
    const pending=live.current().snapshot.pending;
    if(pending?.type==='transition'&&!pending.approvals.includes(1))await liveOK(a,live,{type:'approve'});
    await liveOK(b,live,{type:'approve'});
    expect(live.current().snapshot.phase).toBe(4);
    const sweepAction={type:'proposeShot',mode:'melee',attacker:'2-0-0-0',target:'1-0-0-0',weapon:0};
    const foeAction={type:'proposeShot',mode:'melee',attacker:'1-0-0-0',target:intervenes?'2-1-0-0':'2-0-0-0',weapon:0};
    // §12.04: active player starts Fights First, then alternates; the reacting Walker
    // may fight before the second active Fights First because it completed a Charge Move.
    await liveBlocked(b,live,sweepAction,/очередь|сначала|активац|выберите|не может/i);
    await liveOK(a,live,foeAction);
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    await liveOK(b,live,{type:'useRosterStratagem',rule:'Run Them Through!',units:['2-0']});
    await liveOK(b,live,sweepAction);
    await liveOK(a,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(2);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.attackCounts).toEqual([intervenes?10:8]);
    expect(pool.wound.threshold).toBe(intervenes?4:5);
    expect(pool.wound.successes).toEqual(pool.wound.rolls.map(die=>die>=(intervenes?4:5)));
    saw=true;
  });
  expect(saw).toBe(true);
});

for(const mode of ['пропуск','движение на виду','за стену','из-за стены'] as const)
test('ПОРЯДОК-V [01.03.02,04.03.06] Engrams перед Packmates: '+mode,async({browser,baseURL})=>{
  const gauss={...shooter,name:'Контрольный Gauss',range:24,attacks:1,hit:6};
  const bladeUnit=profile('Tomb Blades',['NECRONS','MOUNTED','FLY'],{rules:['Evasion Engrams'],weapons:[gauss]});
  const carnivore=profile('Kroot Carnivores',['T’AU EMPIRE','KROOT','INFANTRY'],{wounds:80,rules:['Stealth']});
  const rider=profile('Krootox Rider',['T’AU EMPIRE','KROOT','BEASTS'],{rules:['Kroot Packmates'],weapons:[{...shooter,range:32,attacks:4}]});
  const decoy=profile('Соседний отряд',['NECRONS','INFANTRY']);
  const s=seed([bladeUnit,decoy],[carnivore,rider],[27.3,10,16,13],
    {phase:2,scores:{1:cp(0),2:cp(0)},rosterDetachments:{2:['Kroot Hunting Pack']},
    layout:{...plain,terrain:[{name:'Solid',height:8,category:'dense',polygon:rect(18,20.8,8,.3),platforms:[]}]}});
  s.models![3].position!.y=17.2;
  s.models![1].position!.y=23.5;
  if(mode==='из-за стены'){
    s.models![0].position={x:26.5,y:23};
    s.models![2].position!.y=22.4;
  }
  let observed=false;
  for(let i=0;i<8&&!observed;i++)await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0)});
    await liveOK(b,live,{type:'resolveKrootPackmates',unit:'2-1'});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const shot=live.current().snapshot.lastShot!;
    if(shot.dicePools?.[0]?.hit.successes?.some(Boolean))return;
    console.log('ORDER-V',JSON.stringify({mode,label:live.current().events.at(-1)?.label,queued:live.current().snapshot.queuedShootingReactions?.map(x=>x.options.map(o=>o.rule))}));
    expect(live.current().snapshot.proximityMove?.options.map(o=>o.rule)).toEqual(['Evasion Engrams']);
    const reply={type:'proposeShot',attacker:'2-1-0-0',target:'1-0-0-0',weapon:0};
    await liveBlocked(b,live,reply,/реакц|очеред|фаза|стрельб|действ/i);
    if(mode==='пропуск'){
      await liveOK(a,live,{type:'skipProximityMove',unit:'1-0'});
    }else{
      await liveOK(a,live,{type:'acceptProximityMove',unit:'1-0'});
      if(mode!=='из-за стены')await liveBlocked(a,live,{type:'finishProximityMove',unit:'1-0',moves:[{id:'1-0-0-0',position:{x:34,y:19}}]},/лимит|дальн|6|дистанц/i);
      const position=mode==='за стену'?{x:26.5,y:23}:mode==='из-за стены'?{x:27.3,y:19}:{x:26.5,y:18.5};
      await liveOK(a,live,{type:'finishProximityMove',unit:'1-0',moves:[{id:'1-0-0-0',position}]});
      expect(live.current().snapshot.models![0].position).toEqual(position);
    }
    expect(live.current().snapshot.shootingMoveChargeBlocked?.['1-0']).toBe(mode==='пропуск'?undefined:3);
    if(mode==='за стену'){
      expect(live.current().snapshot.proximityMove?.options.some(o=>o.rule==='Kroot Packmates')??false).toBe(false);
      await liveBlocked(b,live,reply,/реакц|очеред|фаза|стрельб|действ|видим/i);
      expect(live.current().snapshot.lastShot?.sequence).toBe(1);
    }else{
      expect(live.current().snapshot.proximityMove?.options.map(o=>o.rule)).toEqual(['Kroot Packmates']);
      await liveOK(b,live,{type:'acceptProximityMove',unit:'2-1'});
      await liveBlocked(b,live,{...reply,target:'1-1-0-0'},/только против отряда/i);
      await liveOK(b,live,reply);
      await liveOK(a,live,{type:'approve'});
      await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(2);
      expect(live.current().snapshot.lastShot?.declarations?.map(x=>x.targetId)).toEqual(['1-0']);
    }
    await liveOK(a,live,{type:'request'});
    const advance=live.current().snapshot.pending;
    if(advance?.type==='transition'&&advance.reaction===2)await liveOK(b,live,{type:'finishReaction'});
    const pending=live.current().snapshot.pending;
    if(pending?.type==='transition'&&!pending.approvals.includes(1))await liveOK(a,live,{type:'approve'});
    await liveOK(b,live,{type:'approve'});
    expect(live.current().snapshot.phase).toBe(3);
    const charge={type:'rollCharge',id:'1-0-0-0',targets:['2-0']};
    if(mode==='пропуск')await liveOK(a,live,charge);
    else await liveBlocked(a,live,charge,/после стрельбы запрещает чардж/i);
    observed=true;
  });
  expect(observed,'реальная атака закончилась промахом').toBe(true);
});

for(const mode of ['эскорт промахнулся','эскорт убил','Титус убил'] as const)
test('ЯРОСТЬ-V [04.03.05] Righteous Fury: '+mode,async({browser,baseURL})=>{
  const miss=mode==='эскорт промахнулся';
  const captainKills=mode==='Титус убил';
  const knife={...blade,attacks:miss?1:24,hit:miss?6:2,strength:miss?1:20,ap:-6};
  const ally=profile('Assault Intercessors',['ADEPTUS ASTARTES','INFANTRY'],{weapons:[knife]});
  const titus={...profile('Captain Titus',['ADEPTUS ASTARTES','INFANTRY','CHARACTER','CAPTAIN','TITUS'],
    {wounds:12,rules:['Leader','Righteous Fury (Once per battle, per army)'],weapons:[{...knife,name:'Titus chainsword'}]}),attachedTo:0};
  const foe=profile('Цель',['INFANTRY'],{wounds:miss?10:1,toughness:miss?9:3,save:6});
  const s=seed([ally,titus],[foe],[20,captainKills?20.4:16.7,21.4],{phase:4,active:2,fightMovement:{...fightSteps,phase:'1:2:4'},
    fighting:{phase:'1:2:4',used:['2-0']},scores:{1:cp(0),2:cp(0)}});
  if(captainKills)s.models![1].position!.y=20.25;
  s.models![1].wounds=1;
  const leader=s.models![1].id, body=s.models![0].id, enemy=s.models![2].id;
  let seen=false;
  for(let i=0;i<8&&!seen;i++)await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'useRighteousFury',id:leader});
    const attack={type:'proposeShot',mode:'melee',attacker:captainKills?leader:body,target:enemy,weapon:0};
    if(!captainKills)await liveBlocked(a,live,{...attack,attacker:leader},/зоны боя|зоне боя|доступ|достичь|сража/i);
    await liveOK(a,live,attack);
    expect(live.current().snapshot.models!.find(m=>m.id===leader)?.wounds).toBe(1);
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const x=live.current();
    const pool=x.snapshot.lastShot!.dicePools![0];
    if(miss&&pool.hit.successes?.some(Boolean))return;
    expect(x.snapshot.models!.find(m=>m.id===enemy)?.wounds).toBe(miss?10:0);
    const log=x.events.at(-1)?.label??'';
    expect(log).toMatch(captainKills?/Righteous Fury · D3: [1-3]\+[1-3]/:/Righteous Fury · D3: [1-3] ·/);
    expect(x.snapshot.models!.find(m=>m.id===leader)!.wounds).toBeGreaterThan(1);
    seen=true;
  });
  expect(seen).toBe(true);
});

test('КОНЕЦ-V [04.03.06,19.04] Guardian: живёт до конца всех профилей Exorcist, не до следующего стрелка',async({browser,baseURL})=>{
  const bolt={...auditCarbine,name:'Контрольный Heavy Bolter',hit:null,strength:20,attacks:50,ap:-2,damage:2,keywords:['Torrent']};
  const rocket={...bolt,name:'Контрольная Exorcist Rocket',attacks:12,ap:-6};
  const source=profile('Exorcist',['ADEPTA SORORITAS','VEHICLE'],{weapons:[rocket,bolt]});
  const guard=auditTyrantGuard, leader=auditTyrant();
  const s=seed([source,{...source,name:'Второй стрелок'}],[guard,leader],[15,16.4,24,27],
    {phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models![2].wounds=1;
  s.models![3].wounds=s.models![3].maxWounds=450;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const guardId=s.models![2].id, leaderId=s.models![3].id;
    await liveOK(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:guardId,weapon:0,
      additionalWeapons:[{attacker:'1-0-0-0',target:guardId,weapon:1}]});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const before=live.current().snapshot, report=before.lastShot!;
    expect(before.models!.find(m=>m.id===guardId)?.wounds).toBe(0);
    const [first,second]=report.dicePools!;
    expect(first.weapon).toBe(rocket.name);
    expect(first.damage.find(d=>d.id===guardId)?.lost).toBe(1);
    expect(second.weapon).toBe(bolt.name);
    expect(second.feelNoPain.some(d=>d.id===leaderId&&d.threshold===5)).toBe(true);
    // Distinct logged damage even when both FNP dice ignore the wounds.
    expect(second.damage.some(d=>d.id===leaderId&&d.rolled===2&&d.lost===0)).toBe(true);
    await liveOK(a,live,{type:'proposeShot',attacker:'1-1-0-0',target:leaderId,weapon:1});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(2);
    const next=live.current().snapshot.lastShot!.dicePools![0];
    expect(next.feelNoPain.filter(d=>d.id===leaderId)).toHaveLength(0);
    expect(next.damage.filter(d=>d.id===leaderId).every(d=>d.rolled===2&&d.lost===2)).toBe(true);
    expect(next.damage.some(d=>d.id===leaderId)).toBe(true);
  });
});

test('ПОРЯДОК-V [04.03.06] отмена всех заявленных атак не запускает Evasion Engrams',async({browser,baseURL})=>{
  const source=profile('Tomb Blades',['NECRONS','MOUNTED','FLY'],{rules:['Evasion Engrams'],weapons:[{...shooter,range:24}]});
  const sigil={...profile('Brotherhood Champion',['GREY KNIGHTS','INFANTRY','CHARACTER'],{wounds:80}),enhancements:['Sigil of Exigence']};
  const s=seed([source],[sigil],[13,24],{phase:2,rosterDetachments:{2:['Sanctic Spearhead']},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'resolveSigilOfExigence',id:'2-0-0-0',placements:[{id:'2-0-0-0',position:{x:40,y:19}}]});
    await liveOK(a,live,{type:'resolveSigilRetarget',targets:[]});
    const end=live.current().snapshot;
    expect(end.pending).toBeNull();
    expect(end.lastShot).toBeUndefined();
    expect(end.proximityMove?.options.some(o=>o.rule==='Evasion Engrams')).toBeFalsy();
    expect(end.lastRangedAttackTurn?.['1-0']).toBeUndefined();
  });
});

for(const mode of ['все Extra и одна обычная','только Extra','второй боец'] as const)
test('ЛИШНИЕ-W [24.11,24.11.01] '+mode,async({browser,baseURL})=>{
  // Hellflayer examples: physical base and optional ordinary profile simplified for isolation.
  const extra=[
    {...blade,name:'Lashes of torment - Melee',attacks:3,hit:4,keywords:['Extra Attacks']},
    {...blade,name:'Seeker tongues',attacks:4,hit:4,keywords:['Extra Attacks','Lethal Hits']},
  ];
  const ordinary=[{...blade,name:'Flensing blades',attacks:5},{...blade,name:'Контрольный альтернативный клинок',attacks:6}];
  const main=profile('Hellflayer',['CHAOS','VEHICLE'],{weapons:[...ordinary,...extra]});
  const s=seed(mode==='второй боец'?[{name:'Контрольная группа',models:[
    ...main.models,...profile('Сосед',['CHAOS','VEHICLE'],{weapons:[{...blade,name:'Контрольный профиль соседа',attacks:7,strength:5}]}).models]}]:[main],
    [profile('Защищённая цель',['VEHICLE'],{wounds:150,toughness:8})],
    mode==='второй боец'?[20,20.2,21.5]:[20,21.5],{phase:4,fightMovement:fightSteps,scores:{1:cp(0),2:cp(0)}});
  if(mode==='второй боец')s.models![1].position!.y=20.2;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const fight={type:'proposeShot',mode:'melee',attacker:'1-0-0-0',target:'2-0-0-0',weapon:mode==='только Extra'?2:0};
    if(mode==='все Extra и одна обычная')await liveBlocked(a,live,{...fight,additionalWeapons:[{attacker:'1-0-0-0',weapon:1}]},/по одному профилю/i);
    await liveOK(a,live,{...fight,...(mode==='второй боец'?{additionalWeapons:[{attacker:'1-0-1-0',weapon:0}]}:{})});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pools=Object.fromEntries(live.current().snapshot.lastShot!.dicePools!.map(p=>[p.weapon,p.attackCounts]));
    expect(pools).toEqual({
      ...(mode!=='только Extra'?{'Flensing blades':[5]}:{}),
      'Lashes of torment - Melee':[3],'Seeker tongues':[4],
      ...(mode==='второй боец'?{'Контрольный профиль соседа':[7]}:{}),
    });
  });
});

for(const mode of ['аура 1','профиль 2','вне ауры 2'] as const)
test('ДУБЛЬ-W [24.02] War Dog Moirax и Offerings: '+mode,async({browser,baseURL})=>{
  const lock={...auditCarbine,name:'Lightning lock',range:36,attacks:30,hit:3,strength:8,ap:0,keywords:['Sustained Hits 2']};
  const hound=profile('War Dog Moirax',['CHAOS KNIGHTS','CHAOS','VEHICLE','WALKER','WAR DOG','MOIRAX'],{weapons:[lock]});
  const bearer=profile('Chaos Cerastus Knight Castigator',['CHAOS KNIGHTS','CHAOS','VEHICLE','WALKER','TITANIC'],{rules:['Offerings for the Dark Gods']});
  const target=profile('Защищённая цель',['INFANTRY'],{wounds:150,toughness:5});
  const s=seed([hound,bearer],[target],[16,mode==='вне ауры 2'?6:13,29],{phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=22;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const attack=auditShotW(0);
    if(mode==='вне ауры 2')
      await liveBlocked(a,live,{...attack,duplicateWeaponChoice:{sustained:1}},/недоступ.*Sustained/i);
    if(mode==='аура 1'){
      await drag(a,'1-0-0-0',29);
      const add=a.getByRole('button',{name:'Добавить в атаку',exact:true});
      if(await add.isVisible()){
        const gun=a.getByRole('checkbox',{name:/Lightning lock/});
        if(!await gun.isChecked())await gun.check();
        await add.click();
      }
      await a.getByRole('button',{name:'Выбрать способности и рассчитать',exact:true}).click();
      await a.getByLabel('Sustained Hits',{exact:true}).selectOption('1');
      await a.getByRole('button',{name:'Предложить стрельбу',exact:true}).click();
      await expect.poll(()=>live.current().snapshot.pending?.type).toBe('shot');
      const pending=live.current().snapshot.pending;
      expect(pending?.type==='shot'&&pending.duplicateWeaponChoice?.sustained).toBe(1);
    }else await liveOK(a,live,{...attack,...(mode==='вне ауры 2'?{}:{duplicateWeaponChoice:{sustained:2}})});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    const criticals=pool.resolvedHits.filter(v=>v===6).length;
    expect(criticals).toBeGreaterThan(0);
    expect(pool.extraHits).toBe(criticals*(mode==='аура 1'?1:2));
  });
});

for(const [choice,keywords,value] of [
  ['anti-infantry 5+',['INFANTRY','DAEMON'],5],
  ['anti-daemon 4+',['INFANTRY','DAEMON'],4],
  ['anti-daemon 4+',['INFANTRY'],6],
  [null,['INFANTRY'],5],
] as const)
test('ДУБЛЬ-W [24.02] Psychic Blast: '+(choice??'автовыбор')+' '+keywords.join('/'),async({browser,baseURL})=>{
  const blast={...auditCarbine,name:'Psychic Blast',attacks:20,hit:3,strength:1,keywords:['Psychic','Devastating Wounds','Anti-infantry 5+','Anti-daemon 4+']};
  const source=profile('Inquisitor Coteaz',['AGENTS OF THE IMPERIUM','INFANTRY','CHARACTER'],{weapons:[blast]});
  const s=seed([source],[profile('Защищённая цель',[...keywords],{wounds:200,toughness:10,save:2})],[16,25],
    {phase:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(choice==='anti-infantry 5+')
      await liveBlocked(a,live,{...auditShotW(0),duplicateWeaponChoice:{anti:'anti-daemon 2+'}},/недоступ.*Anti/i);
    await liveOK(a,live,{...auditShotW(0),...(choice?{duplicateWeaponChoice:{anti:choice}}:{})});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.wound.critical).toBe(value);
    expect(pool.wound.successes).toEqual(pool.wound.rolls.map(v=>v>=value));
  });
});

test('ДУБЛЬ-W [24.02] два Lightning lock по одной цели сохраняют свой выбор',async({browser,baseURL})=>{
  const lock={...auditCarbine,name:'Lightning lock',count:2,range:36,attacks:30,hit:3,strength:8,ap:0,keywords:['Sustained Hits 2']};
  const hound=profile('War Dog Moirax',['CHAOS KNIGHTS','CHAOS','VEHICLE','WALKER','WAR DOG','MOIRAX'],{weapons:[lock]});
  const bearer=profile('Chaos Cerastus Knight Castigator',['CHAOS KNIGHTS','CHAOS','VEHICLE','WALKER','TITANIC'],{rules:['Offerings for the Dark Gods']});
  const s=seed([hound,bearer],[profile('Защищённая цель',['INFANTRY'],{wounds:250})],[16,12,29],{phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=22;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const attack={...auditShotW(0),weaponCount:1,duplicateWeaponChoice:{sustained:1}};
    const second={attacker:'1-0-0-0',target:'2-0-0-0',weapon:0,weaponCount:1,duplicateWeaponChoice:{sustained:2}};
    await liveBlocked(a,live,{...attack,weaponCount:2,additionalWeapons:[second]},/экземпляр/i);
    await liveOK(a,live,{...attack,additionalWeapons:[second]});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    const pools=live.current().snapshot.lastShot!.dicePools!;
    expect(pools).toHaveLength(2);
    expect(pools.map((pool,index)=>pool.extraHits===pool.resolvedHits.filter(v=>v===6).length*(index+1))).toEqual([true,true]);
    expect(pools.map(pool=>pool.attackCounts)).toEqual([[30],[30]]);
  });
});

for(const fires of [false,true])test('ВЫБОР-W [04.01.05] выбран стрелять: '+(fires?'затем реальная атака':'затем без атаки'),async({browser,baseURL})=>{
  const source=profile('Hearthkyn Warriors',['LEAGUES OF VOTANN','INFANTRY'],{weapons:[shooter]});
  const s=seed([source],[profile('Цель',['INFANTRY'],{wounds:40})],[16,24],
    {phase:2,armyFactions:{1:'Leagues of Votann'},rosterDetachments:{1:['Persecution Prospect']},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'selectShootingUnit',id:'1-0-0-0'});
    expect(live.current().snapshot.shootingSelection?.unit).toBe('1-0');
    expect(live.current().snapshot.lastShot).toBeUndefined();
    expect(live.current().snapshot.lastRangedAttackTurn?.['1-0']).toBeUndefined();
    if(!fires){
      await liveOK(a,live,{type:'selectShootingUnit',id:'1-0-0-0',finish:true});
      expect(live.current().snapshot.shootingSelection).toBeUndefined();
      expect(live.current().snapshot.lastShot).toBeUndefined();
      expect(live.current().snapshot.lastRangedAttackTurn?.['1-0']).toBeUndefined();
    }else{
      await liveOK(a,live,auditShotW(0));
      await liveOK(b,live,{type:'approve'});
      await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
      expect(live.current().snapshot.lastRangedAttackTurn?.['1-0']).toBe(3);
    }
  });
});

test('ГИБЕЛЬ-W [24.08] сначала аварийная высадка, потом отдельные D3 в пределах 6″',async({browser,baseURL})=>{
  test.setTimeout(175000);
  const gun={...shooter,name:'Контроль транспортного урона',range:40,hit:null,attacks:12,strength:20,ap:-6,damage:4,keywords:['Torrent']};
  const tank=profile('Контрольный транспорт',['VEHICLE','TRANSPORT'],{wounds:2,save:6,rules:['Deadly Demise D3'],
    transport:{capacity:6,accepts:['INFANTRY']}});
  const cargo=profile('Пассажир',['INFANTRY'],{wounds:20});
  const enemy=profile('Вражеский отряд в 6″',['INFANTRY'],{wounds:15});
  const far=profile('Вне 6″',['INFANTRY'],{wounds:15});
  const s=seed([profile('Стрелок',['INFANTRY'],{weapons:[gun]}),enemy,far],[tank,cargo],[8,14,27.1,20,0],
    {phase:2,scores:{1:cp(0),2:cp(0)},setup:{sideWinner:1,defender:1,ready:[1,2],formations:{
      1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[{unit:1,transport:'2-0-0-0'}]}
    }}});
  s.models![0].position!.y=25;
  s.models![4].position=null;
  let success=false, failure=false;
  for(let i=0;i<28&&!(success&&failure);i++)await room(browser,baseURL!,s,async(a,b,live)=>{
    await expectShotE(a,b,live,auditShotW(0));
    expect(live.current().snapshot.models!.find(m=>m.id==='2-0-0-0')?.wounds).toBe(0);
    await liveBlocked(b,live,{type:'resolveDeadlyDemise',id:'2-0-0-0'},/сначала.*аварийную высадку/i);
    await liveOK(b,live,{type:'rollEmergencyDisembark',id:'2-1-0-0'});
    await liveBlocked(b,live,{type:'resolveDeadlyDemise',id:'2-0-0-0'},/сначала.*аварийную высадку/i);
    await liveOK(b,live,{type:'arriveUnit',id:'2-1-0-0',placements:[{id:'2-1-0-0',position:{x:21.5,y:19}}]});
    let after=live.current().snapshot;
    expect(after.models!.find(m=>m.id==='2-1-0-0')?.position?.x).toBe(21.5);
    const hp=after.models!.find(m=>m.id==='2-1-0-0')!.wounds;
    await liveOK(b,live,{type:'resolveDeadlyDemise',id:'2-0-0-0'});
    after=live.current().snapshot;
    const report=live.current().events.at(-1)?.label??'';
    const die=Number(/D6: ([1-6])/.exec(report)?.[1]);
    expect(die).toBeGreaterThanOrEqual(1);
    const wounds=(id:string)=>after.models!.find(m=>m.id===id)!.wounds;
    if(die===6){
      for(const [id,previous] of [['1-1-0-0',15],['2-1-0-0',hp]] as const){
        const lost=previous-wounds(id);
        expect(lost).toBeGreaterThanOrEqual(1);
        expect(lost).toBeLessThanOrEqual(3);
        expect(report).toContain(id.slice(0,3)+': '+lost+' (D3: '+lost+')');
      }
      success=true;
    }else{
      expect(wounds('1-1-0-0')).toBe(15);
      expect(wounds('2-1-0-0')).toBe(hp);
      failure=true;
    }
    expect(wounds('1-2-0-0')).toBe(15);
  });
  expect({success,failure}).toEqual({success:true,failure:true});
});

const auditLictor=(rule='Lone Operative')=>profile('Lictor',['TYRANIDS','INFANTRY'],{rules:[rule],wounds:50});
const auditExorcist=profile('Exorcist',['ADEPTA SORORITAS','VEHICLE'],{weapons:[
  {...auditIndirectGun,name:'Exorcist missile launcher',attacks:'D6+2',strength:10,ap:-3,damage:'D6'},
  {...auditDirectGun,name:'Heavy bolter',attacks:3,strength:5,ap:-1,damage:2,keywords:['Sustained Hits 1']}]});
const loneWall={...plain,terrain:[{name:'Стена',category:'dense' as const,height:8,polygon:rect(20.5,17,.4,4),platforms:[]}]};
for(const [range,distance,wall,indirect,allowed] of [
  [12,11.95,false,false,true],[12,12,false,false,true],[12,12.05,false,false,false],
  [12,12,true,false,false],[12,12,true,true,true],[12,12.05,true,true,false],
  [9,9,false,true,true],[9,9.05,false,true,false],
] as const)test('ОДИНОЧКА-T [24.24] '+range+'/'+distance+' '+(wall?'стена':'открыто')+' '+(indirect?'Indirect':'прямой'),async({browser,baseURL})=>{
  const s=seed([auditExorcist,...(wall?[auditIndirectObserver]:[])],[auditLictor(range===12?'Lone Operative':'Lone Operative 9″')],
      wall?[13,24,14+distance]:[13,14+distance],{phase:2,layout:wall?loneWall:plain});
  if(wall)s.models![1].position!.y=24;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const shot={...auditShotW(indirect?0:1),...(indirect?{indirect:true,...(wall?{spotter:'1-1-0-0'}:{})}:{})};
    if(!allowed) await liveBlocked(a,live,shot,/Lone Operative|видимости/i);
    else {
      await liveOK(a,live,shot);
      await liveOK(b,live,{type:'approve'});
      await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    }
  });
});

for(const distance of [12,12.05])test('ОДИНОЧКА-T [24.24] Observer и реальная видимость '+distance,async({browser,baseURL})=>{
  const observer=profile('Pathfinder Team',["T’AU EMPIRE",'INFANTRY'],{rules:['For the Greater Good'],weapons:[shooter]});
  const s=seed([observer],[auditLictor()],[13,14+distance],{phase:2,phaseOpening:'1:1:2'});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'setTauObserver',id:'1-0-0-0',observe:true});
    const mark={type:'markTauSpotted',id:'1-0-0-0',target:'2-0',visible:true};
    if(distance>12)await liveBlocked(a,live,mark,/видим|Observer/);
    else {
      await liveOK(a,live,mark);
      expect(live.current().snapshot.tauGuidance?.spots['2-0'].observer).toBe('1-0');
    }
  });
});

for(const attached of ['mixed','all','after'] as const)test('ОДИНОЧКА-T [24.24.01] присоединённый персонаж '+attached,async({browser,baseURL})=>{
  const guard=profile('Assault Intercessors with Jump Packs',['ADEPTUS ASTARTES','INFANTRY','FLY'],
    {rules:attached==='all'?['Lone Operative 15″']:[]});
  const shrike=profile('Kayvaan Shrike',['ADEPTUS ASTARTES','INFANTRY','FLY','CHARACTER'],{rules:['Lone Operative','Stealth']}).models[0];
  const unit={...guard,models:[guard.models[0],{...shrike,sourceUnit:'Kayvaan Shrike'}]};
  const s=seed([auditExorcist],[unit],[13,27,28],{phase:2});
  if(attached==='after')s.models![1].wounds=0;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const shot={...auditShotW(0,attached==='after'?'2-0-1-0':'2-0-0-0'),indirect:true};
    if(attached==='after')await liveBlocked(a,live,shot,/Lone Operative/);
    else await liveOK(a,live,shot);
  });
});

const warShaper=profile('Kroot War Shaper',["T’AU EMPIRE",'KROOT','CHARACTER','INFANTRY'],{rules:['Infiltrators','Scouts 7″']});
function krootBodyguard(kind:'Carnivores'|'Farstalkers'){
  const entry=profile('Kroot '+kind,["T’AU EMPIRE",'KROOT','INFANTRY'],{rules:kind==='Carnivores'?['Scouts 7″']:['Infiltrators']});
  return {...entry,models:[entry.models[0],{...warShaper.models[0],sourceUnit:'Kroot War Shaper'}]};
}
const auditZones={...plain,zones:{defender:rect(0,0,12,44),attacker:rect(48,0,12,44)}};
for(const [kind,barrier] of [
  ['shaper','zone'],['shaper','enemy'],['Carnivores','zone'],['Farstalkers','zone']
] as const)test('РАЗВЕДКА-T [24.20] '+kind+' / '+barrier,async({browser,baseURL})=>{
  const unit=kind==='shaper'?warShaper:krootBodyguard(kind);
  const s=seed([unit],[foe],kind==='shaper'?[0,barrier==='enemy'?34:51]:[0,0,51],{layout:auditZones,firstPlayer:undefined,phase:0,
    setup:{sideWinner:1,defender:1,ready:[],deployment:{next:1,completed:['2-0'],skip:[]}} as Snapshot['setup']});
  for(const m of s.models!)if(m.owner===1)m.position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const place=(x:number,id='1-0-0-0')=>({type:'placeModel',id,position:{x,y:19}});
    const limit=barrier==='enemy'?25:39.5;
    if(kind==='Carnivores'){
      await liveBlocked(a,live,place(limit-.05),/Infiltrators/);
      await liveOK(a,live,place(10));
      await liveOK(a,live,{...place(10,'1-0-1-0'),position:{x:10,y:20.25}});
    }else{
      await liveBlocked(a,live,place(limit+.05),/8″/);
      await liveBlocked(a,live,place(limit),/8″/);
      await liveOK(a,live,place(limit-.05));
      if(kind==='Farstalkers')await liveOK(a,live,{...place(limit-.05,'1-0-1-0'),position:{x:limit-.05,y:20.25}});
    }
    await liveOK(a,live,{type:'completeDeployment',id:'1-0-0-0'});
    expect(live.current().snapshot.setup?.deployment?.completed).toContain('1-0');
  });
});

for(const [kind,x,allowed] of [
 ['shaper',12.1,false],['shaper',11.6,false],['shaper',11.49,true],['Carnivores',10,true],['Farstalkers',10,false]
] as const)test('РАЗВЕДКА-T [24.31,24.32] Scouts старт '+kind+' '+x,async({browser,baseURL})=>{
  const group=kind!=='shaper';
  const s=seed([group?krootBodyguard(kind):warShaper],[foe],group?[x,x,42]:[x,42],
    {layout:auditZones,setup:{sideWinner:1,defender:1,ready:[1,2]},preBattle:{next:1,passes:0}});
  if(group)s.models![1].position!.y=20.3;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const move={type:'scoutMove',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:x+3,y:19}},...(group?[{id:'1-0-1-0',position:{x:x+3,y:20.3}}]:[])]};
    if(!allowed)await liveBlocked(a,live,move,/Scouts/);
    else {
      await liveOK(a,live,move);
      expect(live.current().snapshot.models![0].position!.x).toBe(x+3);
      expect(live.current().snapshot.preBattle?.scouted).toEqual(['1-0']);
    }
  });
});

for(const swap of [false,true])test('ОДИНОЧКА-T [24.24] два миномёта: '+(swap?'второй':'первый')+' внутри, другой снаружи',async({browser,baseURL})=>{
  const mortar=profile('Cadian Heavy Weapons Squad',['ASTRA MILITARUM','INFANTRY'],{count:2,weapons:[
    {...auditIndirectGun,name:'Mortar',attacks:'D6',range:48}]});
  // Place the two bases on opposite sides of the Lictor; each measurement remains horizontal.
  const s=seed([mortar],[auditLictor()],swap?[12.95,38.95,26]:[13.05,39.05,26],{phase:2});
  const inside=swap?'1-0-0-1':'1-0-0-0', outside=swap?'1-0-0-0':'1-0-0-1';
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,{...auditShotW(0,'2-0-0-0',outside),indirect:true},/Lone Operative/);
    await liveBlocked(a,live,{...auditShotW(0,'2-0-0-0',inside),indirect:true,
      additionalWeapons:[{attacker:outside,target:'2-0-0-0',weapon:0,indirect:true}]},/Lone Operative/);
    await liveOK(a,live,{...auditShotW(0,'2-0-0-0',inside),indirect:true});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    expect(live.current().snapshot.lastShot?.dicePools?.flatMap(pool=>pool.attackCounts)).toHaveLength(1);
  });
});

test('ПРОРЫВ-T [12.04,12.06] после гибели общей цели второй отряд сохраняет право на Overrun',async({browser,baseURL})=>{
  const greatBlade={...blade,name:'Контрольный клинок',attacks:45,hit:2,strength:20,ap:-5,damage:2};
  const strike=profile('Первый отряд',['INFANTRY'],{weapons:[greatBlade],rules:['Fights First']});
  const s=seed([strike,fighter('Второй отряд')],[profile('Общая цель',['INFANTRY'],{wounds:1}),fighter('Другая цель')],
    [20,23.8,21.9,28],{phase:4,scores:{1:cp(0),2:cp(0)}});
  const melee=(attacker:string,target:string)=>({type:'proposeShot',mode:'melee',attacker,target,weapon:0});
  const overrun=(x:number)=>({type:'reformUnit',fightMove:'overrun',id:'1-1-0-0',pileInTargets:['2-1'],
    moves:[{id:'1-1-0-0',position:{x,y:19}}]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'passFightMovement',step:'pileIn'});
    await liveOK(b,live,{type:'passFightMovement',step:'pileIn'});
    expect(live.current().snapshot.fightMovement?.initialEngagement).toContain('1-1');
    await liveBlocked(a,live,overrun(26.3),/не может|перемещение/i);
    await liveOK(a,live,melee('1-0-0-0','2-0-0-0'));
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.models!.find(m=>m.id==='2-0-0-0')?.wounds).toBe(0);
    await clearAttackResults(a,b);
    await liveBlocked(a,live,overrun(27),/3|лимит|дистанц/i);
    await liveOK(a,live,overrun(26.3));
    expect(live.current().snapshot.fightMovement?.overrun).toContain('1-1');
    await liveBlocked(a,live,overrun(26.8),/не может/i);
    await liveOK(a,live,melee('1-1-0-0','2-1-0-0'));
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.fighting?.used).toContain('1-1');
  });
});

test('ПРОРЫВ-T [12.06] новое вовлечение после вражеской консолидации даёт дополнительное сближение',async({browser,baseURL})=>{
  const s=seed([fighter('Использованный'),fighter('Вне боя на старте')],[fighter('Консолидирующий')],[30,29.5,27],
    {phase:4,fightMovement:{...fightSteps,initialEngagement:['1-0','2-0']},
      fighting:{phase:'1:1:4',eligible:['1-0','2-0'],used:['1-0','2-0']}});
  s.models![1].position!.y=21.4;
  const melee={type:'proposeShot',mode:'melee',attacker:'1-1-0-0',target:'2-0-0-0',weapon:0};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,melee,/сначала|движен|сближ|очередь|консолидац/i);
    await liveOK(a,live,{type:'passFightMovement',step:'consolidate'});
    await liveOK(b,live,{type:'reformUnit',fightMove:'consolidate',id:'2-0-0-0',pileInTargets:['1-0'],
      moves:[{id:'2-0-0-0',position:{x:29,y:19}}]});
    await liveOK(b,live,{type:'passFightMovement',step:'consolidate'});
    await liveOK(a,live,{type:'reformUnit',fightMove:'overrun',id:'1-1-0-0',pileInTargets:['2-0'],
      moves:[{id:'1-1-0-0',position:{x:29,y:20}}]});
    await liveOK(a,live,melee);
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.fighting?.used).toContain('1-1');
  });
});

const auditMissile={...shooter,name:'Seeker missile',count:2,range:48,attacks:1,hit:4,strength:14,ap:-3,damage:'D6+1',keywords:['One Shot']};
const auditDevilfish=profile('Devilfish',["T’AU EMPIRE",'VEHICLE','TRANSPORT'],{wounds:13,weapons:[auditMissile]});
const auditResilient=profile('Тестовая цель',['VEHICLE'],{wounds:100,save:6,toughness:12});
async function advanceAuditPhase(a:Page,b:Page,live:Awaited<ReturnType<typeof connect>>){
  const first=live.current().snapshot.active===1?a:b;
  const second=first===a?b:a;
  if(!live.current().snapshot.pending)await liveOK(first,live,{type:'request'});
  if(live.current().snapshot.commandBattleShockStep){
    const shock=first.getByRole('dialog',{name:'Проверка Battle-shock',exact:true});
    if(await shock.isVisible()){
      await shock.getByRole('button',{name:'Бросить 2D6',exact:true}).click();
      for(const page of [first,second])await page.getByRole('dialog',{name:'Результат Battle-shock',exact:true})
        .getByRole('button',{name:'Продолжить',exact:true}).click();
      await liveOK(first,live,{type:'request'});
    }
  }
  const ambush=live.current().snapshot.cultAmbush;
  if(ambush?.ingress&&live.current().snapshot.pending?.type==='transition'){
    for(const [marker,entry] of Object.entries(ambush.markers))
      if(entry.owner===ambush.ingress)await liveOK(ambush.ingress===1?a:b,live,{type:'skipCultAmbushIngress',marker});
  }
  for(const [index,page] of [a,b].entries()){
    const pending=live.current().snapshot.pending;
    if(pending?.type==='transition'&&!pending.approvals.includes((index+1) as Seat))
      await liveOK(page,live,{type:'approve'});
  }
}
for(const firstCount of [1,2])test('БОЕЗАПАС-U [24.26.01] Devilfish: сначала '+firstCount+' из двух ракет',async({browser,baseURL})=>{
  test.setTimeout(90000);
  const s=seed([auditDevilfish,auditDevilfish],[auditResilient],[13,13,25],{phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=23;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,{...auditShotW(0),weaponCount:3},/экземпляр|One Shot/i);
    if(firstCount===1){
      await drag(a,'1-0-0-0',25);
      const add=a.getByRole('button',{name:'Добавить в атаку',exact:true});
      if(await add.isVisible()){
        const gun=a.getByRole('checkbox',{name:/Seeker missile/});
        if(!await gun.isChecked())await gun.check();
        await add.click();
      }
      await a.getByRole('button',{name:'Настройки атаки',exact:true}).click();
      await a.getByLabel(/Экземпляров · Seeker missile/).fill('1');
      await a.getByRole('button',{name:'Предложить стрельбу',exact:true}).click();
      await expect.poll(()=>live.current().snapshot.pending?.type).toBe('shot');
    }else await liveOK(a,live,{...auditShotW(0),weaponCount:firstCount});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.attackCounts).toEqual(Array(firstCount).fill(1));
    await clearAttackResults(a,b);
    for(let i=0;i<10 && !(live.current().snapshot.round===2&&live.current().snapshot.active===1&&live.current().snapshot.phase===2);i++){
      await advanceAuditPhase(a,b,live);
    }
    expect([live.current().snapshot.round,live.current().snapshot.active,live.current().snapshot.phase]).toEqual([2,1,2]);
    await liveBlocked(a,live,{...auditShotW(0),weaponCount:2},/экземпляр|One Shot/i);
    if(firstCount===1){
      await liveOK(a,live,{...auditShotW(0),weaponCount:1});
      await liveOK(b,live,{type:'approve'});
      await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.attackCounts).toEqual([1]);
      await clearAttackResults(a,b);
    }else await liveBlocked(a,live,{...auditShotW(0),weaponCount:1},/экземпляр|One Shot/i);
    await liveOK(a,live,{...auditShotW(0,'2-0-0-0','1-1-0-0'),weaponCount:2});
  });
});

const auditMagaera=profile('Questoris Knight Magaera',['IMPERIAL KNIGHTS','VEHICLE','KNIGHT','TITANIC','WALKER'],{
  wounds:26,oc:10,leadership:2,rules:['Damaged 9','Repair Auto-simulacra'],weapons:[
    {...shooter,name:'Lightning cannon',range:36,attacks:42,hit:3,strength:9,ap:-2,damage:3,keywords:['Sustained Hits 1']}]});
for(const [w,heal,defence] of [[9,false,false],[10,false,false],[9,true,false],[9,false,true]] as const)
test('ПОВРЕЖДЕНИЕ-U [24.39] Magaera '+JSON.stringify({w,heal,defence}),async({browser,baseURL})=>{
  const target=profile('Termagants',['TYRANIDS','INFANTRY','BATTLELINE','ENDLESS MULTITUDE'],{wounds:200,oc:7});
  const s=seed([auditMagaera],[target],[18,23],{phase:heal?0:2,scores:{1:cp(0),2:cp(defence?1:0)},
    rosterDetachments:{2:['Unending Swarm']},
    layout:{...plain,objectives:[{name:'Средняя цель',marker:{x:20.5,y:19}}],terrainAreas:defence?[rect(22,17,2,4)]:[]}});
  s.models![0].wounds=w;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(heal){
      await liveOK(a,live,{type:'request'});
      // Ld 2 passes automatically in the real browser; no second roll request.
      await expect.poll(()=>live.current().snapshot.battleShockResults?.[0]?.passed).toBe(true);
      await liveOK(a,live,{type:'request'});
      await liveOK(a,live,{type:'approve'});
      await liveOK(b,live,{type:'approve'});
      await expect.poll(()=>live.current().snapshot.models![0].wounds).toBeGreaterThan(9);
      await advanceAuditPhase(a,b,live);
    }
    const status=a.getByText(/Средняя цель · текущий OC/).first();
    await expect(status).toContainText(w===9&&!heal?'5 : 7':'10 : 7');
    await liveOK(a,live,auditShotW(0));
    if(defence)await liveOK(b,live,{type:'useRosterStratagem',rule:'Teeming Masses',units:['2-0']});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(defence?5:w===9&&!heal?4:3);
    const hit=live.current().snapshot.lastShot!.dicePools![0].hit;
    const threshold=hit.threshold;
    if(threshold===undefined)throw new Error('Отсутствует порог попадания');
    expect(hit.successes).toEqual(hit.rolls.map(d=>d>=threshold));
    console.log('DAMAGED-U',JSON.stringify({w,heal,defence,threshold:hit.threshold,ocStatus:await status.textContent({timeout:300}).catch(()=>null)}));
  });
});

const acolyteAudit=(name:string,withCharges=false,icon=false)=>profile(name,['GENESTEALER CULTS','INFANTRY','BATTLELINE','ACOLYTE HYBRIDS'],{
  wounds:1,leadership:7,...(icon?{rules:['Cult Icon']}:{}),...(withCharges?{weapons:[
    {...shooter,name:'Demolition charges',range:8,attacks:1,hit:5,strength:9,ap:-2,damage:2,
      keywords:['One Shot','Blast','Hazardous','Assault']}] }:{})}).models[0];
const auditAcolytes={name:'Acolyte Hybrids with Hand Flamers',models:[
  acolyteAudit('Первый сапёр',true),acolyteAudit('Второй сапёр',true),acolyteAudit('Знаменосец',false,true),
  acolyteAudit('Аколит'),acolyteAudit('Боец')]};

test('БОЕЗАПАС-U [24.26] Cult Icon возвращает обе модели, но не потраченный заряд',async({browser,baseURL})=>{
  const s=seed([auditAcolytes],[auditResilient],[20,20,20,20,20,27],{phase:0,round:2,
    layout:{...plain,objectives:[{name:'Цель культа',marker:{x:20,y:19}}]},spentWeapons:['1-0-0-0:0'],scores:{1:cp(0),2:cp(0)}});
  s.models![2].position={x:20,y:19};s.models![3].position={x:20,y:17.75};s.models![4].position={x:20,y:20.25};
  for(const m of s.models!.slice(0,2)){m.wounds=0;m.position=null;}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'restoreDestroyedModels',rule:'Cult Icon',id:'1-0-2-0',target:'1-0'});
    expect(live.current().snapshot.reanimation?.queue[0]?.remaining).toBe(3);
    for(const [id,y] of [['1-0-0-0',18.4],['1-0-1-0',19.6]] as const)
      await liveOK(a,live,{type:'resolveReanimation',unit:'1-0',target:id,position:{x:21.4,y}});
    expect(live.current().snapshot.models!.slice(0,2).map(m=>[m.id,m.wounds])).toEqual([['1-0-0-0',1],['1-0-1-0',1]]);
    await advanceAuditPhase(a,b,live); await advanceAuditPhase(a,b,live);
    await liveBlocked(a,live,auditShotW(0),/One Shot/);
    await liveOK(a,live,auditShotW(0,'2-0-0-0','1-0-1-0'));
  });
});

test('БОЕЗАПАС-U [24.26] Cult Ambush создаёт новые боеприпасы у нового отряда',async({browser,baseURL})=>{
  const s=seed([auditAcolytes],[auditResilient],[20,20,20,20,20,31],{phase:1,round:2,active:2,spentWeapons:['1-0-0-0:0','1-0-1-0:0'],
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}}},
    layout:auditZones,cultAmbush:{points:{1:2},offers:[{owner:1,unit:'1-0',cost:2}],markers:{},units:{}},scores:{1:cp(0),2:cp(0)}});
  for(const m of s.models!.slice(0,5)){m.wounds=0;m.position=null;}
  s.models![5].position!.y=12;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'resolveCultAmbush',unit:'1-0',use:true,marker:{x:13,y:19}});
    const replacement=Object.keys(live.current().snapshot.cultAmbush!.units)[0];
    expect(replacement).not.toBe('1-0');expect(live.current().snapshot.cultAmbush?.points[1]).toBe(0);
    const ids=live.current().snapshot.models!.filter(m=>m.id.startsWith(replacement+'-')).map(m=>m.id);
    expect(ids).toHaveLength(5);
    for(let i=0;i<7&&!(live.current().snapshot.round===3&&live.current().snapshot.active===1&&live.current().snapshot.phase===1);i++)
      await advanceAuditPhase(a,b,live);
    expect([live.current().snapshot.round,live.current().snapshot.active,live.current().snapshot.phase]).toEqual([3,1,1]);
    // Own round-three Strategic Reserves entry starts beyond 8″. Walk one model
    // into firing range in the following Movement phase, not the arrival phase.
    await liveOK(a,live,{type:'arriveUnit',id:ids[0],placements:ids.map((id,i)=>({id,position:{x:25.2-i*1.3,y:4.8}}))});
    expect(live.current().snapshot.models!.filter(m=>ids.includes(m.id)&&m.position)).toHaveLength(5);
    expect(live.current().snapshot.spentWeapons?.filter(key=>key.startsWith(replacement+'-'))).toEqual([]);
    for(let i=0;i<14&&!(live.current().snapshot.round===4&&live.current().snapshot.active===1&&live.current().snapshot.phase===1);i++)
      await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.round).toBe(4);
    expect(live.current().snapshot.active).toBe(1);
    expect(live.current().snapshot.phase).toBe(1);
    await liveOK(a,live,{type:'reformUnit',id:ids[0],moves:ids.map((id,i)=>({id,position:{x:26.2-i*1.3,y:9.8}}))});
    await advanceAuditPhase(a,b,live);
    await liveOK(a,live,{...auditShotW(0,'2-0-0-0',ids[0]),additionalWeapons:[{attacker:ids[1],weapon:0}]});
  });
});

const auditZoan=profile('Zoanthropes',['TYRANIDS','INFANTRY','PSYKER'],{wounds:12,weapons:[
  {...shooter,name:'Warp Blast – focused witchfire',range:24,attacks:36,hit:3,strength:12,ap:-3,damage:'D6+1',keywords:['Psychic']}]});
for(const [choice,threshold] of [
  [{},4],[{skill:['Cover']},3],[{hit:['Teeming Masses']},3],
  [{skill:['Cover'],hit:['Teeming Masses']},2],
  [{allSkill:true,allHit:true},3],
  [{hit:['Node Lash']},5],
] as const)test('ПСАЙКЕР-U [24.29] Zoanthrope '+JSON.stringify(choice)+' → '+threshold,async({browser,baseURL})=>{
  const neuro=profile('Neurotyrant',['TYRANIDS','PSYKER','CHARACTER','MONSTER'],{rules:['Node Lash'],sourceUnit:'Neurotyrant'}).models[0];
  const term=profile('Termagants',['TYRANIDS','INFANTRY','BATTLELINE','ENDLESS MULTITUDE'],{wounds:180});
  const state=seed([{...auditZoan,models:[auditZoan.models[0],neuro]}],[term],[18,17,27],{phase:2,
    rosterDetachments:{2:['Unending Swarm']},scores:{1:cp(0),2:cp(1)},
    layout:{...plain,terrainAreas:[rect(26,17,2,4)]}});
  state.models![1].position!.y=20.2;
  await room(browser,baseURL!,state,async(a,b,live)=>{
    if(threshold===2){
      await drag(a,'1-0-0-0',27);
      const add=a.getByRole('button',{name:'Добавить в атаку',exact:true});
      if(await add.isVisible()){
        const gun=a.getByRole('checkbox',{name:/focused witchfire/});
        if(!await gun.isChecked())await gun.check();
        await add.click();
      }
      await a.getByRole('button',{name:'Выбрать способности и рассчитать',exact:true}).click();
      await a.getByText(/Psychic · Warp Blast.*игнорирование модификаторов/).click();
      await a.getByLabel(/Отдельные модификаторы BS\/WS/).selectOption('Cover');
      await a.getByLabel(/Отдельные модификаторы Hit /).selectOption('Teeming Masses');
      await a.getByRole('button',{name:'Предложить стрельбу',exact:true}).click();
      await expect.poll(()=>live.current().snapshot.pending?.type).toBe('shot');
      const pending=live.current().snapshot.pending;
      expect(pending?.type==='shot'&&pending.psychicIgnore).toMatchObject(choice);
    }else await liveOK(a,live,{...auditShotW(0),psychicIgnore:choice});
    await liveOK(b,live,{type:'useRosterStratagem',rule:'Teeming Masses',units:['2-0']});
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(threshold);
    const h=live.current().snapshot.lastShot!.dicePools![0].hit;
    expect(h.successes).toEqual(h.rolls.map(d=>d>=threshold));
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(0);
  });
});

test('ПСАЙКЕР-U [24.29] выбор Psychic не применяется к обычному оружию',async({browser,baseURL})=>{
  await room(browser,baseURL!,seed([rifle],[auditResilient],[18,27],{phase:2}),async(a,b,live)=>{
    await liveBlocked(a,live,{...auditShotW(0),psychicIgnore:{allHit:true}},/Psychic/);
    await liveOK(a,live,auditShotW(0));
  });
});

const musterSisters=profile('Battle Sisters Squad',['ADEPTA SORORITAS','INFANTRY','BATTLELINE'],{count:10});
const musterHero=(name:string,rule:'Leader'|'Support',attachedTo=0)=>({...profile(name,['ADEPTA SORORITAS','INFANTRY','CHARACTER'],{rules:[rule]}),attachedTo});
for(const kind of ['leader + support','support + leader','два Leader','два Support','неподходящий транспорт'] as const)test('МАСТЕР-17 [19.01,24.22,24.34] '+kind,async({browser,baseURL})=>{
  await room(browser,baseURL!,initial,async(a,_b,live)=>{
    const leader=musterHero('Canoness','Leader'), support=musterHero('Hospitaller','Support');
    const host=kind==='неподходящий транспорт'?profile('Sororitas Rhino',['ADEPTA SORORITAS','VEHICLE','TRANSPORT']):musterSisters;
    const joining=kind==='leader + support'?[leader,support]:kind==='support + leader'?[support,leader]:
      kind==='два Leader'?[leader,musterHero('Palatine','Leader')]:
      kind==='два Support'?[support,musterHero('Dogmata','Support')]:[support];
    const action={type:'setRoster',roster:[host,...joining]};
    if(kind==='два Leader'||kind==='два Support'||kind==='неподходящий транспорт'){
      await liveBlocked(a,live,action,/одного (Leader|Support)|не может возглавить/);
      expect(live.current().snapshot.armies?.[1]).toBeUndefined();
    }else{
      await liveOK(a,live,action);
      const s=live.current().snapshot;
      expect(s.armies?.[1]).toHaveLength(1);
      expect(s.armies?.[1]?.[0].models.map(m=>m.sourceUnit).filter(Boolean)).toEqual(joining.map(u=>u.name));
      expect(s.models?.filter(m=>m.owner===1)).toHaveLength(12);
    }
  });
});

const flight17=(hover:boolean)=>({...profile(hover?'Heldrake':'Контроль FLY',['EMPEROR’S CHILDREN','VEHICLE','FLY'],{
  movement:14,rules:hover?['Hover']:[]}),points:180});
test('ПОЛЁТ-17 [23.01,24.17] Heldrake с Hover не обязан уйти в резерв',async({browser,baseURL})=>{
  const f={firstPlayer:undefined,phase:0,missions:{pack:{...vitalPack,stagedSelection:false},queued:[]},setup:{sideWinner:1,defender:1,ready:[] as Seat[]}};
  const state=seed([flight17(true)],[foe],[0,0],f as Partial<Snapshot>);
  state.models!.forEach(m=>{m.position=null;});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveBlocked(a,live,{type:'takeToTheSkies',id:'1-0-0-0',enabled:true},/до начала движения/);
    const set={type:'declareFormation',formation:{reserves:[],passengers:[],pointLimit:1000}};
    await liveOK(a,live,set);
    await liveOK(b,live,set);
    expect(live.current().snapshot.setup?.formations?.[1]?.reserves).toEqual([]);
    expect(live.current().snapshot.models?.[0].keywords).toContain('FLY');
    expect(live.current().snapshot.models?.[0].keywords).not.toContain('AIRCRAFT');
  });
});
const commandMove17=(x:number)=>({type:'moveUnit',id:'1-0-0-0',position:{x,y:19}});
const wall17=(height:number)=>({...plain,terrain:[{name:'Стена',category:'dense' as const,height,polygon:rect(22,16,.4,6),platforms:[]}]});
for(const hover of [false,true])test('ПОЛЁТ-17 [21.03,24.17] стена: лимит '+(hover?'14″ с Hover':'12″ без Hover'),async({browser,baseURL})=>{
  const state=seed([flight17(hover)],[foe],[16,45],{layout:wall17(8)});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    await liveOK(a,live,{type:'takeToTheSkies',id:'1-0-0-0',enabled:true});
    expect(live.current().snapshot.skyMoves?.['1-0']?.penalty).toBe(hover?0:2);
    const max=hover?14:12;
    await liveBlocked(a,live,commandMove17(16+max+.05),/лимит|дистанц|движени/i);
    await liveOK(a,live,commandMove17(16+max));
    expect(live.current().snapshot.models![0].position?.x).toBe(16+max);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
  });
});

const walker17=profile('Canis Rex',['IMPERIAL KNIGHTS','TITANIC','VEHICLE','WALKER'],{movement:10,rules:['Super-heavy Walker','Damaged 9','Damaged 9 OC -5'],oc:10,wounds:25});
for(const titanic of [false,true])test('ШАГ-17 [24.35] проход через '+(titanic?'TITANIC запрещён':'Armiger без MOBILE'),async({browser,baseURL})=>{
  const blocker=profile(titanic?'Titanic блокирует':'Armiger',['VEHICLE',...(titanic?['TITANIC']:['ARMIGER'])]);
  await room(browser,baseURL!,seed([walker17],[blocker],[16,21]),async(a,_b,live)=>{
    if(titanic)await liveBlocked(a,live,commandMove17(25),/пересекает TITANIC/i);
    else{
      await liveOK(a,live,commandMove17(25));
      expect(live.current().snapshot.models![0].position?.x).toBe(25);
      expect(live.current().snapshot.superHeavyMoves?.['1-0']).toBeUndefined();
      expect(live.current().snapshot.diceStats?.[1]?.d6?.count??0).toBe(0);
    }
  });
});
test('ШАГ-17 [24.35] стена ровно 4″, выше 4″ и MOBILE',async({browser,baseURL})=>{
  await room(browser,baseURL!,seed([walker17],[foe],[16,45],{layout:wall17(4)}),async(a,_b,live)=>{
    await liveOK(a,live,commandMove17(25));
    expect(live.current().snapshot.superHeavyMoves?.['1-0']).toBeUndefined();
  });
  await room(browser,baseURL!,seed([walker17],[foe],[16,45],{layout:wall17(4.05)}),async(a,_b,live)=>{
    await liveBlocked(a,live,commandMove17(25),/террейн|препятств|лимит|движен/i);
    await liveOK(a,live,{type:'setSuperHeavyMobile',id:'1-0-0-0',mobile:true});
    await liveOK(a,live,commandMove17(25));
    const s=live.current().snapshot;
    const roll=s.superHeavyMoves?.['1-0'];
    expect(roll?.roll).toBeGreaterThanOrEqual(1);
    expect(roll?.roll).toBeLessThanOrEqual(6);
    expect(s.models![0].position?.x).toBe(25);
    expect(s.models![0].wounds).toBe(25-(roll?.mortalWounds??0));
    expect(s.models![0].battleShocked).not.toBe(true);
    expect(s.battleShockChanges?.['1-0']).toBeUndefined();
    console.log('MOBILE-17',JSON.stringify(roll));
  });
});

const pistol17={...auditSidearm,name:'Bolt pistol',keywords:['Pistol']};
const rifle17={...auditCarbine,name:'Bolt rifle',keywords:['Assault']};
test('ПИСТОЛЕТ-17 [24.27] Pistol и винтовка: выбор на модель, а не на отряд',async({browser,baseURL})=>{
  const s=seed([profile('Intercessor Squad',['INFANTRY'],{count:2,weapons:[pistol17,rifle17]})],[auditQTarget],[15,15,22],
    {phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=21;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const shot=auditShotW(0);
    await liveBlocked(a,live,{...shot,additionalWeapons:[{attacker:'1-0-0-0',weapon:1}]},/Pistol и Close-quarters/);
    await liveOK(a,live,{...shot,additionalWeapons:[{attacker:'1-0-0-1',weapon:1}]});
    await liveOK(b,live,{type:'approve'});
    await finishAuditAttack(b,live,1);
    const result=live.current().snapshot.lastShot!;
    expect(result.declarations?.map(d=>d.weapon)).toEqual(['Bolt pistol','Bolt rifle']);
    expect(result.dicePools?.flatMap(p=>p.attackCounts)).toEqual([3,4]);
  });
});
for(const engaged of [false,true])test('ПИСТОЛЕТ-17 [24.27] Termagants '+(engaged?'в контакте':'после Advance'),async({browser,baseURL})=>{
  const spinefists={...pistol17,name:'Spinefists',keywords:['Pistol','Assault'],range:12};
  const web={...rifle17,name:'Strangleweb',keywords:['Assault','Torrent'],hit:null,range:12};
  const hord={name:'Termagants',models:[
    ...profile('Termagant (spinefists)',['TYRANIDS','INFANTRY'],{count:9,weapons:[spinefists]}).models,
    ...profile('Termagant (strangleweb)',['TYRANIDS','INFANTRY'],{weapons:[web]}).models,
  ]};
  const s=seed([hord],[auditQTarget,{...auditQTarget,name:'Чужая цель'}],
    [...Array(10).fill(15),engaged?16.5:22,24],{phase:2,scores:{1:cp(0),2:cp(0)},...(engaged?{}:{advances:{'1-0':{turn:3,roll:3}}})});
  for(let i=0;i<10;i++)s.models![i].position={x:15-Math.floor(i/5)*1.2,y:19+(i%5)*1.2};
  s.models![11].position!.y=23;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(engaged){
      await liveBlocked(a,live,auditShotW(0,'2-0-0-0','1-0-1-0'),/Close-quarters/);
      await liveBlocked(a,live,auditShotW(0,'2-1-0-0'),/выберите отряд, с которым ведёте бой/);
      await liveOK(a,live,auditShotW(0));
    }else await liveOK(a,live,{...auditShotW(0),additionalWeapons:[{attacker:'1-0-1-0',weapon:0}]});
    await liveOK(b,live,{type:'approve'});
    await finishAuditAttack(b,live,1);
    expect(live.current().snapshot.lastShot!.dicePools!.map(p=>p.weapon)).toEqual(engaged?['Spinefists']:['Spinefists','Strangleweb']);
  });
});

test('МАСТЕР-17 [19.01,24.22,24.34] импорт и выбор Leader + Support в редакторе',async({browser,baseURL})=>{
  const stale=musterHero('Hospitaller','Leader');
  stale.models[0].keywords.push('LEADER');
  const troops=[musterSisters,profile('Sororitas Rhino',['ADEPTA SORORITAS','VEHICLE']),
    ...[musterHero('Canoness','Leader'),musterHero('Palatine','Leader'),stale,musterHero('Dogmata','Support')]
      .map(({attachedTo: _,...entry})=>entry)];
  await room(browser,baseURL!,initial,async(a,_b,live)=>{
    await a.getByLabel('Открыть JSON ростера').setInputFiles({
      name:'sisters-audit.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(troops)),
    });
    const picker=(name:string)=>a.getByLabel('Присоединить '+name+' к отряду',{exact:true});
    const bss=(name:string)=>picker(name).getByRole('option',{name:'Battle Sisters Squad · №1',exact:true});
    await expect(bss('Canoness')).toHaveCount(1);
    await expect(picker('Hospitaller').getByRole('option',{name:/Sororitas Rhino/})).toHaveCount(0);
    await picker('Canoness').selectOption('0');
    await expect(bss('Palatine')).toHaveCount(0);
    await expect(bss('Hospitaller')).toHaveCount(1);
    await picker('Hospitaller').selectOption('0');
    await expect(bss('Dogmata')).toHaveCount(0);
    await a.getByRole('button',{name:'Подтвердить ростер',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.rosterSources?.[1]?.filter(u=>u.attachedTo===0).map(u=>u.name))
      .toEqual(['Canoness','Hospitaller']);
    const medic=live.current().snapshot.armies?.[1]?.[0].models.find(m=>m.sourceUnit==='Hospitaller');
    expect(medic?.rules).toContain('Support');
    expect(medic?.rules).not.toContain('Leader');
    expect(medic?.keywords).not.toContain('LEADER');
  });
});

test('МАСТЕР-17 [19.01,24.22,24.34] Cato Sicarius становится Support вместе с Calgar',async({browser,baseURL})=>{
  const unit=(name:string,rules:string[])=>profile(name,['ADEPTUS ASTARTES','INFANTRY',...(rules.length?['CHARACTER']:[])],{rules});
  const guard=unit('Victrix Honour Guard',[]), calgar={...unit('Marneus Calgar',['Leader']),attachedTo:0};
  const cato={...unit('Cato Sicarius',['Leader']),attachedTo:0};
  await room(browser,baseURL!,initial,async(a,_b,live)=>{
    await liveOK(a,live,{type:'setRoster',roster:[guard,calgar,cato]});
    const models=live.current().snapshot.armies?.[1]?.[0].models??[];
    expect(models.find(m=>m.sourceUnit==='Cato Sicarius')?.rules).toContain('Support');
    expect(models.find(m=>m.sourceUnit==='Marneus Calgar')?.rules).toContain('Leader');
  });
});

const raveners18=profile('Raveners',['TYRANIDS','INFANTRY','BURROWER'],{rules:['Death From Below','Deep Strike']});
const reserveCarry18=profile('Резервный транспорт',['VEHICLE','TRANSPORT'],{rules:['Deadly Demise 3']});
const liveCarry18=profile('Транспорт на поле',['VEHICLE','TRANSPORT']);
const stored18={type:'returnToReserves',id:'1-0-0-0',mode:'reserve',source:{kind:'datasheet',rule:'Death From Below'}};
for(const score of [false,true])test('КОНЕЦ-18 [20.01.02] невыставленные резервы погибают '+(score?'до финального подсчёта':'в конце пятого раунда'),async({browser,baseURL})=>{
  const pack={...vitalPack,scoring:{primaryMax:50,secondaryMax:40,...vitalPack.scoring,endOfBattleScoring:true}};
  const s=seed([raveners18,reserveCarry18,rifle,liveCarry18,rifle],[foe],[18,0,0,25,0,42],
    {active:2,phase:4,round:5,setup:reserveForms([1,3]),arrivals:{'1-3':{round:2,phase:1,active:1,method:'reserve'}},
    ...(score?{missions:{pack,queued:[]}}:{})});
  s.setup!.formations![1]!.passengers=[{unit:2,transport:'1-1-0-0'},{unit:4,transport:'1-3-0-0'}];
  for(const idx of [1,2,4])s.models![idx].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.pending).toMatchObject({type:'transition',endTurn:true});
    await liveOK(a,live,stored18);
    expect(live.current().snapshot.models![0]).toMatchObject({position:null,wounds:8});
    await advanceAuditPhase(a,b,live);
    const result=live.current().snapshot;
    expect(!!result.finalScoring).toBe(score);
    if(!score)expect(result.finished).toBe('Завершено пять раундов');
    expect(result.models!.slice(0,5).map(m=>m.wounds)).toEqual([0,0,0,8,8]);
    expect(result.deadlyDemise??[]).toHaveLength(0);
    expect(result.willOfIron??[]).toHaveLength(0);
  });
});

test('СВЯЗКА-18 [19.01.01,19.02] Victrix уничтожена: Cato и Calgar остаются одним отрядом',async({browser,baseURL})=>{
  const cato={...profile('Cato Sicarius',['ADEPTUS ASTARTES','CHARACTER','INFANTRY'],{rules:['Leader'],wounds:75,toughness:5,save:6}),attachedTo:0};
  const calgar={...profile('Marneus Calgar',['ADEPTUS ASTARTES','CHARACTER','INFANTRY'],{rules:['Leader'],wounds:90,toughness:8,save:6}),attachedTo:0};
  const guard=profile('Victrix Honour Guard',['ADEPTUS ASTARTES','INFANTRY'],{count:3,wounds:1,toughness:4,save:6});
  const flame={...shooter,name:'Контрольный Torrent',hit:null,ap:-6,attacks:24,strength:9,keywords:['Torrent']};
  const fore=profile('Первый противник',['INFANTRY'],{weapons:[flame]});
  const second=profile('Второй противник',['INFANTRY'],{weapons:[{...flame,attacks:1,strength:7}]});
  const s=seed([fore,second],[guard,calgar,cato],[15,17,23,22,24,25,26],{phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=20.5;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const first=auditShotW(0);
    await liveOK(a,live,first);
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const result=live.current().snapshot;
    expect(result.lastShot?.dicePools?.[0]?.wound.threshold).toBe(2);
    expect(result.models!.filter(m=>m.owner===2).map(m=>m.wounds).slice(0,3)).toEqual([0,0,0]);
    const living=result.models!.filter(m=>m.owner===2&&m.wounds>0);
    expect(living).toHaveLength(2);
    expect(living.map(m=>m.id.slice(0,3))).toEqual(['2-0','2-0']);
    const hp=living.map(m=>m.wounds);
    await clearAttackResults(a,b);
    await liveOK(a,live,auditShotW(0,living[1].id,'1-1-0-0'));
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(2);
    const later=live.current().snapshot.lastShot!;
    expect(later.declarations?.[0]?.targetId).toBe('2-0');
    expect(later.dicePools?.[0]?.wound.threshold).toBe(5);
    expect(live.current().snapshot.models!.filter(m=>m.owner===2&&m.wounds>0).map(m=>m.wounds)).toEqual(
      expect.arrayContaining(hp.filter((_,i)=>!(later.losses??[]).some(l=>l.id===living[i].id))));
    await clearAttackResults(a,b);
    for(let i=0;i<7;i++){
      const now=live.current().snapshot;
      if(now.active===2&&now.phase===0)break;
      await advanceAuditPhase(a,b,live);
    }
    expect(live.current().snapshot).toMatchObject({active:2,phase:0});
    await liveOK(b,live,{type:'request'});
    expect(live.current().events.at(-1)?.label).toMatch(/обязательных проверок: 1/);
    await expect.poll(async()=>!!live.current().snapshot.battleShockResults?.length ||
      await b.getByRole('button',{name:'Бросить 2D6',exact:true}).isVisible()).toBe(true);
    const button=b.getByRole('button',{name:'Бросить 2D6',exact:true});
    if(!(live.current().snapshot.battleShockResults?.length) && await button.isVisible())await button.click();
    await expect.poll(()=>live.current().snapshot.battleShockResults?.map(r=>r.unit)).toEqual(['2-0']);
  });
});

const teleport18='Archeotech Teleport‑shunter (Once per battle, per unit)';
for(const mode of ['ранение и Battle-shock сохраняются','после движения недоступно'] as const)
test('ВОЗВРАТ-18 [20.01.01,20.02,20.03.01] '+mode,async({browser,baseURL})=>{
  const squad=profile('Allarus Custodians',['ADEPTUS CUSTODES','INFANTRY','TERMINATOR'],{rules:[teleport18,'Deep Strike']});
  const s=seed([squad],[foe],[21,39],{phase:1,round:2,setup:reserveForms([]),layout:reserveBoard});
  s.models![0].wounds=6;
  s.models![0].battleShocked=true;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use={type:'returnToReserves',id:'1-0-0-0',mode:'reserve',source:{kind:'datasheet',rule:teleport18}};
    if(mode==='после движения недоступно'){
      await liveOK(a,live,commandMove17(19));
      await liveBlocked(a,live,use,/сейчас недоступна/);
      return;
    }
    await liveOK(a,live,use);
    let now=live.current().snapshot;
    expect(now.models![0]).toMatchObject({position:null,wounds:6,battleShocked:true});
    expect(now.setup?.formations?.[1]?.reserves).toEqual([0]);
    await liveBlocked(a,live,reservesAct('1-0-0-0',6),/6″.*края|остат/i);
    await liveOK(a,live,reservesAct('1-0-0-0',5.5));
    now=live.current().snapshot;
    expect(now.models![0]).toMatchObject({position:{x:5.5,y:19},wounds:6,battleShocked:true});
    expect(now.arrivals?.['1-0']).toMatchObject({method:'reserve',round:2,phase:1});
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
    await liveBlocked(a,live,commandMove17(7),/после выставления|после выхода|двигаться/i);
  });
});

for(const mode of ['в контакт','дробная граница базы','Battle-shock','уже двигался','уже в контакте'] as const)
test('РЫВОК-18 [21.01,21.02] Blood Surge '+mode,async({browser,baseURL})=>{
  const big={...shooter,name:'Контрольный Torrent для потерь',hit:null,range:24,attacks:16,ap:-6,strength:18,keywords:['Torrent']};
  const gun=profile('Отряд, который стреляет',['INFANTRY'],{weapons:[big]});
  const near=profile('Ближайший противник',['INFANTRY'],{weapons:mode==='уже в контакте'?[{...big,range:12,keywords:['Torrent','Pistol']}]:[],
    ...(mode==='дробная граница базы'?{footprint:{shape:'round',diameter:30.48}}:{})});
  const victim={name:'Khorne Berzerkers',models:[
    ...profile('Первая модель',['WORLD EATERS','INFANTRY'],{wounds:1,rules:['Blood Surge']}).models,
    ...profile('Выжившая модель',['WORLD EATERS','INFANTRY'],{wounds:90,rules:['Blood Surge']}).models,
  ]};
  const s=seed([gun,near],[victim],[34,mode==='уже в контакте'?22.5:25,22.2,21],{phase:2,scores:{1:cp(0),2:cp(0)}});
  if(mode==='Battle-shock')s.models!.slice(2).forEach(m=>{m.battleShocked=true;});
  if(mode==='уже двигался')s.models![3].movementUsed={phase:'1:1:2',distance:1};
  s.models![2].position!.y=20.4;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0,'2-0-0-0',mode==='уже в контакте'?'1-1-0-0':'1-0-0-0'));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.models![2].wounds).toBe(0);
    const options=()=>live.current().snapshot.proximityMove?.options??[];
    if(mode!=='в контакт'&&mode!=='дробная граница базы'){
      expect(options().some(op=>op.rule==='Blood Surge')).toBe(false);
      return;
    }
    expect(options().some(op=>op.rule==='Blood Surge')).toBe(true);
    const pick=(surgeTarget:string)=>({type:'acceptProximityMove',unit:'2-0',surgeTarget});
    await liveBlocked(b,live,pick('1-0'),/ближайш/i);
    await liveOK(b,live,pick('1-1'));
    expect(options()[0].limit).toBeGreaterThanOrEqual(3);
    const step=(x:number)=>({type:'finishProximityMove',unit:'2-0',moves:[{id:'2-0-1-0',position:{x,y:19}}]});
    const contact=mode==='дробная граница базы'?23.9:24;
    await liveBlocked(b,live,step(contact-1),/более близк/i);
    await liveOK(b,live,step(contact));
    expect(live.current().snapshot.models![3].position?.x).toBeCloseTo(contact,3);
    expect(live.current().snapshot.proximityMove).toBeUndefined();
    await liveBlocked(b,live,pick('1-1'),/доступный отряд/);
  });
});

for(const reserve of [true,false])test('ПРИБЫТИЕ-18 [20.03.01] A Dark Network '+(reserve?'после Ingress':'не после высадки'),async({browser,baseURL})=>{
  const network=profile('Brood Brothers',['GENESTEALER CULTS','ASTRA MILITARUM','INFANTRY']);
  const s=seed([rifle,carrier],[network],[0,6,16],{
    round:2,phase:1,layout:reserveBoard,setup:reserveForms(reserve?[0]:[]),
    rosterDetachments:{2:['Brood Brothers Auxilia']},scores:{1:cp(0),2:cp(1)},
  });
  s.models![0].position=null;
  s.models![1].position!.y=16.25;
  if(!reserve)s.setup!.formations![1]!.passengers=[{unit:0,transport:'1-1-0-0'}];
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,reservesAct('1-0-0-0',5.5));
    const result=live.current().snapshot;
    expect(result.arrivals?.['1-0']?.method).toBe(reserve?'reserve':'transport');
    const offer=result.proximityMove?.options.find(op=>op.rule==='A Dark Network');
    if(reserve){
      expect(offer?.unit).toBe('2-0');
      await liveOK(b,live,{type:'acceptProximityMove',unit:'2-0'});
      expect(live.current().snapshot.scores?.[2]?.cp).toBe(0);
      await liveOK(b,live,{type:'finishProximityMove',unit:'2-0',moves:[{id:'2-0-0-0',position:{x:17,y:19}}]});
      expect(live.current().snapshot.models![2].position?.x).toBe(17);
    }else{
      expect(offer).toBeUndefined();
      expect(result.scores?.[2]?.cp).toBe(1);
    }
  });
});
