import { readFileSync } from "node:fs";
import pg from 'pg';
import { expect, test, type Page, type Browser } from '@playwright/test';
import { cultAmbushIngressMarkers, initial, isHidden, missionPack, movementCharacteristic, objectiveControlForState, type Roster, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { enrichGdcRoster } from '../apps/server/roster.ts';
import { connect } from './room-client';

test.skip(process.env.TECHLAB_CORE_BROWSER_AUDIT !== '1', 'Requires isolated browser audit configuration and database');

const profile = (name: string, keywords: string[], extras: Partial<Roster[number]['models'][number]> = {}): Roster[number] =>
  ({name, models:[{name,count:1,movement:8,wounds:8,oc:2,save:3,toughness:5,leadership:7,keywords,footprint:{shape:'round',diameter:25.4},...extras}]});
const plain = { id:'core-audit', name:'Core rules board', terrain:[],objectives:[] };
const isEndTurn=(pending:Snapshot['pending'])=>pending?.type==='transition' && pending.endTurn;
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
    if(data.id===id||(sent&&data.type==='error'&&data.id===undefined)){
      clearTimeout(timer);ws.close();resolve({type:data.type,error:data.error,version:data.version});
    }};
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
      layout:{...plain,terrain:[{name:'Стена',category:'dense' as const,height:8,polygon:rect(20.5,17,.4,4),platforms:[]}]}});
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

async function finishAllocationsU(a:Page,b:Page,live:Awaited<ReturnType<typeof connect>>,sequence=1){
  // The browser confirmation click can resolve before the observer receives the new snapshot.
  await expect.poll(()=>!!live.current().snapshot.attackRollWindow ||
    (live.current().snapshot.lastShot?.sequence??0)>=sequence).toBe(true);
  for(let i=0;i<18&&(live.current().snapshot.lastShot?.sequence??0)<sequence;i++){
    const w=live.current().snapshot.attackRollWindow;
    if(w?.stage==='casualty')await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:{casualtyTarget:w.casualtyTargets![0]}});
    else if(w?.stage==='lethalHits')await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:{lethalAutoWounds:w.lethalCriticalHits}});
    else if(w)await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:'pass'});
    else break;
  }
  await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(sequence);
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
function pendingEndTurn({pending}:Snapshot){
  return pending?.type==='transition' && pending.endTurn;
}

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
    for(const [marker] of cultAmbushIngressMarkers(live.current().snapshot,ambush.ingress))
      await liveOK(ambush.ingress===1?a:b,live,{type:'skipCultAmbushIngress',marker});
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

const marker19={...plain,objectives:[{name:'Контрольная цель',marker:{x:25,y:19}}]};
const standard19={name:'Regimental Standard',number:1};
const stage19=(snapshot:Snapshot,xs:number[],phase:number,patch:Partial<Snapshot>={})=>({...snapshot,...patch,layout:patch.layout??plain,
  firstPlayer:1 as const,active:1 as const,phase,models:snapshot.models!.map((model,i)=>({...model,position:{x:xs[i],y:19}}))});
const oc19=async(p:Page,q:Page,one:number,two:number)=>{
  const label=new RegExp('текущий OC '+one+' : '+two+' ·');
  for(const page of [p,q]){
    const panel=page.locator('details').filter({has:page.getByText('Прочие настройки',{exact:true})}).first();
    if(await panel.count() && await panel.getAttribute('open')===null)await panel.locator('summary').first().click();
  }
  console.log((await p.getByText(/текущий OC /).first().textContent())?.split(' · ')[1]);
  await expect(p.getByText(label).first()).toBeVisible();
  await expect(q.getByText(label).first()).toBeVisible();
};
const prep19=async (roster:Roster)=> (await import('../apps/server/roster.ts')).prepareRoster(roster);
const synapse19=profile('Winged Hive Tyrant',['TYRANIDS','MONSTER','SYNAPSE','VANGUARD INVADER'],{wounds:10});
const trygon19=profile('Trygon',['TYRANIDS','MONSTER','VANGUARD INVADER'],{wounds:14,leadership:8});
const cult19=profile('Kelermorph',['GENESTEALER CULTS','CHARACTER','INFANTRY'],{weapons:[{...shooter,hit:4}]});
const choice19=(ally:boolean)=>ally?{detachments:['Final Day'],armyFaction:'Genestealer Cults' as const}:{armyFaction:'Tyranids' as const};
for(const ally of [true,false])test('СОЮЗ-19 [22.02] Trygon в Command: '+(ally?'Final Day не даёт Synapse':'Tyranids получает Synapse'), async({browser,baseURL})=>{
  const roster=ally?[trygon19,synapse19,cult19]:[trygon19,synapse19];
  let ready=applyAction(initial,[],1,{type:'setRoster',roster,...choice19(ally)}).state;
  ready=applyAction(ready,[],2,{type:'setRoster',roster:[foe]}).state;
  const s=stage19(ready,ally?[20,24,28,43]:[20,24,43],0,{commandBattleShockStep:'1:1:0',scores:{1:cp(1),2:cp(0)}});
  s.models![0].wounds=6;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const dice=ally?2:3;
    const dialog=a.getByRole('dialog',{name:'Проверка Battle-shock',exact:true});
    await expect(dialog).toContainText('Trygon');
    await dialog.getByRole('button',{name:'Бросить '+dice+'D6',exact:true}).click();
    await expect(b.getByRole('dialog',{name:'Результат Battle-shock',exact:true})).toBeVisible();
    expect(live.current().snapshot.battleShockResults?.map(r=>[r.unit,r.dice.length])).toEqual([['1-0',dice]]);
  });
});
for(const x of [27,27.05])test('АУРА-19 [22.01,22.02] Catalyst: край по цели '+x, async({browser,baseURL})=>{
  let ready=applyAction(initial,[],1,{type:'setRoster',roster:[trygon19,synapse19,cult19],...choice19(true)}).state;
  ready=applyAction(ready,[],2,{type:'setRoster',roster:[foe]}).state;
  const s=stage19(ready,[20,10,37,x],2,{scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0,'2-0-0-0','1-2-0-0'));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(x===27?3:4);
  });
});
const light19={...shooter,name:'Контрольный Torrent',hit:null,ap:-8,damage:1,attacks:1,strength:9,keywords:['Torrent']};
const guard19=(hasStandard:boolean):Roster=>[{name:'Cadian Command Squad',models:[
  profile('Cadian Commander',['ASTRA MILITARUM','OFFICER','CHARACTER','INFANTRY'],{wounds:3,oc:1,toughness:3}).models[0],
  ...Array.from({length:4},(_,i)=>({...profile('Cadian Veteran Guardsman',['ASTRA MILITARUM','INFANTRY','PLATOON'],{wounds:1,oc:1,toughness:3}).models[0],
    ...(i===3&&hasStandard?{unresolvedWeapons:[standard19.name]}:{})}))
]}];
for (const variant of ['знаменосец','обычный гвардеец','без знамени'] as const)
test('ЗНАМЯ-19 [22.04] Cadian Command Squad: '+variant,async({browser,baseURL})=>{
  const stock=variant!=='без знамени';
  // Import canonical rules through the same normalization used by the roster API.
  const guard=await prep19(guard19(stock));
  const s=seed([profile('Spore Mines',['TYRANIDS','SPORE MINES'],{wounds:1,oc:0,rules:['Floating Death']})],guard,[20,23,24,25,26,27],
    {layout:marker19 as Snapshot['layout'],phase:2,scores:{1:cp(0),2:cp(0)},floatingDeath:stock?['1-0-0-0']:undefined});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(!stock){await oc19(a,b,0,5);return;}
    // The pending Floating Death prompt overlays the OC panel until it resolves.
    for(const page of [a,b]) await expect(page.getByText(/текущий OC 0 : 10 ·/).first()).toHaveCount(1);
    await liveOK(a,live,{type:'resolveFloatingDeath',mine:'1-0-0-0',target:'2-0'});
    expect(live.current().snapshot.floatingDeathDamage?.wounds).toBe(1);
    const chosen=variant==='знаменосец'?'2-0-4-0':'2-0-1-0';
    await liveOK(b,live,{type:'allocateFloatingDeath',id:chosen});
    expect(live.current().snapshot.models!.find(m=>m.id===chosen)?.wounds).toBe(0);
    await oc19(a,b,0,variant==='знаменосец'?4:8);
  });
});
const commandBarge19=profile('Catacomb Command Barge',['NECRONS','VEHICLE'],{oc:3,rules:['Carrier Wave']});
const warrior19=profile('Necron Warriors',['NECRONS','INFANTRY'],{oc:2});
for(const mode of ['собственный источник','граница 6″','за границей','два источника','источник погиб'] as const)
test('АУРА-19 [22.01] Carrier Wave: '+mode,async({browser,baseURL})=>{
  const double=mode==='два источника';
  const own=mode==='собственный источник';
  const s=seed([commandBarge19,...(!own?[warrior19]:[]),...(double?[commandBarge19]:[])],[foe],
    own?[25,45]:double?[18,25,32,45]:[mode==='за границей'?17.95:18,25,45],{layout:marker19 as Snapshot['layout'],phase:2});
  if(mode==='источник погиб')s.models![0].wounds=0;
  await room(browser,baseURL!,s,async(a,b)=>{
    const oc=own?4:mode==='за границей'||mode==='источник погиб'?2:3;
    await oc19(a,b,oc,0);
  });
});

const psi19=profile('Primaris Psyker',['ASTRA MILITARUM','PSYKER','CHARACTER','INFANTRY'],{toughness:3,wounds:3,save:5});
const cadians19=profile('Cadian Shock Troops',['ASTRA MILITARUM','PLATOON','INFANTRY'],{count:10,toughness:3,wounds:1,save:5});
for (const leading of [true,false])test('ПСИ-19 [22.03] Psychic Barrier '+(leading?'в связке Malign Wardings':'без Bodyguard и без Wardings'),async({browser,baseURL})=>{
  const roster=await prep19(leading?[cadians19,{...psi19,attachedTo:0}]:[psi19]);
  const s=seed([foe],roster,leading?[15,...Array.from({length:11},(_,i)=>23+i)]:[15,23],
    {phase:2,phaseOpening:'1:1:2',scores:{1:cp(0),2:cp(0)}});
  const bearer=s.models!.find(m=>m.name==='Primaris Psyker')!.id;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(b,live,{type:'resolvePsychicBarrier',id:bearer,use:true});
    expect(live.current().events.at(-1)?.label).toMatch(/D6: 1 · D3: 2/);
    expect(Object.values(live.current().snapshot.psychicBarrier??{})[0]?.active).toBe(false);
    if(leading){
      const [target,second]=live.current().snapshot.models!.filter(m=>m.owner===2&&m.name!=='Primaris Psyker').map(m=>m.id);
      for(const id of [target,second])await liveOK(b,live,{type:'allocateFloatingDeath',id});
      const result=live.current().snapshot;
      expect(result.models!.filter(m=>m.owner===2&&m.wounds>0)).toHaveLength(11);
      expect(result.diceStats?.[2]?.d6?.count).toBe(3);
      expect(result.floatingDeathDamage).toBeUndefined();
    }else{
      expect(live.current().snapshot.models!.find(m=>m.id===bearer)?.wounds).toBe(1);
      expect(live.current().snapshot.diceStats?.[2]?.d6?.count).toBe(1);
    }
    await liveBlocked(b,live,{type:'resolvePsychicBarrier',id:bearer,use:true},/Psychic Barrier/);
  });
});

const seer19=profile('Farseer',['AELDARI','CHARACTER','PSYKER','INFANTRY'],{rules:['Prescience (Psychic Level 2)']});
test('ПОВТОР-19 [22.03.01] Prescience: один отряд, два источника; затем отдельный отряд и следующий ход',async({browser,baseURL})=>{
  test.setTimeout(90000);
  // Two bearers in one unit are a controlled generic timing fixture; not a roster legality assertion.
  const both={...seer19,models:[{...seer19.models[0],count:2}]};
  const s=seed([both,seer19],[foe],[18,19.1,24,45],{phase:1,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action={type:'resolveUnitPsychic',rule:'Prescience',id:'1-0-0-0'};
    await liveOK(a,live,action);
    await liveBlocked(a,live,{...action,id:'1-0-1-0'},/Prescience/);
    await liveOK(a,live,{...action,id:'1-1-0-0'});
    for(let i=0;i<14;i++){
      const now=live.current().snapshot;
      if(now.active===1&&now.phase===1&&now.round===2)break;
      await advanceAuditPhase(a,b,live);
    }
    expect(live.current().snapshot).toMatchObject({active:1,phase:1,round:2});
    await liveOK(a,live,action);
  });
});

for(const psychic of [false,true])test('РАНА-19 [22.03] Malign Wardings и '+(psychic?'Psychic Devastating Wound':'обычная Devastating Wound'),async({browser,baseURL})=>{
  const gun={...light19,keywords:['Torrent','Devastating Wounds',...(psychic?['Psychic']:[])]};
  const roster=await prep19([cadians19,{...psi19,attachedTo:0}]);
  const s=seed([profile('Контрольный стрелок',['INFANTRY'],{weapons:[gun]})],roster,[15,...Array.from({length:11},(_,i)=>23+i)],
    {phase:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const result=live.current().snapshot, ward=result.lastShot?.feelNoPainRolls??[];
    expect(result.lastShot?.dicePools?.[0]?.devastatingWounds).toBe(1);
    expect(ward.map(roll=>roll.threshold)).toEqual(psychic?[4]:[]);
    expect(result.models!.filter(m=>m.owner===2&&m.wounds>0)).toHaveLength(psychic?11:10);
  });
});

for(const barge of [false,true])test('АУРА-19 [22.01] Chitinous Horrors '+(barge?'вместе с Carrier Wave':'без Carrier Wave'),async({browser,baseURL})=>{
  const ripper=profile('Ripper Swarms',['TYRANIDS','RIPPER SWARMS','SWARM'],{oc:0,wounds:4,rules:['Chitinous Horrors']});
  const s=seed(barge?[warrior19,commandBarge19]:[warrior19],[ripper],barge?[25,18,26.5]:[25,26.5],{layout:marker19 as Snapshot['layout'],phase:2});
  await room(browser,baseURL!,s,async(a,b)=>{await oc19(a,b,barge?2:1,0);});
});

for(const value of ['1','D3','D6','без способности'])test('ГИБЕЛЬ-19 [24.01.01] выбор Corrosive Viscera: '+value,async({browser,baseURL})=>{
  const monster=profile('Контрольный монстр',['TYRANIDS','MONSTER'],{wounds:1,save:6,
    rules:value==='без способности'?[]:['Deadly Demise '+value]});
  const s=seed([profile('Контрольный атакующий',['INFANTRY'],{weapons:[light19]})],[monster],[20,25],
    {phase:2,rosterDetachments:{2:['Crusher Stampede']},scores:{1:cp(0),2:cp(1)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.models![1].wounds).toBe(0);
    const action={type:'resolveDeadlyDemise',id:'2-0-0-0',corrosiveViscera:true};
    if(value==='без способности'){
      await liveBlocked(b,live,action,/Deadly Demise|Corrosive Viscera/);
      expect(live.current().snapshot.scores?.[2]?.cp).toBe(1);
    }else{
      await liveOK(b,live,action);
      expect(live.current().events.at(-1)?.label).toMatch(/автоматически · Corrosive Viscera/);
      expect(live.current().snapshot.scores?.[2]?.cp).toBe(0);
    }
  });
});

test('ПСИ-19 [22.03] Doombolt: Malign Wardings против чужого ритуала, второй Doombolt заблокирован',async({browser,baseURL})=>{
  const sorcerer=profile('Sorcerer',['THOUSAND SONS','PSYKER','CHARACTER','INFANTRY'],{rules:['Cabal of Sorcerers']});
  const roster=await prep19([cadians19,{...psi19,attachedTo:0}]);
  const s=seed([sorcerer,sorcerer],roster,[12,13.25,...Array.from({length:11},(_,i)=>26+i)],
    {phase:2,phaseOpening:'1:1:2',scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action={type:'startCabalRitual',rule:'Doombolt',id:'1-0-0-0'};
    await liveOK(a,live,action);
    await liveOK(a,live,{type:'resolveCabalTest',channel:false});
    expect(live.current().snapshot.cabalRitual?.total).toBe(8);
    await liveOK(a,live,{type:'chooseCabalTarget',target:'2-0',visible:true});
    expect(live.current().snapshot.floatingDeathDamage?.wounds).toBe(2);
    const victim=live.current().snapshot.models!.find(m=>m.owner===2&&m.name!=='Primaris Psyker')!.id;
    for(let i=0;i<2;i++)await liveOK(b,live,{type:'allocateFloatingDeath',id:victim});
    expect(live.current().snapshot.models!.filter(m=>m.owner===2&&m.wounds>0)).toHaveLength(11);
    await liveBlocked(a,live,{...action,id:'1-1-0-0'},/Cabal of Sorcerers/);
  });
});

test('РАНА-19 [19.04.01,22.03] Wardings сохраняется до конца атак одного отряда',async({browser,baseURL})=>{
  const w={...light19,name:'Второй Psychic профиль',keywords:['Torrent','Psychic']};
  const shooter19=profile('Первая стрельба',['INFANTRY'],{weapons:[light19,w]});
  const second19=profile('Следующий отряд',['INFANTRY'],{weapons:[w]});
  const roster=await prep19([cadians19,{...psi19,attachedTo:0}]);
  const s=seed([shooter19,second19],roster,[15,17,...Array.from({length:11},(_,i)=>23+i)],
    {phase:2,scores:{1:cp(0),2:cp(0)}});
  const bodyguards=s.models!.filter(m=>m.owner===2&&m.name!=='Primaris Psyker');
  const psyker=s.models!.find(m=>m.owner===2&&m.name==='Primaris Psyker')!;
  for(const m of bodyguards.slice(1)) m.wounds=0;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const target=bodyguards[0].id;
    await liveOK(a,live,{...auditShotW(0,target),additionalWeapons:[{attacker:'1-0-0-0',target,weapon:1}]});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const before=live.current().snapshot;
    expect(before.models!.find(m=>m.id===target)?.wounds).toBe(0);
    expect(before.lastShot?.dicePools?.[1]?.feelNoPain).toEqual([expect.objectContaining({id:psyker.id,threshold:4})]);
    expect(before.models!.find(m=>m.id===psyker.id)?.wounds).toBe(3);
    await clearAttackResults(a,b);
    await liveOK(a,live,auditShotW(0,psyker.id,'1-1-0-0'));
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(2);
    expect(live.current().snapshot.lastShot?.feelNoPainRolls??[]).toHaveLength(0);
    expect(live.current().snapshot.models!.find(m=>m.id===psyker.id)?.wounds).toBe(2);
  });
});

const hiveFaction1=profile('Winged Hive Tyrant',['TYRANIDS','SYNAPSE','MONSTER','CHARACTER'],{rules:['Shadow in the Warp','Strategic Commander']});
const trygonFaction1=profile('Trygon',['TYRANIDS','VANGUARD INVADER','MONSTER'],{wounds:14,rules:['Deep Strike','Subterranean Tunnels'],weapons:[blade]});
for(const active of [1,2] as const)test('ФРАКЦИЯ-01 Tyranids | Shadow in the Warp: '+(active===1?'своя Command':'Command соперника'),async({browser,baseURL})=>{
  const enemy=[profile('На границе',['INFANTRY'],{leadership:7}),profile('За границей',['INFANTRY'],{leadership:7}),
    profile('В резерве',['INFANTRY'],{leadership:7}),profile('Снят с поля',['INFANTRY'],{leadership:7})];
  const s=seed([hiveFaction1],enemy,[20,27,12.95,0,38],{phase:0,active,externalForcedMorale:{2:true},
    armyFactions:{1:'Tyranids'},scores:{1:cp(0),2:cp(1)}});
  s.models![3].position=null; s.models![4].wounds=0;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action={type:'unleashShadowInTheWarp'};
    await liveOK(a,live,action);
    expect(live.current().snapshot.forcedMoraleWindow?.tests.map(t=>[t.unit,t.penalty])).toEqual([['2-0',1],['2-1',0]]);
    await liveBlocked(b,live,{type:'useInsaneBravery',id:'2-0-0-0'},/Battle-shock|Insane Bravery|решени|проверк/i);
    await liveOK(b,live,{type:'resolveForcedMorale',dice:[3,4]});
    await liveOK(b,live,{type:'resolveForcedMorale',dice:[3,4]});
    const result=live.current().snapshot;
    expect(result.battleShockResults?.map(r=>[r.unit,r.dice,r.penalty,r.passed])).toEqual([['2-0',[3,4],1,false],['2-1',[3,4],0,true]]);
    expect(result.scores?.[2]?.cp).toBe(1);
    await liveBlocked(a,live,action,/Shadow in the Warp/);
  });
});
for(const mode of ['резерв','уничтожен','не Command'] as const)
test('ФРАКЦИЯ-01 Tyranids | Shadow in the Warp недоступна: '+mode,async({browser,baseURL})=>{
  const s=seed([hiveFaction1],[foe],[20,27],{phase:mode==='не Command'?1:0,armyFactions:{1:'Tyranids'}});
  if(mode==='резерв')s.models![0].position=null;
  if(mode==='уничтожен')s.models![0].wounds=0;
  await room(browser,baseURL!,s,async(a,b,live)=>await liveBlocked(a,live,{type:'unleashShadowInTheWarp'},/Shadow in the Warp/));
});

for(const x of [27,27.05])test('ФРАКЦИЯ-01 Tyranids | Synapse даёт +1S в ближнем бою: '+x,async({browser,baseURL})=>{
  const claw={...blade,hit:2,attacks:8,strength:3};
  const source=profile('Hormagaunts',['TYRANIDS','INFANTRY'],{weapons:[claw]});
  const target=profile('Контрольный T4',['INFANTRY'],{toughness:4,wounds:70});
  const s=seed([source,hiveFaction1],[target],[20,x,21.6],{phase:4,fightMovement:fightSteps,armyFactions:{1:'Tyranids'}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),mode:'melee'});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.wound.threshold).toBe(x===27?4:5);
  });
});

for(const tunnel of [true,false])test('ФРАКЦИЯ-01 Tyranids | Trygon: '+(tunnel?'Subterranean Tunnels: >6″ и без Charge':'обычный Deep Strike: >8″ и Charge'),async({browser,baseURL})=>{
  const s=seed([trygonFaction1],[foe],[0,30],{phase:1,round:2,armyFactions:{1:'Tyranids'},layout:reserveBoard,setup:reserveForms([0],[0]),scores:{1:cp(0),2:cp(0)}});
  s.models![0].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const placement=(x:number)=>({...reservesAct('1-0-0-0',x),...(tunnel?{closeDeepStrike:'Subterranean Tunnels'}:{})});
    await liveBlocked(a,live,placement(tunnel?37:39),tunnel?/6″|Subterranean Tunnels/:/8″/);
    await liveOK(a,live,placement(tunnel?37.05:39.05));
    expect(live.current().snapshot.arrivals?.['1-0']?.closeDeepStrike).toBe(tunnel?'Subterranean Tunnels':undefined);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
    await advanceAuditPhase(a,b,live);
    await advanceAuditPhase(a,b,live);
    const charge={type:'rollCharge',id:'1-0-0-0',targets:['2-0']};
    if(tunnel)await liveBlocked(a,live,charge,/Subterranean Tunnels.*запрещает/);
    else{
      await liveOK(a,live,charge);
      expect(live.current().snapshot.charges?.['1-0']?.dice).toHaveLength(2);
    }
  });
});

const mawlocFaction1=profile('Mawloc',['TYRANIDS','MONSTER','BURROWER','VANGUARD INVADER'],{rules:['Deep Strike','Terror From The Deep'],wounds:14});
for(const marker of [true,false])test('ФРАКЦИЯ-01 Tyranids | Subterranean Assault: Mawloc '+(marker?'через маркер без Terror':'с обычным Deep Strike и Terror'),async({browser,baseURL})=>{
  const ravener=profile('Raveners',['TYRANIDS','INFANTRY','BURROWER','VANGUARD INVADER'],{rules:['Deep Strike','Death From Below']});
  const s=seed([ravener,mawlocFaction1],[foe],[0,0,34],{phase:1,round:2,armyFactions:{1:'Tyranids'},
    rosterDetachments:{1:['Subterranean Assault']},layout:reserveBoard,setup:reserveForms([0,1],[0,1]),scores:{1:cp(0),2:cp(0)}});
  s.models!.slice(0,2).forEach(m=>{m.position=null;});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(marker){
      await liveOK(a,live,reservesAct('1-0-0-0',18.2));
      expect(live.current().snapshot.pendingTunnelMarker).toMatchObject({owner:1,unit:'1-0'});
      const place=(x:number)=>({type:'placeTunnelMarker',position:{x,y:19}});
      await liveBlocked(b,live,place(20),/Tunnel Marker/);
      await liveBlocked(a,live,place(25),/1″/);
      await liveOK(a,live,place(20));
      const [id]=Object.keys(live.current().snapshot.tunnelMarkers??{});
      expect(id).toBeTruthy();
      const via=(x:number)=>({...reservesAct('1-1-0-0',x),tunnelMarker:id});
      await liveBlocked(a,live,via(9),/целиком.*9″/);
      await liveBlocked(a,live,via(27),/больше 6″/);
      await liveOK(a,live,via(26.9));
      expect(live.current().events.at(-1)?.label).toMatch(/Tunnel Marker/);
      expect(live.current().events.at(-1)?.label).not.toMatch(/Terror From The Deep/i);
      expect(live.current().snapshot.models![2].wounds).toBe(8);
      expect(live.current().snapshot.arrivals?.['1-1']?.deepStrike).toBe(false);
    }else{
      await liveOK(a,live,reservesAct('1-1-0-0',24.9));
      expect(live.current().events.at(-1)?.label).toMatch(/Terror From The Deep/i);
      expect(live.current().snapshot.arrivals?.['1-1']?.deepStrike).toBe(true);
    }
    expect(live.current().snapshot.pendingTunnelMarker).toMatchObject({owner:1,unit:'1-1'});
  });
});

const subFaction2={1:['Subterranean Assault']};
for(const mode of ['ровно 3″','дальше 3″','пройдя через','свой','Aircraft','Ingress','Deep Strike','верхний этаж','высадка'] as const)
test('ФРАКЦИЯ-02 Tunnel Markers | '+mode,async({browser,baseURL})=>{
  const own=mode==='свой', aircraft=mode==='Aircraft', deep=mode==='Deep Strike', ingress=mode==='Ingress', upper=mode==='верхний этаж', transport=mode==='высадка';
  const reserves=aircraft||deep||ingress;
  const y=aircraft||ingress?3:19;
  const near=24+3+.5+20/25.4;
  const mover=profile('Проверяемый отряд',aircraft?['AIRCRAFT','FLY','VEHICLE']:['INFANTRY'],
    {movement:aircraft?32:14,...(deep?{rules:['Deep Strike']}:{})});
  const polygon=rect(20,15,18,8);
  const layout=upper?{...reserveBoard,terrain:[{name:'Этаж',category:'exposed' as const,polygon,height:4,solids:[],platforms:[{polygon,height:4}]}]}:reserveBoard;
  const carrier=profile('Транспорт противника',['VEHICLE','TRANSPORT'],{transport:{capacity:6,accepts:['INFANTRY']}});
  const s=seed([own?mover:foe],[own?foe:mover,...(transport?[carrier]:[])],[own?32:46,own?46:32,25.5],
    {phase:1,round:2,active:own?1:2,layout,rosterDetachments:subFaction2,scores:{1:cp(0),2:cp(0)},
      tunnelMarkers:{test:{owner:1,position:{x:24,y}}},...(reserves||transport?{setup:{...reserveForms([]),
        formations:{...reserveForms([]).formations,2:{reserves:reserves?[0]:[],...(deep?{deepStrike:[0]}:{}),
          passengers:transport?[{unit:0,transport:'2-1-0-0'}]:[]}}}}:{})});
  if(reserves||transport)s.models![1].position=null;
  if(upper)s.models![1].position={x:32,y,z:4};
  const id=own?'1-0-0-0':'2-0-0-0';
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const actor=own?a:b;
    const finish=mode==='пройдя через'?19:mode==='дальше 3″'?near+.05:reserves||upper||transport?24:near;
    const move={type:'moveUnit',id,position:{x:finish,y,...(upper?{z:4}:{})}};
    if(reserves||transport)await liveOK(actor,live,{...reservesAct(id,finish,y),...(transport?{mode:'tactical'}:{})});
    else await liveOK(actor,live,move);
    const actual=live.current().snapshot.models!.find(m=>m.id===id)?.position;
    expect(actual?.x).toBeCloseTo(finish,8);
    if(upper)expect(actual?.z).toBe(4);
    if(mode==='ровно 3″'||deep||ingress||transport){
      expect(live.current().snapshot.tunnelMarkers?.test).toBeUndefined();
      expect(live.current().events.at(-1)?.label).toContain('Tunnel Marker снято: 1');
    }else expect(live.current().snapshot.tunnelMarkers?.test?.owner).toBe(1);
  });
});

for(const mode of ['свой стрелок','свой ближний бой','другой детач','союзник не Tyranids'] as const)
test('ФРАКЦИЯ-02 Surprise Assault | '+mode,async({browser,baseURL})=>{
  const melee=mode==='свой ближний бой', benefit=mode.startsWith('свой');
  const weapon={...(melee?blade:shooter),attacks:36,hit:3,damage:1};
  const model=profile('Проверяемый отряд',mode==='союзник не Tyranids'?['GENESTEALER CULTS','INFANTRY']:['TYRANIDS','INFANTRY'],{weapons:[weapon]});
  const s=seed([model],[profile('Живая цель',['INFANTRY'],{wounds:100})],[20,melee?21.5:29],
    {phase:melee?4:2,...(melee?{fightMovement:fightSteps}:{}),armyFactions:{1:'Tyranids'},
    rosterDetachments:mode==='другой детач'?{1:['Invasion Fleet']}:subFaction2,scores:{1:cp(0),2:cp(0)}});
  let observed=false;
  for(let i=0;i<6&&!observed;i++)await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),...(melee?{mode:'melee'}:{})});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot?.dicePools?.[0]!;
    const ones=pool.hit.rolls.flatMap((die,j)=>die===1?[j]:[]);
    const rerolls=pool.hitRerolls??[];
    if(benefit){
      expect(rerolls.every(r=>r.source==='Surprise Assault')).toBe(true);
      expect(rerolls.map(r=>r.index)).toEqual(ones);
      expect(new Set(rerolls.map(r=>r.index)).size).toBe(rerolls.length);
      for(const r of rerolls)expect(pool.hit.successes?.[r.index]).toBe(r.value>=3);
      observed=rerolls.some(r=>r.value===1)&&rerolls.some(r=>r.value>=3);
    }else{
      expect(rerolls).toEqual([]);
      observed=ones.length>0;
    }
    if(observed)console.log(JSON.stringify({mode,ones,rerolls}));
  });
  expect(observed,'реальный бросок с исходной единицей и нужными результатами переброса').toBe(true);
});

const enhancedTrygon2=(enhancement:string)=>({...trygonFaction1,enhancements:[enhancement],
  models:[{...trygonFaction1.models[0],keywords:[...trygonFaction1.models[0].keywords,'TRYGON','CHARACTER'],weapons:[
    {...shooter,hit:3,strength:5,attacks:8},{...blade,hit:3,strength:4,attacks:8}]}]});
for(const mode of ['до срока с улучшением','до срока без улучшения','до срока через туннель','R2 без улучшения'] as const)
test('ФРАКЦИЯ-02 Vanguard Intellect | '+mode,async({browser,baseURL})=>{
  const enhancement=mode.includes('без')?trygonFaction1:enhancedTrygon2('Vanguard Intellect');
  const s=seed([enhancement],[foe],[0,45],{phase:1,round:mode.startsWith('R2')?2:1,
    layout:reserveBoard,setup:reserveForms([0],[0]),rosterDetachments:subFaction2,armyFactions:{1:'Tyranids'},
    tunnelMarkers:{test:{owner:1,position:{x:24,y:19}}},scores:{1:cp(0),2:cp(0)}});
  s.models![0].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const command={...reservesAct('1-0-0-0',24),...(mode.endsWith('туннель')?{tunnelMarker:'test'}:{})};
    if(mode==='до срока без улучшения'||mode.endsWith('туннель')){
      await liveBlocked(a,live,command,/первом|раунд|Tunnel Marker/i);
      expect(live.current().snapshot.models![0].position).toBeNull();
    }else{
      await liveOK(a,live,command);
      expect(live.current().snapshot.arrivals?.['1-0']?.deepStrike).toBe(true);
      await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
    }
  });
});

for(const mode of ['ближний бой','стрельба'] as const)for(const upgrade of [false,true])
test('ФРАКЦИЯ-02 Trygon Prime | '+mode+' '+(upgrade?'есть':'нет'),async({browser,baseURL})=>{
  const melee=mode==='ближний бой';
  const source=enhancedTrygon2('Trygon Prime');
  if(!upgrade)source.enhancements=[];
  const s=seed([source],[profile('T5 цель',['INFANTRY'],{toughness:5,wounds:80})],[20,melee?21.6:26],
    {phase:melee?4:2,rosterDetachments:subFaction2,armyFactions:{1:'Tyranids'},scores:{1:cp(0),2:cp(0)},
      ...(melee?{fightMovement:fightSteps}:{})});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(melee?1:0),...(melee?{mode:'melee'}:{})});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot?.dicePools?.[0];
    expect(pool?.hit.threshold).toBe(melee&&upgrade?2:3);
    expect(pool?.wound.threshold).toBe(melee?(upgrade?3:5):4);
  });
});

test('ФРАКЦИЯ-02 Tremor Senses | 3 своих отряда сверх резерва, но не четвёртый',async({browser,baseURL})=>{
  const member={...profile('Дружественный отряд',['TYRANIDS','INFANTRY']),points:100};
  const s=seed([enhancedTrygon2('Tremor Senses'),member,member,member,member,member,member],[foe],[4,5,6,7,8,0,0,54],
    {phase:0,firstPlayer:undefined,layout:reserveBoard,rosterDetachments:subFaction2,armyFactions:{1:'Tyranids'},
    setup:{...reserveForms([5,6]),redeployment:{next:1,passes:0}},scores:{1:cp(0),2:cp(0)}});
  s.models![5].position=null;s.models![6].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const begin={type:'beginDatasheetRedeploy',id:'1-0-0-0',rule:'Tremor Senses'};
    const reserve=(id:string)=>({type:'datasheetRedeployToReserves',id});
    await liveBlocked(b,live,begin,/передислокац|очередь/i);
    await liveOK(a,live,begin);
    expect(live.current().snapshot.setup?.redeployment?.plan?.limit).toBe(3);
    await liveBlocked(a,live,reserve('2-0-0-0'),/допустимый|передислокац/i);
    for(const index of [1,2,3])await liveOK(a,live,reserve('1-'+index+'-0-0'));
    await liveBlocked(a,live,reserve('1-4-0-0'),/допустимый|передислокац/i);
    await liveOK(a,live,{type:'finishDatasheetRedeploy'});
    expect(live.current().snapshot.setup?.formations?.[1]?.reserves.slice().sort()).toEqual([1,2,3,5,6]);
    expect(live.current().snapshot.models![4].position?.x).toBe(8);
  });
});

test('ФРАКЦИЯ-02 Subterranean Assault | два Trygon получают Character, только один Warlord',async({browser,baseURL})=>{
  const trygon={...trygonFaction1,points:180,models:[{...trygonFaction1.models[0],keywords:[...trygonFaction1.models[0].keywords,'TRYGON']}]};
  const mawloc={...mawlocFaction1,points:160};
  const s=seed([trygon,trygon,trygon,mawloc],[{...foe,points:100}],[0,0,0,0,0],{phase:0,firstPlayer:undefined,
    layout:reserveBoard,missions:{pack:{...vitalPack,stagedSelection:false},queued:[]},
    setup:{sideWinner:1,defender:1,ready:[]},rosterDetachments:subFaction2,armyFactions:{1:'Tyranids'}});
  s.models!.forEach(model=>{model.position=null;});
  const formation=(trygonCharacters:string[],trygonWarlord?:string)=>({type:'declareFormation',formation:{reserves:[],passengers:[],pointLimit:1000,trygonCharacters,trygonWarlord}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,formation(['1-0-0-0','1-3-0-0']),/Subterranean Assault/);
    await liveBlocked(a,live,formation(['1-0-0-0','1-1-0-0'],'1-2-0-0'),/Subterranean Assault/);
    await liveOK(a,live,formation(['1-0-0-0','1-1-0-0'],'1-1-0-0'));
    await liveOK(b,live,formation([]));
    const keywords=live.current().snapshot.models!.filter(m=>m.owner===1).map(m=>m.keywords??[]);
    expect(keywords.map(k=>k.includes('CHARACTER'))).toEqual([true,true,false,false]);
    expect(keywords.map(k=>k.includes('WARLORD'))).toEqual([false,true,false,false]);
  });
});

for(const used of [false,true])test('ФРАКЦИЯ-02 Synaptic Strategy | '+(used?'не повторяется в другом раунде':'после обычного Rapid Ingress и без расхода CP'),async({browser,baseURL})=>{
  const s=seed([dropper,enhancedTrygon2('Synaptic Strategy')],[foe],[0,0,45],{
    phase:1,active:2,round:used?3:2,layout:reserveBoard,setup:reserveForms([0,1],[0,1]),rosterDetachments:subFaction2,
    armyFactions:{1:'Tyranids'},pending:{type:'transition',reaction:1,approvals:[]},scores:{1:cp(used?1:2),2:cp(0)},
    ...(used?{rapidIngressUses:{'1:Synaptic Strategy':'battle'}}:{})});
  s.models!.slice(0,2).forEach(m=>{m.position=null;});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const ordinary={...reservesAct('1-0-0-0',12),rapidIngress:{rule:'normal'}};
    const free={...reservesAct('1-1-0-0',20),rapidIngress:{rule:'synaptic'}};
    await liveBlocked(a,live,{...ordinary,rapidIngress:{rule:'synaptic'}},/Rapid Ingress/i);
    if(used){
      await liveBlocked(a,live,free,/Rapid Ingress/i);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    }else{
      await liveOK(a,live,ordinary);
      const cpAfterOrdinary=live.current().snapshot.scores?.[1]?.cp;
      expect(cpAfterOrdinary).toBe(1);
      await liveBlocked(a,live,{...free,rapidIngress:{rule:'normal'}},/Rapid Ingress/i);
      await liveOK(a,live,free);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(cpAfterOrdinary);
      expect(live.current().snapshot.rapidIngressUses?.['1:Synaptic Strategy']).toBe('battle');
      expect(live.current().snapshot.pendingTunnelMarker?.unit).toBe('1-1');
      await liveOK(a,live,{type:'placeTunnelMarker',position:{x:21.2,y:19}});
      await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
    }
  });
});

const adaptiveTrygon3=profile('Trygon',['TYRANIDS','TRYGON','MONSTER'],{rules:['Deep Strike'],weapons:[blade]});
for(const mode of ['own','enemy','reserve','embarked','dead','wrong phase'] as const)
test('ФРАКЦИЯ-03 Adaptive Optimisation | '+mode,async({browser,baseURL})=>{
  const s=seed([adaptiveTrygon3,profile('Termagants',['TYRANIDS','INFANTRY']),carrier],[auditResilient],[20,25,17,45],{
    active:mode==='enemy'?2:1,phase:mode==='wrong phase'?1:0,round:2,layout:reserveBoard,
    armyFactions:{1:'Tyranids'},rosterDetachments:subFaction2,setup:reserveForms(mode==='reserve'?[0]:[],mode==='reserve'?[0]:[]),
    scores:{1:cp(4),2:cp(0)}});
  if(mode==='reserve'||mode==='embarked'||mode==='dead')s.models![0].position=null;
  if(mode==='embarked'){
    s.setup!.formations![1]!.passengers=[{unit:0,transport:'1-2-0-0'}];
    s.armies![1]![2].models[0].transport={capacity:4,accepts:['MONSTER']};
  }
  if(mode==='dead')s.models![0].wounds=0;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const apply={type:'useAdaptiveOptimisation',unit:'1-0'};
    await liveBlocked(a,live,{...apply,unit:'1-1'},/Adaptive Optimisation/);
    if(mode==='wrong phase'||mode==='dead'){await liveBlocked(a,live,apply,/Adaptive Optimisation/);return;}
    await liveOK(a,live,apply);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(3);
    expect(live.current().snapshot.rosterStratagemEffects?.['Adaptive Optimisation:1-0']).toBe('6');
    await liveBlocked(a,live,apply,/Adaptive Optimisation/);
    if(mode==='own'||mode==='enemy'){
      for(let i=0;i<12&&!(live.current().snapshot.round===3&&live.current().snapshot.active===1&&live.current().snapshot.phase===0);i++)await advanceAuditPhase(a,b,live);
      expect([live.current().snapshot.round,live.current().snapshot.active,live.current().snapshot.phase]).toEqual([3,1,0]);
      await liveOK(a,live,apply);
      expect(live.current().snapshot.rosterStratagemEffects?.['Adaptive Optimisation:1-0']).toBe('8');
    }
  });
});

for(const where of ['ordinary','marker'] as const)
test('ФРАКЦИЯ-03 Enfilading Emergence | '+where,async({browser,baseURL})=>{
  const gun=profile('Tyranids shooting V',['TYRANIDS','INFANTRY'],{
    weapons:[{...shooter,name:'Control 48',range:48,attacks:36,hit:3,ap:-2}],rules:['Deep Strike']});
  const s=seed([gun,gun],[auditResilient],[0,12,33],{phase:1,round:2,layout:reserveBoard,
    armyFactions:{1:'Tyranids'},rosterDetachments:subFaction2,setup:reserveForms([0],[0]),scores:{1:cp(2),2:cp(0)},
    ...(where==='marker'?{tunnelMarkers:{test:{owner:1 as const,position:{x:21,y:19}}}}:{})});
  s.models![0].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use={type:'useSubterraneanArrivalStratagem',rule:'Enfilading Emergence',unit:'1-0'};
    await liveOK(a,live,{...reservesAct('1-0-0-0',20),...(where==='marker'?{tunnelMarker:'test'}:{})});
    await liveBlocked(a,live,use,/Enfilading Emergence/);
    await liveOK(a,live,{type:'request'});
    await liveBlocked(a,live,{...use,unit:'1-1'},/Enfilading Emergence/);
    await liveOK(a,live,use);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await liveBlocked(a,live,use,/Enfilading Emergence/);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(2);
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const result=live.current().snapshot.lastShot?.dicePools?.[0];
    const rerolls=new Map(result?.hitRerolls?.map(r=>[r.index,r.value]));
    expect(result?.extraHits).toBe(result?.hit.rolls.filter((r,i)=>(rerolls.get(i)??r)===6).length);
  });
});

for(const mode of ['boundary','outside','infantry','nonarrival'] as const)
test('ФРАКЦИЯ-03 Swarming Assault | '+mode,async({browser,baseURL})=>{
  const monster=mode==='infantry'?profile('Model V',['TYRANIDS','INFANTRY']):adaptiveTrygon3;
  const runner=profile('Charging V',['TYRANIDS','INFANTRY']);
  const x=mode==='outside'?27.05:27;
  const s=seed([monster,runner],[auditResilient],[20,x,34],{phase:3,round:2,
    armyFactions:{1:'Tyranids'},rosterDetachments:subFaction2,setup:reserveForms([]),scores:{1:cp(1),2:cp(0)},
    ...(mode!=='nonarrival'?{arrivals:{'1-0':{round:2,active:1,phase:1,method:'reserve'}}}:{})});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use={type:'useSubterraneanArrivalStratagem',rule:'Swarming Assault',unit:'1-0'};
    if(mode==='infantry'||mode==='nonarrival'){await liveBlocked(a,live,use,/Swarming Assault/);return;}
    await liveOK(a,live,use);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
    await liveBlocked(a,live,use,/Swarming Assault/);
    await liveOK(a,live,{type:'rollCharge',id:'1-1-0-0',targets:['2-0']});
    const reroll={type:'rerollCharge',id:'1-1-0-0'};
    if(mode==='boundary'){
      await liveOK(a,live,reroll);
      expect(live.current().events.at(-1)?.label).toMatch(/Swarming Assault/);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
      await liveBlocked(a,live,reroll,/Переброс чарджа/);
    }else await liveBlocked(a,live,reroll,/Переброс чарджа/);
  });
});

for(const mode of ['normal','engaged'] as const)test('ФРАКЦИЯ-03 Tunnel Network | '+mode,async({browser,baseURL})=>{
  const s=seed([mawlocFaction1],[auditResilient],[10,mode==='normal'?34:11.7],{phase:1,round:2,
    armyFactions:{1:'Tyranids'},rosterDetachments:subFaction2,setup:reserveForms([]),scores:{1:cp(2),2:cp(0)},
    tunnelMarkers:{entry:{owner:1,position:{x:10,y:18}},exit:{owner:1,position:{x:24,y:19}},
      foreign:{owner:2,position:{x:38,y:19}}}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=(x:number,destination='exit')=>({type:'useTunnelNetwork',unit:'1-0',origin:'entry',destination,
      placements:[{id:'1-0-0-0',position:{x,y:19}}]});
    await liveBlocked(a,live,use(26.8),/Tunnel Network/);
    await liveOK(a,live,{type:'request'});
    if(mode==='engaged'){await liveBlocked(a,live,use(26.8),/Tunnel Network/);return;}
    await liveBlocked(a,live,use(26.8,'entry'),/Tunnel Network/);
    await liveBlocked(a,live,use(38,'foreign'),/Tunnel Network/);
    await liveBlocked(a,live,use(27),/больше 6″/);
    await liveBlocked(a,live,use(14),/целиком.*9″/);
    await liveOK(a,live,use(26.8));
    const after=live.current().snapshot;
    expect(after.models![0].position?.x).toBe(26.8);
    expect(after.models![1].wounds).toBe(100);expect(after.arrivals?.['1-0']).toBeUndefined();
    expect(after.scores?.[1]?.cp).toBe(1);
    expect(live.current().events.at(-1)?.label).not.toMatch(/Terror From The Deep/i);
    await liveBlocked(a,live,use(26.8),/Tunnel Network/);
  });
});

const auditVSetup=(passengers:{unit:number,transport:string}[]=[],reserves:number[]=[])=>({
  sideWinner:1 as const,defender:1 as const,ready:[1 as const,2 as const],
  formations:{1:{reserves,passengers},2:{reserves:[],passengers:[]}}
});
for(const arrival of ['reserve','transport','already present'] as const)
test('ФРАКЦИЯ-03 Replenishing Swarms [01.02.03] Replenishing Swarms '+arrival,async({browser,baseURL})=>{
  const gaunts=profile('Termagants',['TYRANIDS','INFANTRY'],{count:3,wounds:1});
  const s=seed([gaunts,carrier],[auditResilient],[4,5.3,0,3,40],{phase:1,round:2,layout:reserveBoard,
    rosterDetachments:{1:['Subterranean Assault']},scores:{1:cp(2),2:cp(0)},
    setup:arrival==='reserve'?auditVSetup([], [0]):
      arrival==='transport'?auditVSetup([{unit:0,transport:'1-1-0-0'}]):auditVSetup(),
    tunnelMarkers:{testV:{owner:1,position:{x:5,y:22}}}});
  s.models![2].wounds=0;s.models![2].position=null;
  if(arrival!=='already present'){s.models![0].position=null;s.models![1].position=null;}
  if(arrival==='transport'){s.models![3].position={x:4.7,y:16.75};}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(arrival!=='already present'){
      await liveOK(a,live,{type:'arriveUnit',id:'1-0-0-0',...(arrival==='transport'?{mode:'tactical'}:{}),
        placements:[{id:'1-0-0-0',position:{x:4,y:19}},{id:'1-0-0-1',position:{x:5.3,y:19}}]});
      expect(live.current().snapshot.arrivals?.['1-0']?.method).toBe(arrival);
      await liveBlocked(a,live,{type:'useReplenishingSwarms',unit:'1-0'},/Replenishing Swarms|начавш/);
      expect(live.current().snapshot.models![2].wounds).toBe(0);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
    }else {
      await liveOK(a,live,{type:'useReplenishingSwarms',unit:'1-0'});
      await liveOK(a,live,{type:'resolveReanimation',unit:'1-0',target:'1-0-0-2',position:{x:4.65,y:20.4}});
      expect(live.current().snapshot.models![2].wounds).toBe(1);
      await expect(b.locator('[data-board-model="1-0-0-2"]')).toBeVisible();
    }
  });
});

test('ФРАКЦИЯ-03 Replenishing цикл [01.02.03] Только со следующей фазы прибывшие модели становятся опорой',async({browser,baseURL})=>{
  const gaunts=profile('Termagants',['TYRANIDS','INFANTRY'],{count:3,wounds:1});
  const s=seed([gaunts],[auditResilient],[4,5.3,0,40],{phase:0,round:2,layout:reserveBoard,
    rosterDetachments:{1:['Subterranean Assault']},scores:{1:cp(4),2:cp(0)},
    setup:auditVSetup([], [0]),tunnelMarkers:{testV:{owner:1,position:{x:5,y:22}}}});
  for(const m of s.models!.slice(0,3))m.position=null;
  s.models![2].wounds=0;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.revivalPhaseStart?.models).not.toContain('1-0-0-0');
    await liveOK(a,live,{type:'arriveUnit',id:'1-0-0-0',placements:[
      {id:'1-0-0-0',position:{x:4,y:19}},{id:'1-0-0-1',position:{x:5.3,y:19}}]});
    await liveBlocked(a,live,{type:'useReplenishingSwarms',unit:'1-0'},/Replenishing Swarms/);
    for(let i=0;i<15&&!(live.current().snapshot.round===3&&live.current().snapshot.active===1&&live.current().snapshot.phase===1);i++)
      await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.revivalPhaseStart).toMatchObject({phase:'3:1:1',models:expect.arrayContaining(['1-0-0-0','1-0-0-1'])});
    await liveOK(a,live,{type:'useReplenishingSwarms',unit:'1-0'});
    await liveOK(a,live,{type:'resolveReanimation',unit:'1-0',target:'1-0-0-2',position:{x:4.65,y:20.4}});
    expect(live.current().snapshot.models![2].wounds).toBe(1);
    await expect(b.locator('[data-board-model="1-0-0-2"]')).toBeVisible();
  });
});

for(const mode of ['active','expired','offboard'] as const)test('ФРАКЦИЯ-03 Adaptive Optimisation | сила союзника '+mode,async({browser,baseURL})=>{
  const claw={...blade,hit:2,attacks:8,strength:3};
  const source=profile('Hormagaunts V',['TYRANIDS','INFANTRY'],{weapons:[claw]});
  const target=profile('Контрольный T4 V',['INFANTRY'],{toughness:4,wounds:70});
  const s=seed([source,adaptiveTrygon3],[target],[20,27,21.6],{phase:4,round:2,
    fightMovement:{...fightSteps,phase:'2:1:4'},armyFactions:{1:'Tyranids'},rosterDetachments:subFaction2,
    rosterStratagemEffects:{'Adaptive Optimisation:1-1':mode==='expired'?'4':'6'},
    setup:reserveForms(mode==='offboard'?[1]:[])});
  if(mode==='offboard')s.models![1].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),mode:'melee'});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.wound.threshold).toBe(mode==='active'?4:5);
  });
});

for(const mode of ['pair','single','engaged'] as const)test('ФРАКЦИЯ-03 Retreat Below | '+mode,async({browser,baseURL})=>{
  const burrower=profile('Burrower V',['TYRANIDS','INFANTRY','BURROWER'],{rules:['Deep Strike']});
  const plainV=profile('Termagants',['TYRANIDS','INFANTRY']);
  const s=seed([burrower,burrower,plainV],[auditResilient],[12,mode==='engaged'?25:16,20,mode==='engaged'?13.6:38],{phase:4,active:2,round:2,
    fightMovement:{...fightSteps,phase:'2:2:4',consolidate:{passes:[1,2],moved:[]}},
    fighting:{phase:'2:2:4',used:['1-0','2-0']},armyFactions:{1:'Tyranids'},rosterDetachments:subFaction2,
    setup:reserveForms([]),scores:{1:cp(mode==='engaged'?1:2),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=(units:string[])=>({type:'useRetreatBelow',units});
    await liveBlocked(a,live,use(['1-0']),/Retreat Below/);
    if(mode==='engaged'){
      // A genuine end-of-turn state after both sides have finished fighting and consolidating.
      // Pass via normal phase actions; no attack required for these fixture profiles.
      for(let i=0;i<2&& !isEndTurn(live.current().snapshot.pending);i++)await advanceAuditPhase(a,b,live);
    }else await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.pending).toMatchObject({endTurn:true});
    await liveBlocked(a,live,use(['1-1','1-2']),/Retreat Below/);
    if(mode==='engaged'){await liveBlocked(a,live,use(['1-0']),/Retreat Below/);return;}
    const units=mode==='pair'?['1-0','1-1']:['1-2'];
    await liveOK(a,live,use(units));
    expect(live.current().snapshot.setup?.formations?.[1]?.reserves).toEqual(mode==='pair'?[0,1]:[2]);
    const models=live.current().snapshot.models!;
    for(const unit of units)expect(models.find(x=>x.id.startsWith(unit+'-'))?.position).toBeNull();
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await liveBlocked(a,live,use(mode==='pair'?['1-2']:['1-0']),/Retreat Below/);
  });
});

test('ФРАКЦИЯ-03 Adaptive Optimisation | кнопка для Mawloc в резерве',async({browser,baseURL})=>{
  const mawloc=profile('Mawloc',['TYRANIDS','MAWLOC','MONSTER'],{rules:['Deep Strike']});
  const s=seed([mawloc],[auditResilient],[0,40],{phase:0,round:2,armyFactions:{1:'Tyranids'},
    rosterDetachments:subFaction2,setup:reserveForms([0],[0]),scores:{1:cp(2),2:cp(0)}});
  s.models![0].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await a.getByRole('button',{name:'Adaptive Optimisation · 1 CP',exact:true}).click();
    const dialog=a.getByRole('dialog',{name:'Adaptive Optimisation',exact:true});
    await dialog.getByRole('button',{name:'Mawloc · 1 CP',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await advanceAuditPhase(a,b,live);
    await liveOK(a,live,reservesAct('1-0-0-0',20));
    await expect(a.getByRole('status').filter({hasText:'Mawloc · Synapse (Adaptive Optimisation)'})).toBeVisible();
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
  });
});

for(const x of [28.8,29.4])test('ФРАКЦИЯ-03 Replenishing Swarms | лечение '+x,async({browser,baseURL})=>{
  const s=seed([adaptiveTrygon3],[auditResilient],[x,42],{phase:1,round:2,armyFactions:{1:'Tyranids'},
    rosterDetachments:subFaction2,setup:reserveForms([]),scores:{1:cp(2),2:cp(0)},
    tunnelMarkers:{test:{owner:1,position:{x:20,y:19}}}});
  s.models![0].wounds=2;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action={type:'useReplenishingSwarms',unit:'1-0',heal:'1-0-0-0'};
    if(x===29.4){await liveBlocked(a,live,action,/Replenishing Swarms/);return;}
    await liveOK(a,live,action);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    expect(live.current().snapshot.models![0].wounds).toBeGreaterThanOrEqual(4);
    expect(live.current().snapshot.models![0].wounds).toBeLessThanOrEqual(6);
  });
});

for(const boosted of [false,true])test('ФРАКЦИЯ-03 Enfilading Emergence | укрытие '+boosted,async({browser,baseURL})=>{
  const gun=profile('Control V',['TYRANIDS','INFANTRY'],{
    weapons:[{...shooter,name:'Control 48',range:48,attacks:48,hit:3,ap:-2,strength:12}]});
  const victim=profile('Cover V',['INFANTRY'],{save:4,toughness:4,wounds:120});
  const s=seed([gun],[victim],[14,24],{phase:2,round:2,
    layout:{...plain,terrainAreas:[rect(22.4,15,7,11)],terrain:[lightFeature]},
    armyFactions:{1:'Tyranids'},rosterDetachments:subFaction2,
    ...(boosted?{rosterStratagemEffects:{'Enfilading Emergence:1-0':'4'}}:{})});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot?.dicePools?.[0];
    expect(pool?.saves.length).toBeGreaterThan(0);
    expect(pool?.saves[0].threshold).toBe(6);
    expect(pool?.hit.threshold).toBe(boosted?3:4);
  });
});

for(const mode of ['deep','marker','engaged','own'] as const)test('ФРАКЦИЯ-04 Death From Below | '+mode,async({browser,baseURL})=>{
  const rav=profile('Raveners',['TYRANIDS','INFANTRY','BURROWERS'],{wounds:3,rules:['Deep Strike','Death From Below']});
  const s=seed([rav],[foe],[21,mode==='engaged'?22.7:41],{phase:4,round:2,active:mode==='own'?1:2,
    armyFactions:{1:'Tyranids'},rosterDetachments:subFaction2,setup:reserveForms([]),layout:reserveBoard,
    tunnelMarkers:{exit:{owner:1,position:{x:29,y:19}}},scores:{1:cp(0),2:cp(0)},
    fightMovement:{...fightSteps,phase:mode==='own'?'2:1:4':'2:2:4',consolidate:{passes:[1,2],moved:[]}},
    ...(mode==='engaged'?{fighting:{phase:'2:2:4',used:['1-0','2-0']}}:{})});
  s.models![0].wounds=2;
  const send={type:'returnToReserves',id:'1-0-0-0',mode:'deepStrike',source:{kind:'datasheet',rule:'Death From Below'}};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,send,/Death From Below/);
    await advanceAuditPhase(a,b,live);
    if(mode==='engaged'||mode==='own'){
      await liveBlocked(a,live,send,/Death From Below/);return;
    }
    expect(live.current().snapshot.pending).toMatchObject({endTurn:true});
    await liveOK(a,live,send);
    expect(live.current().snapshot.models![0]).toMatchObject({wounds:2,position:null});
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
    await advanceAuditPhase(a,b,live);
    expect([live.current().snapshot.round,live.current().snapshot.active,live.current().snapshot.phase]).toEqual([3,1,0]);
    await advanceAuditPhase(a,b,live);
    const arrival={...reservesAct('1-0-0-0',mode==='deep'?30:33.9),...(mode==='marker'?{tunnelMarker:'exit'}:{})};
    await liveOK(a,live,arrival);
    expect(live.current().snapshot.arrivals?.['1-0']?.deepStrike).toBe(mode==='deep');
    expect(live.current().snapshot.models![0].wounds).toBe(2);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
  });
});

for(const mode of ['with Synapse','no Synapse','no CP'] as const)test('ФРАКЦИЯ-04 Synaptic Goading | уход из контакта '+mode,async({browser,baseURL})=>{
  const pistol={...shooter,name:'Контрольный пистолет',range:12,hit:null,attacks:20,strength:14,ap:-6,keywords:['Torrent','Pistol']};
  const swarm={name:'Termagants',models:[
    profile('Первая модель',['TYRANIDS','INFANTRY','ENDLESS MULTITUDE'],{wounds:1}).models[0],
    profile('Выжившая',['TYRANIDS','INFANTRY','ENDLESS MULTITUDE'],{wounds:90}).models[0],
  ]};
  const s=seed([profile('Стрелок',['INFANTRY'],{weapons:[pistol]})],[swarm,hiveFaction1],[22.65,21,21,23],{
    phase:2,round:2,armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Unending Swarm']},
    scores:{1:cp(0),2:cp(mode==='no CP'?0:2)},
    layout:{...plain,objectives:[{name:'Ближайшая',marker:{x:16.7,y:19}},{name:'Дальняя',marker:{x:31,y:19}}]}});
  s.models![1].position!.y=19.9;
  s.models![3].position!.y=mode==='no Synapse'?34:24;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.models![1].wounds).toBe(0);
    const go=(objective?:number)=>({type:'useSynapticGoading',unit:'2-0',objective});
    if(mode!=='with Synapse'){
      expect(live.current().snapshot.proximityMove).toBeFalsy();
      await liveBlocked(b,live,go(0),/Synaptic Goading/);return;
    }
    await liveBlocked(b,live,go(1),/Synaptic Goading/);
    await liveBlocked(b,live,go(),/Synaptic Goading/);
    await clearAttackResults(a,b);
    const button=b.getByRole('button',{name:'Synaptic Goading · Termagants → Ближайшая · 1 CP',exact:true});
    await expect(button).toBeVisible();
    await button.click();
    await expect.poll(()=>live.current().snapshot.scores?.[2]?.cp).toBe(1);
    await liveOK(b,live,{type:'acceptProximityMove',unit:'2-0',surgeTarget:'1-0'});
    const option=live.current().snapshot.proximityMove?.options[0];
    expect(option?.surgeObjective).toBe(0);
    await liveOK(b,live,{type:'rerollSynapticGoading',unit:'2-0'});
    await liveBlocked(b,live,{type:'rerollSynapticGoading',unit:'2-0'},/Переброс/);
    const limit=live.current().snapshot.proximityMove?.options[0].limit;
    expect(limit).toBeGreaterThanOrEqual(1);
    const x=Math.max(17.85,21-limit!);
    await liveOK(b,live,{type:'finishProximityMove',unit:'2-0',moves:[{id:'2-0-1-0',position:{x,y:19}}]});
    expect(live.current().snapshot.models![2].position?.x).toBeCloseTo(x,4);
    expect(live.current().snapshot.proximityMove).toBeFalsy();
  });
});

for(const range of [6,6.05])for(const weak of [false,true])test('ФРАКЦИЯ-04 Maleceptor | '+range+'″ '+(weak?'ниже половины':'полный'),async({browser,baseURL})=>{
  const source=profile('Стрелок',['INFANTRY'],{wounds:8,weapons:[{...shooter,attacks:16,strength:5}]});
  const aura=profile('Maleceptor',['TYRANIDS','MONSTER','PSYKER'],{wounds:40,rules:['Encephalic Diffusion']});
  const target=profile('Другая цель',['TYRANIDS','INFANTRY'],{wounds:60,toughness:5});
  const s=seed([source],[aura,target],[20,21+range,34],{phase:2,round:2});
  s.models![2].position!.y=25;
  if(weak)s.models![0].wounds=3;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0,'2-1-0-0'));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot?.dicePools?.[0];
    expect(pool?.hit.threshold).toBe(range===6?4:3);
    expect(pool?.wound.threshold).toBe(range===6&&weak?5:4);
  });
});

test('ФРАКЦИЯ-04 Biovore | Seed Spore Mines не раскрывает отряд',async({browser,baseURL})=>{
  const bio=profile('Biovore',['TYRANIDS','INFANTRY'],{rules:['Seed Spore Mines'],weapons:[shooter]});
  const hiddenArea={...plain,terrainAreas:[rect(18,16,5,7)],terrain:[{...lightFeature,polygon:rect(20,21,1,1)}]};
  const s=seed([bio],[rifle],[20,38],{phase:2,round:2,layout:hiddenArea,armyFactions:{1:'Tyranids'}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'seedSporeMines',id:'1-0-0-0',positions:[{x:27,y:24}]});
    const after=live.current().snapshot;
    expect(after.models!.find(m=>m.unit==='Spore Mines')?.position).toMatchObject({x:27,y:24});
    expect(after.lastRangedAttackTurn?.['1-0']).toBeUndefined();
    await advanceAuditPhase(a,b,live);
    for(let i=0;i<6&&!(live.current().snapshot.active===2&&live.current().snapshot.phase===2);i++)await advanceAuditPhase(a,b,live);
    expect([live.current().snapshot.active,live.current().snapshot.phase]).toEqual([2,2]);
    await liveBlocked(b,live,auditShotW(0,'1-0-0-0','2-0-0-0'),/видим|обнаружен/i);
  });
});

test('ФРАКЦИЯ-04 КУБИКИ Terror From The Deep | 1, 3, 5 и порог 12″',async({browser,baseURL})=>{
  const s=seed([mawlocFaction1],[foe,foe,foe,foe],[0,30,20,33,6.95],{phase:1,round:2,
    scores:{1:cp(0),2:cp(0)},armyFactions:{1:'Tyranids'},layout:reserveBoard,setup:reserveForms([0],[0])});
  s.models![0].position=null;s.models![2].position!.y=30;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,reservesAct('1-0-0-0',20));
    const after=live.current().snapshot;
    expect(after.models!.slice(1).map(m=>m.wounds)).toEqual([8,6,5,8]);
    expect(live.current().events.at(-1)?.label).toMatch(/2-0: 1 → 0, 2-1: 3 → 2, 2-2: 5 → 3/);
    const rolls=after.battleShockResults?.map(r=>r.unit)??[];
    expect([...rolls,...(after.forcedMoraleWindow?.tests.map(t=>t.unit)??[])]).toEqual(['2-2']);
  });
});

for(const killFirst of [true,false])test('ФРАКЦИЯ-04 КУБИКИ Maleceptor | раздельная атака '+killFirst,async({browser,baseURL})=>{
  const w1={...shooter,name:'Смертельный пул',attacks:28,strength:16,ap:-6,damage:3,hit:null,keywords:['Torrent']};
  const w2={...shooter,name:'Контрольный пул',attacks:14,strength:5};
  const source=profile('Стрелок',['INFANTRY'],{wounds:8,weapons:[w1,w2]});
  const aura=profile('Maleceptor',['TYRANIDS','MONSTER','PSYKER'],{wounds:1,rules:['Encephalic Diffusion']});
  const other=profile('Другая цель',['TYRANIDS','INFANTRY'],{wounds:90,toughness:5});
  const s=seed([source],[aura,other],[20,27,34],{phase:2,round:2});
  s.models![2].position!.y=25;s.models![0].wounds=3;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const kill={attacker:'1-0-0-0',target:'2-0-0-0',weapon:0};
    const probe={attacker:'1-0-0-0',target:'2-1-0-0',weapon:1};
    await liveOK(a,live,{type:'proposeShot',...(killFirst?kill:probe),additionalWeapons:[killFirst?probe:kill]});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const after=live.current().snapshot;
    expect(after.models![1].wounds).toBe(0);
    const pool=after.lastShot?.dicePools?.[killFirst?1:0];
    expect(pool?.hit.threshold).toBe(killFirst?3:4);
    expect(pool?.wound.threshold).toBe(killFirst?4:5);
  });
});

const rapid05=(unit='2-0')=>({type:'useRosterStratagem',rule:'Rapid Regeneration',units:[unit]});
for(const range of [6,6.05])test('ФРАКЦИЯ-05 Rapid Regeneration | целевая атака и Synapse '+range,async({browser,baseURL})=>{
  const w={...shooter,attacks:12,range:24,hit:null,strength:14,ap:-6,keywords:['Torrent']};
  const gunner=profile('Стрелок',['INFANTRY'],{weapons:[w]});
  const target=profile('Тестовые Termagants',['TYRANIDS','INFANTRY'],{wounds:90});
  const source=profile('Источник Synapse',['TYRANIDS','SYNAPSE']);
  const s=seed([gunner,gunner],[target,source],[12,12,23,24+range],{
    phase:2,round:2,armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Invasion Fleet']},scores:{1:cp(0),2:cp(2)}});
  s.models![1].position!.y=22;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(b,live,rapid05(),/Rapid Regeneration/);
    await liveOK(a,live,auditShotW(0));
    await liveBlocked(b,live,rapid05('2-1'),/Rapid Regeneration/);
    const button=b.getByRole('button',{name:/Rapid Regeneration · Тестовые Termagants · 1 CP/});
    await expect(button).toBeVisible();
    await button.click();
    await expect.poll(()=>live.current().snapshot.scores?.[2]?.cp).toBe(1);
    await liveBlocked(b,live,rapid05(),/Rapid Regeneration/);
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const fnp=range===6?5:6;
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.feelNoPain).toEqual(expect.arrayContaining([expect.objectContaining({id:'2-0-0-0',threshold:fnp})]));
    await clearAttackResults(a,b);
    await liveOK(a,live,auditShotW(0,'2-0-0-0','1-1-0-0'));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live,2);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.feelNoPain).toEqual(expect.arrayContaining([expect.objectContaining({id:'2-0-0-0',threshold:fnp})]));
  });
});

test('ФРАКЦИЯ-05 КУБИКИ Doombolt | Rapid Regeneration не отвечает на ритуал',async({browser,baseURL})=>{
  const sorcerer=profile('Sorcerer',['THOUSAND SONS','PSYKER','CHARACTER','INFANTRY'],{rules:['Cabal of Sorcerers']});
  const target=profile('Цель Doombolt',['TYRANIDS','INFANTRY'],{wounds:30,count:2});
  const s=seed([sorcerer],[target,hiveFaction1],[15,22,23.1,25],{phase:2,phaseOpening:'1:1:2',
    armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Invasion Fleet']},scores:{1:cp(0),2:cp(1)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'startCabalRitual',rule:'Doombolt',id:'1-0-0-0'});
    await liveOK(a,live,{type:'resolveCabalTest',channel:false});
    expect(live.current().snapshot.cabalRitual?.total).toBe(8);
    await liveOK(a,live,{type:'chooseCabalTarget',target:'2-0',visible:true});
    expect(live.current().snapshot.floatingDeathDamage?.wounds).toBe(2);
    await expect(b.getByRole('button',{name:/Rapid Regeneration/})).toHaveCount(0);
    await liveBlocked(b,live,rapid05(),/Rapid Regeneration|Doombolt|рани|потер/i);
    await liveOK(b,live,{type:'allocateFloatingDeath',id:'2-0-0-0'});
    expect(live.current().snapshot.floatingDeathDamage).toBeUndefined();
    expect(live.current().snapshot.models![1].wounds).toBe(28);
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(1);
  });
});

const adapt05=(mode:string)=>({type:'selectHyperAdaptation',mode});
test('ФРАКЦИЯ-05 Hyper-adaptations | окно выбора, игроки выбирают независимо',async({browser,baseURL})=>{
  const s=seed([hiveFaction1],[hiveFaction1],[20,35],{phase:0,round:1,active:2,firstPlayer:2,
    armyFactions:{1:'Tyranids',2:'Tyranids'},rosterDetachments:{1:['Invasion Fleet'],2:['Invasion Fleet']},
    scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(b,live,{type:'request'},/Hyper-adaptation/);
    await a.getByRole('button',{name:/^Swarming Instincts ·/}).click();
    await expect.poll(()=>live.current().snapshot.hyperAdaptations?.[1]).toBe('Swarming Instincts');
    await liveBlocked(a,live,adapt05('Hive Predators'),/Hyper-adaptations/);
    await liveBlocked(b,live,{type:'request'},/Hyper-adaptation/);
    await b.getByRole('button',{name:/^Hyper-aggression ·/}).click();
    await expect.poll(()=>live.current().snapshot.hyperAdaptations).toEqual({1:'Swarming Instincts',2:'Hyper-aggression'});
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(1);
  });
});

for(const [mode,kw] of [['Swarming Instincts','INFANTRY'],['Swarming Instincts','SWARM'],['Swarming Instincts','VEHICLE'],
  ['Hyper-aggression','VEHICLE'],['Hyper-aggression','MONSTER'],['Hyper-aggression','INFANTRY']] as const)
test('ФРАКЦИЯ-05 КУБИКИ Hyper-adaptations | '+mode+' / '+kw,async({browser,baseURL})=>{
  const gun=profile('Стрелок Tyranids',['TYRANIDS','INFANTRY'],{weapons:[{...shooter,attacks:2,ap:-6,strength:5}]});
  const target=profile('Проверяемая цель',[kw],{wounds:60});
  const s=seed([gun],[target],[16,24],{phase:2,round:2,armyFactions:{1:'Tyranids'},
    rosterDetachments:{1:['Invasion Fleet']},hyperAdaptations:{1:mode}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot?.dicePools?.[0];
    expect(pool?.hit.rolls).toEqual([6,6]);
    const sustained=mode==='Swarming Instincts'&&(kw==='INFANTRY'||kw==='SWARM');
    const lethal=mode==='Hyper-aggression'&&(kw==='VEHICLE'||kw==='MONSTER');
    expect(pool?.wound.rolls).toHaveLength(sustained?4:lethal?0:2);
    expect(live.current().snapshot.models![1].wounds).toBe(sustained?56:58);
  });
});

test('ФРАКЦИЯ-05 КУБИКИ Hive Predators | Precision только на Critical Hit',async({browser,baseURL})=>{
  const critical=process.env.QA_DICE_MODE!=='ordinary-hit';
  const gun=profile('Tyranids',['TYRANIDS','INFANTRY'],{weapons:[{...shooter,attacks:1,ap:-6,strength:12}]});
  const s=seed([gun],[auditGuard,auditLeader()],[15,25,28],{phase:2,round:2,armyFactions:{1:'Tyranids'},
    rosterDetachments:{1:['Invasion Fleet']},hyperAdaptations:{1:'Hive Predators'}});
  s.models![2].position!.y=21;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const [source,guard,hero]=s.models!;
    await liveOK(a,live,{...auditShotW(0,guard.id,source.id),allocatePrecision:true});
    await liveOK(b,live,{type:'approve'});
    if(critical){
      await expect.poll(()=>live.current().snapshot.attackRollWindow?.precisionTargets).toEqual([hero.id]);
      await a.getByRole('button',{name:'Псайкер-командир · '+hero.id+' · видимая модель',exact:true}).click();
      await expect.poll(()=>live.current().snapshot.attackRollWindow?.stage).not.toBe('precision');
    }else expect(live.current().snapshot.attackRollWindow?.stage).not.toBe('precision');
    await finishAllocationsU(a,b,live);
    await expect.poll(()=>live.current().snapshot.lastShot?.losses?.[0].id).toBe(critical?hero.id:guard.id);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.hit?.rolls).toEqual([critical?6:5]);
  });
});

test('ФРАКЦИЯ-05 Predatory Imperative | требует исходный выбор, запрещает дубликат',async({browser,baseURL})=>{
  const s=seed([hiveFaction1,profile('Рой 1',['TYRANIDS','INFANTRY']),profile('Рой 2',['TYRANIDS','INFANTRY'])],[foe],
    [20,27,35,45],{phase:0,round:1,armyFactions:{1:'Tyranids'},
      rosterDetachments:{1:['Invasion Fleet']},scores:{1:cp(2),2:cp(0)}});
  const pred=(units:string[],mode='Swarming Instincts')=>({type:'useRosterStratagem',rule:'Predatory Imperative',units,mode});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,pred(['1-0','1-1']),/Predatory Imperative|Hyper-adaptation/);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
    await a.getByRole('button',{name:/^Swarming Instincts ·/}).click();
    await expect.poll(()=>live.current().snapshot.hyperAdaptations?.[1]).toBe('Swarming Instincts');
    await liveBlocked(a,live,pred(['1-0','1-1']),/Hyper-adaptation/);
    await liveBlocked(a,live,pred(['1-1','1-2'],'Hyper-aggression'),/Недопустим.*Predatory Imperative/);
    await liveOK(a,live,pred(['1-0','1-1'],'Hyper-aggression'));
    expect(live.current().snapshot.predatoryImperative).toEqual({
      '1-0':{mode:'Hyper-aggression',turn:2},'1-1':{mode:'Hyper-aggression',turn:2}});
    expect(live.current().snapshot.hyperAdaptations?.[1]).toBe('Swarming Instincts');
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
  });
});

test('ФРАКЦИЯ-05 Rapid Regeneration | окно ближнего боя',async({browser,baseURL})=>{
  const knife={...blade,attacks:20,hit:2,strength:14,ap:-6};
  const gunner=profile('Атакующий',['INFANTRY'],{weapons:[knife]});
  const target=profile('Защищаемый отряд',['TYRANIDS','INFANTRY'],{wounds:90});
  const s=seed([gunner],[target],[20,21],{phase:4,round:2,fightMovement:{...fightSteps,phase:'2:1:4'},
    armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Invasion Fleet']},scores:{1:cp(0),2:cp(1)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),mode:'melee'});
    await liveOK(b,live,rapid05());
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(0);
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.feelNoPain).toEqual(expect.arrayContaining([
      expect.objectContaining({id:'2-0-0-0',threshold:6})]));
  });
});

const pred06=(units:string[],mode='Hyper-aggression')=>({type:'useRosterStratagem',rule:'Predatory Imperative',units,mode});
const endless06=(...units:string[])=>({type:'useRosterStratagem',rule:'Endless Swarm',units});
const surge06=(...units:string[])=>({type:'useAdrenalSurge',units});
const invasion06={armyFactions:{1:'Tyranids'} as const,rosterDetachments:{1:['Invasion Fleet']},
  hyperAdaptations:{1:'Swarming Instincts' as const}};

test('ФРАКЦИЯ-06 КУБИКИ Predatory Imperative | один вне Synapse, атаки, истечение',async({browser,baseURL})=>{
  test.setTimeout(100000);
  const gun=profile('Без Synapse',['TYRANIDS','INFANTRY'],{weapons:[{...shooter,attacks:1,strength:12,ap:-6}]});
  const tank=profile('Техника',['VEHICLE'],{wounds:99});
  const foot=profile('Пехота',['INFANTRY'],{wounds:99});
  const s=seed([gun,gun],[tank,foot],[20,20,29,24],{...invasion06,phase:0,round:2,scores:{1:cp(2),2:cp(1)}});
  s.models![1].position!.y=22;s.models![3].position!.y=26;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,pred06(['1-0']));
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    const attack=async(source:string,target:string,wounds:number)=>{
      const seq=(live.current().snapshot.lastShot?.sequence??0)+1;
      await liveOK(a,live,auditShotW(0,target,source));await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live,seq);
      expect(live.current().snapshot.lastShot?.dicePools?.[0]?.hit.rolls).toEqual([6]);
      expect(live.current().snapshot.lastShot?.dicePools?.[0]?.wound.rolls).toHaveLength(wounds);
      await clearAttackResults(a,b);
    };
    await advanceAuditPhase(a,b,live);await advanceAuditPhase(a,b,live);
    await attack('1-0-0-0','2-0-0-0',0); // Temporary Lethal Hits.
    await attack('1-1-0-0','2-0-0-0',1); // Other unit has no temporary adaptation.
    for(let i=0;i<12&&!(live.current().snapshot.round===3&&live.current().snapshot.phase===2);i++)
      await advanceAuditPhase(a,b,live);
    expect([live.current().snapshot.round,live.current().snapshot.active,live.current().snapshot.phase]).toEqual([3,1,2]);
    await attack('1-0-0-0','2-0-0-0',1); // Has expired by next own Shooting.
    await attack('1-1-0-0','2-1-0-0',2); // Permanent Sustained Hits still applies.
  });
});

for(const paid of [false,true])test('ФРАКЦИЯ-06 КУБИКИ Adrenal Surge | WS 6+, unmodified 5, '+paid,async({browser,baseURL})=>{
  const claw=profile('Коготь',['TYRANIDS','INFANTRY'],{weapons:[{...blade,hit:6,attacks:1,strength:12,ap:-6,
    keywords:['Lethal Hits']}]});
  const target=profile('Цель',['INFANTRY'],{wounds:99});
  const s=seed([claw],[target],[20,21],{...invasion06,hyperAdaptations:{1:'Hive Predators'},phase:4,round:2,
    fightMovement:{...fightSteps,phase:'2:1:4'},scores:{1:cp(2),2:cp(1)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(paid){await liveOK(a,live,surge06('1-0'));expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);}
    await liveOK(a,live,{...auditShotW(0),mode:'melee'});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.hit.rolls).toEqual([5]);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.wound.rolls).toHaveLength(0);
    expect(live.current().snapshot.models![1].wounds).toBe(paid?98:99);
  });
});

test('ФРАКЦИЯ-06 Adrenal Surge | два в Synapse, нельзя добавить третьего и повторить',async({browser,baseURL})=>{
  const beast=profile('Боец',['TYRANIDS','INFANTRY'],{weapons:[blade]});
  const syn=profile('Synapse',['TYRANIDS','INFANTRY','SYNAPSE'],{weapons:[blade]});
  const s=seed([syn,beast,beast],[foe,foe,foe],[20,27,36,21,28,37],{...invasion06,phase:4,round:2,
    fightMovement:{...fightSteps,phase:'2:1:4'},scores:{1:cp(5),2:cp(1)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,surge06('1-1','1-2'),/Adrenal Surge/);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(5);
    await liveOK(a,live,surge06('1-0','1-1'));
    expect(live.current().snapshot.adrenalSurge).toEqual({'1-0':'2:1:4','1-1':'2:1:4'});
    await liveBlocked(a,live,surge06('1-2'),/Adrenal Surge/);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(3);
  });
});

for(const outside of [true,false])test('ФРАКЦИЯ-06 Endless Swarm | полноценный возврат, без лечения, один вне Synapse '+outside,async({browser,baseURL})=>{
  const swarm=profile('Модели роя',['TYRANIDS','INFANTRY','ENDLESS MULTITUDE'],{count:3});
  const syn=profile('Synapse',['TYRANIDS','INFANTRY','SYNAPSE']);
  const s=seed([swarm,swarm,syn],[foe],[20,20,20,outside?30:22,30,30,18,47],
    {...invasion06,phase:0,round:2,scores:{1:cp(2),2:cp(1)}});
  for(const idx of [1,4]){s.models![idx].wounds=0;s.models![idx].position=null;}
  s.models![2].position!.y=20.25;s.models![2].wounds=3;s.models![5].position!.y=20.25;
  if(!outside)s.models![5].position!.x=22;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,endless06('1-2'),/Endless Swarm/);
    if(outside)await liveBlocked(a,live,endless06('1-0','1-1'),/Endless Swarm/);
    await liveOK(a,live,outside?endless06('1-1'):endless06('1-0','1-1'));
    const before=live.current().snapshot;
    expect(before.scores?.[1]?.cp).toBe(1);
    expect(before.reanimation?.queue.map(r=>r.unit)).toEqual(outside?['1-1']:['1-0','1-1']);
    expect(before.reanimation?.queue.every(r=>r.remaining>=4&&r.remaining<=6)).toBe(true);
    if(!outside){
      await liveBlocked(a,live,{type:'resolveReanimation',unit:'1-0',target:s.models![2].id},/выберите допустимую модель/i);
      await liveOK(a,live,{type:'resolveReanimation',unit:'1-0',target:s.models![1].id,position:{x:20,y:21.5}});
    }
    await liveOK(a,live,{type:'resolveReanimation',unit:'1-1',target:s.models![4].id,position:{x:outside?30:22,y:21.5}});
    const end=live.current().snapshot;
    expect(end.models!.slice(0,6).map(m=>m.wounds)).toEqual([8,outside?0:8,3,8,8,8]);
    expect(end.reanimation).toBeUndefined();
    await liveBlocked(a,live,endless06('1-1'),/Endless Swarm/);
  });
});

for(const mode of ['active','offboard','decline','retarget'] as const)
test('ФРАКЦИЯ-06 КУБИКИ Hunting Grounds | Sigil без указания резервов, '+mode,async({browser,baseURL})=>{
  const hunter={...profile('Носитель Hunting Grounds',['TYRANIDS','INFANTRY','CHARACTER'],{
    weapons:[{...auditCarbine,range:36}]}),enhancements:['Hunting Grounds']};
  const source=profile('Стрелок Tyranids',['TYRANIDS','INFANTRY'],{weapons:[{...auditCarbine,range:36},{...auditCarbine,name:'Второе оружие',range:36}]});
  const sigil={...profile('Brotherhood Champion',['GREY KNIGHTS','INFANTRY','CHARACTER'],{wounds:75}),
    enhancements:['Sigil of Exigence']};
  const retarget=mode==='retarget';
  const x=retarget?54:30;
  const s=seed([source,hunter],retarget?[sigil,auditQTarget]:[sigil],retarget?[13,13,25,24]:[13,13,25],{phase:2,round:2,armyFactions:{1:'Tyranids',2:'Grey Knights'},
    rosterDetachments:{1:['Vanguard Onslaught'],2:['Sanctic Spearhead']},scores:{1:cp(0),2:cp(0)}});
  s.models![1].position=mode==='offboard'?null:{x:13,y:16};
  if(retarget)s.models![3].position!.y=22;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),...(retarget?{additionalWeapons:[{attacker:'1-0-0-0',target:'2-1-0-0',weapon:1}]}:{})});
    const id=s.models![2].id;
    await liveOK(b,live,{type:'resolveSigilOfExigence',id,...(mode==='decline'?{}:{placements:[{id,position:{x,y:19}}]})});
    const after=live.current().snapshot;
    const die=process.env.QA_DICE_MODE==='hunting-one'?1:process.env.QA_DICE_MODE==='hunting-two'?2:6;
    const triggered=mode==='active'||retarget;
    expect(after.models![2].position).toEqual({x:mode==='decline'?25:x,y:19});
    const log=live.current().events.at(-1)?.label??'';
    if(triggered)expect(log).toMatch(new RegExp('Hunting Grounds.*D6: '+die));
    else expect(log).not.toContain('Hunting Grounds');
    if(triggered&&die>=2){
      if(after.forcedMoraleWindow)await liveOK(b,live,{type:'rollBattleShock',id,dice:die===2?[2,2]:[6,6]});
      const tested=live.current().snapshot.battleShockResults?.some(r=>r.unit==='2-0') ||
        live.current().events.at(-1)?.label?.includes('Battle-shock');
      expect(tested).toBeTruthy();
      expect(!!live.current().snapshot.models![2].battleShocked).toBe(die===2);
    }else expect(after.forcedMoraleWindow).toBeUndefined();
    if(retarget){
      const {pending}=live.current().snapshot;
      expect(pending?.type==='shot'&&pending.sigilRetarget?.slots[0]?.slot).toBe(0);
      await liveOK(a,live,{type:'resolveSigilRetarget',targets:[]});
    }
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
  });
});

for(const fought of [false,true])test('ФРАКЦИЯ-06 КУБИКИ Death Frenzy | целевая модель уже билась '+fought,async({browser,baseURL})=>{
  const knife={...blade,attacks:1,strength:15,ap:-6,hit:2};
  const killer=profile('Атакующий',['INFANTRY'],{wounds:20,weapons:[knife]});
  const tyranid=profile('Ответный удар',['TYRANIDS','INFANTRY'],{wounds:1,weapons:[knife]});
  const s=seed([killer],[tyranid],[20,21],{phase:4,round:2,fightMovement:{...fightSteps,phase:'2:1:4'},
    fighting:{phase:'2:1:4',eligible:['1-0','2-0'],used:fought?['2-0']:[]},
    armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Invasion Fleet']},hyperAdaptations:{2:'Hive Predators'},
    scores:{1:cp(0),2:cp(1)}});
  const strat={type:'useRosterStratagem',rule:'Death Frenzy',units:['2-0']};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(b,live,strat,/Death Frenzy/);
    await liveOK(a,live,{...auditShotW(0),mode:'melee'});
    await liveOK(b,live,strat);
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(0);
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const after=live.current().snapshot;
    expect(after.models![1].wounds).toBe(0);
    const retained=!fought&&process.env.QA_DICE_MODE!=='frenzy-three';
    expect(after.fightOnDeath??[]).toEqual(retained?['2-0-0-0']:[]);
    if(retained)expect(after.models![1].position).not.toBeNull();
    if(retained){
      await clearAttackResults(a,b);
      await liveOK(b,live,{...auditShotW(0,'1-0-0-0','2-0-0-0'),mode:'melee'});
      await liveOK(a,live,{type:'approve'});
      await finishAllocationsU(b,a,live,2);
      expect(live.current().snapshot.models!.map(m=>m.wounds)).toEqual([19,0]);
      expect(live.current().snapshot.models![1].position).toBeNull();
    }
  });
});

const disruptionBearer06={...profile('Носитель Psychostatic Disruption',['TYRANIDS','INFANTRY','CHARACTER','SYNAPSE']),
  enhancements:['Psychostatic Disruption']};
const ownIngress06=profile('Подкрепление в стратегическом резерве',['INFANTRY']);
const disruption06={armyFactions:{2:'Tyranids'} as const,rosterDetachments:{2:['Synaptic Nexus']},
  layout:reserveBoard,setup:reserveForms([0]),scores:{1:cp(0),2:cp(0)}};

for(const mode of ['exact 12','just outside 12'] as const)
test('ФРАКЦИЯ-06 Psychostatic Disruption | пассивная зона '+mode,async({browser,baseURL})=>{
  const s=seed([ownIngress06],[disruptionBearer06],[0,17],{...disruption06,phase:1,round:3});
  s.models![0].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action=reservesAct('1-0-0-0',mode==='exact 12'?4:3.95);
    if(mode==='exact 12'){
      await liveBlocked(a,live,action,/Psychostatic Disruption|12″/);
      expect(live.current().snapshot.models![0].position).toBeNull();
    }else{
      await liveOK(a,live,action);
      expect(live.current().snapshot.models![0].position).toEqual({x:3.95,y:19});
      expect(live.current().snapshot.psychostaticDisruption).toBeUndefined();
    }
  });
});

for(const must of [true,false])test('ФРАКЦИЯ-06 КУБИКИ Psychostatic Disruption | 3/4 и обязательный Ingress '+must,async({browser,baseURL})=>{
  test.setTimeout(100000);
  const s=seed([ownIngress06],[disruptionBearer06],[0,25],{...disruption06,
    phase:1,round:2,requiredReserveIngress:must?{'1-0':4}:undefined});
  s.models![0].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action=reservesAct('1-0-0-0',4);
    if(must)await liveBlocked(a,live,{type:'request'},/завершите Ingress/i);
    await liveOK(a,live,action);
    expect(live.current().snapshot.psychostaticDisruption?.bearers).toEqual(['2-0-0-0']);
    expect(live.current().snapshot.models![0].position).toBeNull();
    await liveOK(b,live,{type:'resolvePsychostaticDisruption',bearer:'2-0-0-0'});
    expect(live.current().snapshot.psychostaticDisruptionUses?.['2-0-0-0']).toBe(true);
    if(process.env.QA_DICE_MODE==='disruption-three'){
      expect(live.current().snapshot.models![0].position).toEqual({x:4,y:19});
      expect(live.current().snapshot.psychostaticDisruptionBlocks?.['1-0']).toBeUndefined();
      return;
    }
    await liveBlocked(a,live,action,/Arrival blocked this turn/);
    expect(live.current().snapshot.models![0].position).toBeNull();
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(2);
    for(let i=0;i<12&&!(live.current().snapshot.round===3&&live.current().snapshot.active===1&&
      live.current().snapshot.phase===1);i++)await advanceAuditPhase(a,b,live);
    expect([live.current().snapshot.round,live.current().snapshot.active,live.current().snapshot.phase]).toEqual([3,1,1]);
    expect(live.current().snapshot.models![0].position).toBeNull();
    await advanceAuditPhase(a,b,live); // The next movement is not mandatory either.
    expect(live.current().snapshot.phase).toBe(2);
  });
});

for(const mode of ['synapse','within','outside'] as const)test('ФРАКЦИЯ-06 Overrun | 6″ и дистанция цели '+mode,async({browser,baseURL})=>{
  const withSynapse=mode==='synapse';
  const enemyX=withSynapse?27.5:mode==='within'?24:24.05;
  const unit=profile('Консолидирующие Tyranids',['TYRANIDS','INFANTRY',...(withSynapse?['SYNAPSE']:[])],{weapons:[blade]});
  const s=seed([unit],[foe],[20,enemyX],{...invasion06,phase:4,round:2,
    fightMovement:{...fightSteps,phase:'2:1:4',initialEngagement:['1-0']},
    fighting:{phase:'2:1:4',eligible:['1-0'],used:['1-0']},scores:{1:cp(2),2:cp(1)}});
  const move=(x:number)=>({type:'reformUnit',fightMove:'consolidate',id:'1-0-0-0',
    moves:[{id:'1-0-0-0',position:{x,y:19}}]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,move(14),/лимит|3|дистанц|Консолидация/i);
    await liveOK(a,live,{type:'useRosterStratagem',rule:'Overrun',units:['1-0']});
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    if(withSynapse){
      await liveBlocked(a,live,move(13.95),/лимит|6|дистанц/i);
      await liveOK(a,live,move(14));
      expect(live.current().snapshot.models![0].position).toEqual({x:14,y:19});
    }else{
      await liveBlocked(a,live,move(14),/зоне боя|Overrun/);
      const toward={...move(enemyX-1),pileInTargets:['2-0']};
      if(mode==='outside'){
        await liveBlocked(a,live,toward,/точку консолидации|допустим.*цел/i);
        expect(live.current().snapshot.models![0].position?.x).toBe(20);
      }else{
        await liveOK(a,live,toward);
        expect(live.current().snapshot.models![0].position).toEqual({x:23,y:19});
      }
    }
  });
});

for(const kind of ['normal','deep'] as const)test('ФРАКЦИЯ-06 КУБИКИ Hunting Grounds | контроль '+kind,async({browser,baseURL})=>{
  const hunter={...profile('Носитель Hunt',['TYRANIDS','INFANTRY','CHARACTER']),enhancements:['Hunting Grounds']};
  const s=seed([dropper],[hunter],[15,38],{phase:1,round:2,layout:reserveBoard,
    setup:reserveForms(kind==='deep'?[0]:[],kind==='deep'?[0]:[]),armyFactions:{2:'Tyranids'},
    rosterDetachments:{2:['Vanguard Onslaught']},scores:{1:cp(0),2:cp(0)}});
  if(kind==='deep')s.models![0].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id='1-0-0-0';
    if(kind==='normal')await liveOK(a,live,{type:'reformUnit',id,moves:[{id,position:{x:19,y:19}}]});
    else await liveOK(a,live,reservesAct(id,19));
    expect(live.current().snapshot.models![0].position).toEqual({x:19,y:19});
    const log=live.current().events.at(-1)?.label??'';
    if(kind==='deep')expect(log).toMatch(/Hunting Grounds.*D6: 6/);
    else expect(log).not.toContain('Hunting Grounds');
  });
});

test('ФРАКЦИЯ-06 КУБИКИ Psychostatic Disruption | FAQ: реальный Tunnelling Horrors в конце раунда 1',async({browser,baseURL})=>{
  test.setTimeout(100000);
  const ophydians=profile('Ophydian Destroyers',['NECRONS','INFANTRY'],{rules:['Tunnelling Horrors'],wounds:3});
  const s=seed([ophydians],[disruptionBearer06],[20,37],{...disruption06,phase:4,round:1,active:2,
    armyFactions:{1:'Necrons',2:'Tyranids'},setup:reserveForms([]),
    fightMovement:{...fightSteps,phase:'1:2:4',consolidate:{passes:[1,2],moved:[]}}});
  const leave={type:'returnToReserves',id:'1-0-0-0',mode:'reserve',source:{kind:'datasheet',rule:'Tunnelling Horrors'}};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.pending).toMatchObject({endTurn:true});
    await liveOK(a,live,leave);
    expect(live.current().snapshot.models![0].position).toBeNull();
    await advanceAuditPhase(a,b,live);
    await advanceAuditPhase(a,b,live);
    expect([live.current().snapshot.round,live.current().snapshot.active,live.current().snapshot.phase]).toEqual([2,1,1]);
    await liveBlocked(a,live,{type:'request'},/завершите Ingress/i);
    await liveOK(a,live,reservesAct('1-0-0-0',4));
    await liveOK(b,live,{type:'resolvePsychostaticDisruption',bearer:'2-0-0-0'});
    await liveBlocked(a,live,reservesAct('1-0-0-0',4),/Arrival blocked this turn/);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(2);
    expect(live.current().snapshot.models![0].position).toBeNull();
  });
});

const venom07=profile('Venomthropes',['TYRANIDS','INFANTRY','VENOMTHROPES'],{wounds:20,rules:['Foul Spores']});
const rifle07=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,attacks:5,range:30}]});
const gaunts07=profile('Neurogaunts',['TYRANIDS','INFANTRY','NEUROGAUNTS'],{wounds:30,rules:['Neurocytes']});
const tyrant07=profile('Neurotyrant',['TYRANIDS','MONSTER','CHARACTER','SYNAPSE','PSYKER'],{wounds:12,rules:['Neuroloids']});

for(const [aura,gap,kind,hit] of [[6,12.05,'infantry',4],[6,12,'infantry',3],[6.05,12.05,'infantry',3],
  [6,12.05,'monster',3],[6,12.05,'attached',3]] as const)
test('ФРАКЦИЯ-07 Foul Spores | '+[aura,gap,kind].join('/'),async({browser,baseURL})=>{
  const target=kind==='monster'?profile('Hive Tyrant',['TYRANIDS','MONSTER','SYNAPSE'],{wounds:30}):kind==='attached'?
    profile('Tyrant Guard',['TYRANIDS','INFANTRY','TYRANT GUARD'],{wounds:30}):gaunts07;
  const leader={...profile('Hive Tyrant',['TYRANIDS','MONSTER','CHARACTER','SYNAPSE'],{wounds:30,rules:['Leader']}),attachedTo:0};
  const x=13+gap;
  const s=seed([rifle07],kind==='attached'?[target,leader,venom07]:[target,venom07],
    kind==='attached'?[12,x,x+1.4,x+1+aura]:[12,x,x+1+aura],{phase:2,round:2,scores:{1:cp(0),2:cp(0)}});
  // x is 12 + 1 for the pair of half-inch bases, plus the gap.
  if(kind==='attached'){
    s.models![2].position!.y=20.1;
    expect(s.models![2].id).toMatch(/^2-0-/);
  }
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0,s.models![1].id));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(hit);
  });
});

for(const variant of ['neuroloid','natural','too far'] as const)
test('ФРАКЦИЯ-07 Neuroloids/Neurocytes | '+variant,async({browser,baseURL})=>{
  // In Synaptic Nexus, Synaptic Channelling requires the actual SYNAPSE keyword.
  const x=variant==='natural'?23:variant==='too far'?35.05:35;
  const s=seed([tyrant07,gaunts07],[foe],[16,x,48],{phase:0,round:2,
    armyFactions:{1:'Tyranids'},rosterDetachments:{1:['Synaptic Nexus']},scores:{1:cp(3),2:cp(0)}});
  const assign={type:'assignNeuroloids',id:'1-0-0-0',targets:['1-1']};
  const channel=(unit:string)=>({type:'useRosterStratagem',rule:'Synaptic Channelling',units:[unit]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(variant==='too far'){
      await liveBlocked(a,live,assign,/Neuroloids/);
      expect(live.current().snapshot.neuroloids).toBeUndefined();
      return;
    }
    if(variant==='neuroloid'){
      await liveBlocked(a,live,channel('1-1'),/Synaptic Channelling/);
      await liveOK(a,live,assign);
      expect(live.current().snapshot.neuroloids?.['1-1']).toBe(2);
      await liveBlocked(a,live,assign,/Neuroloids/);
      await liveBlocked(a,live,channel('1-1'),/Synaptic Channelling/);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(3);
      await liveOK(a,live,channel('1-0'));
    }else await liveOK(a,live,channel('1-1'));
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
  });
});

test('ФРАКЦИЯ-07 Reclaim Biomass | уничтоженный отряд нельзя вернуть этой стратагемой',async({browser,baseURL})=>{
  const killer=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,range:36,hit:null,attacks:30,strength:20,ap:-6,damage:2,keywords:['Torrent']}]});
  const dead=profile('Гибнущий отряд',['TYRANIDS','INFANTRY','ENDLESS MULTITUDE'],{count:2,wounds:2,save:6});
  const harvester=profile('Haruspex',['TYRANIDS','MONSTER','HARVESTER'],{wounds:12});
  const s=seed([killer],[dead,harvester],[12,23,24.25,27],{phase:2,round:2,rosterDetachments:{2:['Assimilation Swarm']},
    armyFactions:{2:'Tyranids'},scores:{1:cp(0),2:cp(1)}});
  s.models![3].wounds=6;s.models![3].position!.y=21;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.models!.slice(1,3).map(m=>m.wounds)).toEqual([0,0]);
    const strat=(unit:string,heal?:string)=>({type:'useAssimilationRegeneration',rule:'Reclaim Biomass',source:'2-1',unit,heal});
    await liveBlocked(b,live,strat('2-0'),/Reclaim Biomass/);
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(1);
    await liveOK(b,live,strat('2-1','2-1-0-0'));
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(0);
    expect(live.current().snapshot.models!.slice(1,3).map(m=>m.wounds)).toEqual([0,0]);
    expect(live.current().snapshot.models![3].wounds).toBeGreaterThan(6);
  });
});

for(const nearby of [true,false])test('ФРАКЦИЯ-07 Foul Spores | другой стрелок того же отряда в 12″ '+nearby,async({browser,baseURL})=>{
  const ranged={name:rifle07.name,models:[{...rifle07.models[0],count:2}]};
  const s=seed([ranged],[gaunts07,venom07],[12,nearby?13.3:12,26,32],{phase:2,round:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=20.2;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(nearby?3:4);
  });
});

test('ФРАКЦИЯ-07 Foul Spores | split fire, первая атака убирает Venomthropes',async({browser,baseURL})=>{
  const gun={...rifle07,models:[{...rifle07.models[0],weapons:[
    {...shooter,name:'Первый залп',range:30,hit:null,attacks:20,strength:16,ap:-6,keywords:['Torrent']},
    {...shooter,name:'Второй залп',range:30,attacks:12}
  ]}]};
  const venom={...venom07,models:[{...venom07.models[0],wounds:1}]};
  const s=seed([gun],[venom,gaunts07],[12,27,28],{phase:2,round:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=23;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),additionalWeapons:[{attacker:'1-0-0-0',weapon:1,target:'2-1-0-0'}]});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.models![1].wounds).toBe(0);
    expect(live.current().snapshot.lastShot?.dicePools?.[1]?.hit.threshold).toBe(4);
  });
});

for(const mode of ['relay','out of range','no chain','token only'] as const)
test('ФРАКЦИЯ-07 Neurocytes | перенос Synapse на соседей '+mode,async({browser,baseURL})=>{
  const ally=profile('Hormagaunt',['TYRANIDS','INFANTRY'],{weapons:[{...blade,attacks:5,strength:4}]});
  const x=mode==='out of range'?23.05:mode==='token only'?29:23;
  const friendX=x+7+(mode==='no chain'?7:0);
  const own=mode==='no chain'?[tyrant07,gaunts07,gaunts07,ally]:[tyrant07,gaunts07,ally];
  const positions=mode==='no chain'?[16,x,x+7,friendX,friendX+1]:[16,x,friendX,friendX+1];
  const s=seed(own,[foe],positions,{phase:4,round:2,fightMovement:{...fightSteps,phase:'2:1:4'},
    ...(mode==='token only'?{neuroloids:{'1-1':2}}:{}),armyFactions:{1:'Tyranids'},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0,'2-0-0-0','1-'+(own.length-1)+'-0-0'),mode:'melee'});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.wound.threshold).toBe(mode==='relay'?4:5);
  });
});

const darkstrider07=profile('Darkstrider',["T’AU EMPIRE",'INFANTRY','CHARACTER'],{wounds:4,rules:['Jammer Array']});
for(const reserve of [true,false])test('ФРАКЦИЯ-07 Seed Spore Mines | Jammer Array и тип появления, резерв '+reserve,async({browser,baseURL})=>{
  const bio=profile('Biovore',['TYRANIDS','INFANTRY'],{rules:['Seed Spore Mines'],weapons:[shooter]});
  const s=seed([reserve?profile('Подкрепление',['TYRANIDS','INFANTRY'],{rules:['Deep Strike']}):bio],[darkstrider07],[12,34],
    {phase:reserve?1:2,round:2,setup:reserveForms(reserve?[0]:[],reserve?[0]:[]),layout:reserveBoard,
      armyFactions:{1:'Tyranids',2:"T’au Empire"},scores:{1:cp(0),2:cp(0)}});
  if(reserve)s.models![0].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(reserve){
      await liveBlocked(a,live,reservesAct('1-0-0-0',23),/Jammer Array|12″/);
      await liveOK(a,live,reservesAct('1-0-0-0',19));
      expect(live.current().snapshot.models![0].position?.x).toBe(19);
    }else{
      const mines=(x:number)=>({type:'seedSporeMines',id:'1-0-0-0',positions:[{x,y:19}]});
      await liveBlocked(a,live,mines(27),/8″/);
      await liveOK(a,live,mines(23));
      expect(live.current().snapshot.models!.find(m=>m.unit==='Spore Mines')?.position).toEqual({x:23,y:19});
      expect(live.current().snapshot.lastRangedAttackTurn?.['1-0']).toBeUndefined();
    }
  });
});

test('ФРАКЦИЯ-07 Shadow in the Warp | Insane Bravery до Command соперника запрещена',async({browser,baseURL})=>{
  const hivemind={...tyrant07,models:[{...tyrant07.models[0],rules:['Shadow in the Warp']}]};
  const s=seed([hivemind],[foe],[13,39],{phase:0,round:2,armyFactions:{1:'Tyranids'},active:1,
     externalForcedMorale:{2:true},scores:{1:cp(0),2:cp(2)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'unleashShadowInTheWarp'});
    expect(live.current().snapshot.forcedMoraleWindow?.owner).toBe(2);
    await liveBlocked(b,live,{type:'useInsaneBravery',id:'2-0-0-0'},/Insane Bravery|Battle-shock|морал/i);
    await liveOK(b,live,{type:'resolveForcedMorale',dice:[1,1]});
    expect(live.current().snapshot.models![1].battleShocked).toBe(true);
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(2);
  });
});

for(const gap of [9,9.05])test('ФРАКЦИЯ-07 Synaptic Linchpin | дальность '+gap,async({browser,baseURL})=>{
  const bearer={...tyrant07,enhancements:['Synaptic Linchpin']};
  const s=seed([bearer,gaunts07],[foe],[15,16+gap,44],{...invasion06,phase:0,round:2,scores:{1:cp(2),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(gap===9){
      await liveOK(a,live,pred06(['1-0','1-1']));
      expect(live.current().snapshot.predatoryImperative?.['1-1']?.mode).toBe('Hyper-aggression');
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    }else{
      await liveBlocked(a,live,pred06(['1-0','1-1']),/Predatory Imperative/);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
    }
  });
});

test('ФРАКЦИЯ-07 Adaptive Biology | 5+ до начала хода, затем 4+ в следующей атаке',async({browser,baseURL})=>{
  test.setTimeout(105000);
  const bearer={...profile('Носитель Adaptive Biology',['TYRANIDS','CHARACTER','MONSTER'],{wounds:100}),
    enhancements:['Adaptive Biology']};
  const bolt={...shooter,name:'Контрольный Torrent',hit:null,range:30,attacks:16,strength:14,ap:-6,keywords:['Torrent']};
  const attacker=profile('Проверочный стрелок',['INFANTRY'],{weapons:[bolt]});
  const s=seed([bearer],[attacker],[25,12],{...invasion06,phase:2,active:2,round:2,scores:{1:cp(0),2:cp(0)}});
  s.models![0].wounds=90; // Became injured mid-turn; no upgrade yet.
  await room(browser,baseURL!,s,async(a,b,live)=>{
    for(const [seq,needed] of [[1,5],[2,4]] as const){
      await liveOK(b,live,auditShotW(0,'1-0-0-0','2-0-0-0'));
      await liveOK(a,live,{type:'approve'});
      await finishAllocationsU(b,a,live,seq);
      const pool=live.current().snapshot.lastShot?.dicePools?.[0];
      expect(pool?.feelNoPain).toEqual(expect.arrayContaining([expect.objectContaining({id:'1-0-0-0',threshold:needed})]));
      if(seq===2)break;
      expect(live.current().snapshot.adaptiveBiologyUpgrades).toBeUndefined();
      await clearAttackResults(a,b);
      for(let i=0;i<16;i++){
        const post=live.current().snapshot;
        if(post.round===3&&post.active===2&&post.phase===2)break;
        await advanceAuditPhase(a,b,live);
      }
      const post=live.current().snapshot;
      expect([post.round,post.active,post.phase]).toEqual([3,2,2]);
      expect(post.adaptiveBiologyUpgrades).toEqual(['1-0-0-0']);
    }
  });
});

test('ФРАКЦИЯ-07 Perfectly Adapted | бесплатный Advance носителя, повтор не принят',async({browser,baseURL})=>{
  const adapted={...tyrant07,enhancements:['Perfectly Adapted']};
  const s=seed([adapted,gaunts07],[foe],[17,25,45],{...invasion06,phase:1,round:2,scores:{1:cp(0),2:cp(0)}});
  const advance=(id:string)=>({type:'rollAdvance',id});
  const reroll=(id:string)=>({type:'rerollAdvance',id,perfectlyAdapted:true});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,advance('1-1-0-0'));
    await liveBlocked(a,live,reroll('1-1-0-0'),/Переброс Advance/);
    await liveOK(a,live,advance('1-0-0-0'));
    await liveOK(a,live,reroll('1-0-0-0'));
    expect(live.current().events.at(-1)?.label).toMatch(/Perfectly Adapted.*D6/);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
    expect(live.current().snapshot.diceStats?.[1]?.d6?.count).toBe(3);
    await liveBlocked(a,live,reroll('1-0-0-0'),/Переброс Advance/);
  });
});

test('ФРАКЦИЯ-07 Neuroloids | 3D6 цели, соседу без тега 2D6',async({browser,baseURL})=>{
  const shadow={...tyrant07,models:[{...tyrant07.models[0],rules:['Shadow in the Warp']}]};
  const third=profile('Сосед',['TYRANIDS','INFANTRY'],{leadership:7});
  const s=seed([tyrant07,gaunts07,third],[shadow],[12,29,34,48],{phase:0,round:2,
    armyFactions:{1:'Tyranids',2:'Tyranids'},externalForcedMorale:{1:true},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const tag={type:'assignNeuroloids',id:'1-0-0-0',targets:['1-1','1-1']};
    await liveBlocked(a,live,tag,/Neuroloids/);
    await liveOK(a,live,{...tag,targets:['1-1']});
    await liveOK(b,live,{type:'unleashShadowInTheWarp'});
    for(const [id,count] of [['1-0',3],['1-1',3],['1-2',2]] as const){
      expect(live.current().snapshot.forcedMoraleWindow?.tests[0]?.unit).toBe(id);
      await liveBlocked(a,live,{type:'resolveForcedMorale',dice:count===3?[4,4]:[4,4,4]},/куб|Dice|3D6|2D6/i);
      await liveOK(a,live,{type:'resolveForcedMorale',dice:Array(count).fill(4)});
      expect(live.current().snapshot.battleShockResults?.at(-1)?.dice).toHaveLength(count);
    }
  });
});

test('ФРАКЦИЯ-07 Alien Cunning | до трёх своих Tyranids, сверх обычного резерва',async({browser,baseURL})=>{
  const bearer={...tyrant07,enhancements:['Alien Cunning']};
  const troop={...gaunts07,points:200};
  const reserveTroop={...gaunts07,points:100};
  const s=seed([bearer,troop,troop,troop,reserveTroop,reserveTroop,foe],[foe],[8,9.25,10.5,11.75,0,0,6,51],
    {firstPlayer:undefined,phase:0,armyFactions:{1:'Tyranids'},rosterDetachments:{1:['Invasion Fleet']},
      layout:reserveBoard,setup:{...reserveForms([4,5]),redeployment:{next:1,passes:0}}});
  s.models![4].position=null;s.models![5].position=null;
  s.setup!.formations![1].pointLimit=1000;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const begin={type:'beginDatasheetRedeploy',id:'1-0-0-0',rule:'Alien Cunning'};
    await liveBlocked(b,live,begin,/передислокац/i);
    await liveOK(a,live,begin);
    expect(live.current().snapshot.setup?.redeployment?.plan?.limit).toBe(3);
    const reserve=(i:number)=>({type:'datasheetRedeployToReserves',id:'1-'+i+'-0-0'});
    await liveBlocked(a,live,reserve(6),/допустим.*отряд/i);
    for(const i of [1,2,3])await liveOK(a,live,reserve(i));
    await liveBlocked(a,live,reserve(0),/допустим.*отряд/i);
    expect(live.current().snapshot.setup?.formations?.[1]?.reserves).toEqual([4,5,1,2,3]);
    await liveOK(a,live,{type:'finishDatasheetRedeploy'});
    expect(live.current().snapshot.setup?.redeployment?.next).toBe(2);
    expect(live.current().snapshot.setup?.redeployment?.used).toContain('1:Alien Cunning:1-0');
  });
});

test('ФРАКЦИЯ-07 Reinforced Hive Node | ухудшает AP только первому атакующему',async({browser,baseURL})=>{
  const gun=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,hit:null,range:30,attacks:25,
    strength:15,ap:-2,keywords:['Torrent']}]});
  const target=profile('Держатель SYNAPSE',['TYRANIDS','SYNAPSE','INFANTRY'],{wounds:90});
  const s=seed([gun,gun],[target],[12,12,24],{phase:2,round:2,armyFactions:{2:'Tyranids'},
    rosterDetachments:{2:['Synaptic Nexus']},scores:{1:cp(0),2:cp(2)}});
  s.models![1].position!.y=22;
  const strat={type:'useRosterStratagem',rule:'Reinforced Hive Node',units:['2-0']};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(b,live,strat,/Reinforced Hive Node/);
    for(const [seq,ap] of [[1,-1],[2,-2]] as const){
      await liveOK(a,live,auditShotW(0,'2-0-0-0',s.models![seq-1].id));
      if(seq===1)await liveOK(b,live,strat);
      else await liveBlocked(b,live,strat,/Reinforced Hive Node/);
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live,seq);
      const saves=live.current().snapshot.lastShot?.dicePools?.[0]?.saves??[];
      expect(saves.length).toBeGreaterThan(4);
      expect(saves.every(save=>save.ap===ap&&save.threshold===3-ap)).toBe(true);
      await clearAttackResults(a,b);
    }
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(1);
  });
});

for(const range of [9,9.05])test('ФРАКЦИЯ-07 Synaptic Channelling | Synapse на '+range+'″',async({browser,baseURL})=>{
  const challenger=profile('Tyranid Warriors',['TYRANIDS','INFANTRY'],{leadership:7});
  const shadow={...tyrant07,models:[{...tyrant07.models[0],rules:['Shadow in the Warp']}]};
  const s=seed([tyrant07,challenger],[shadow],[12,13+range,48],{phase:0,round:2,
    armyFactions:{1:'Tyranids',2:'Tyranids'},rosterDetachments:{1:['Synaptic Nexus']},
    externalForcedMorale:{1:true},scores:{1:cp(1),2:cp(0)}});
  const use={type:'useRosterStratagem',rule:'Synaptic Channelling',units:['1-0']};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,use);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
    await liveOK(b,live,{type:'unleashShadowInTheWarp'});
    await liveOK(a,live,{type:'resolveForcedMorale',dice:[4,4,4]});
    expect(live.current().snapshot.forcedMoraleWindow?.tests[0]?.unit).toBe('1-1');
    const dice=range===9?[4,4,4]:[4,4];
    await liveBlocked(a,live,{type:'resolveForcedMorale',dice:range===9?[4,4]:[4,4,4]},/куб|Dice/i);
    await liveOK(a,live,{type:'resolveForcedMorale',dice});
    expect(live.current().snapshot.battleShockResults?.at(-1)?.dice).toEqual(dice);
  });
});

const nexus08={armyFactions:{1:'Tyranids'} as const,rosterDetachments:{1:['Synaptic Nexus']}};
const bearer08=(enhancement:string,weapon?:NonNullable<Roster[number]['models'][number]['weapons']>[number])=>({...profile('Носитель Nexus',['TYRANIDS','SYNAPSE','PSYKER','CHARACTER','INFANTRY'],
  {rules:['Leader','Shadow in the Warp'],wounds:90,...(weapon?{weapons:[weapon]}:{})}),enhancements:[enhancement]});
for(const [kind,expected] of [['психическое носителя',3],['обычное носителя',4],['психическое телохранителя',4]] as const)
test('ФРАКЦИЯ-08 Power of the Hive Mind | '+kind,async({browser,baseURL})=>{
  const weapon={...shooter,attacks:26,hit:null,strength:5,ap:-1,keywords:['Torrent',...(kind.startsWith('психическое')?['Psychic']:[])]};
  const attached=kind.endsWith('телохранителя');
  const bearer=bearer08('Power of the Hive Mind',weapon);
  const guard=profile('Телохранитель Nexus',['TYRANIDS','INFANTRY'],{weapons:[weapon]});
  const s=seed(attached?[guard,{...bearer,attachedTo:0}]:[bearer],[profile('Мишень',['INFANTRY'],{wounds:100,toughness:5})],
    attached?[15,17,26]:[15,26],{...nexus08,round:2,phase:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.wound.threshold).toBe(expected);
    expect(pool.saves.length).toBeGreaterThan(0);
    expect(pool.saves.every(save=>save.ap===(expected===3?-2:-1))).toBe(true);
  });
});

for(const [allocation,damage,expected] of [['носитель',3,2],['носитель',1,1],['телохранитель',3,3]] as const)
test('ФРАКЦИЯ-08 Synaptic Control | '+[allocation,damage].join('/'),async({browser,baseURL})=>{
  const gun=profile('Проверочный стрелок',['INFANTRY'],{weapons:[{...shooter,attacks:20,hit:null,strength:15,ap:-6,damage,keywords:['Torrent']}]});
  const attached=allocation==='телохранитель';
  const bearer=bearer08('Synaptic Control');
  const guard=profile('Телохранитель Nexus',['TYRANIDS','INFANTRY'],{wounds:90});
  const s=seed([gun],attached?[guard,{...bearer,attachedTo:0}]:[bearer],attached?[15,25,27]:[15,25],{
    phase:2,round:2,armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Synaptic Nexus']},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const dealt=live.current().snapshot.lastShot!.dicePools![0].damage;
    expect(dealt.length).toBeGreaterThan(0);
    expect(dealt.every(d=>d.id==='2-0-0-0'&&d.rolled===expected&&d.lost===expected)).toBe(true);
  });
});

for(const gap of [9,9.05])for(const alive of gap===9?[true,false]:[true])
test('ФРАКЦИЯ-08 Dirgeheart of Kharis | '+gap+'″, жив '+alive,async({browser,baseURL})=>{
  const aura=bearer08('The Dirgeheart of Kharis (Aura)');
  const source={...hiveFaction1,models:[{...hiveFaction1.models[0],rules:['Shadow in the Warp']}]};
  const s=seed([aura,source],[profile('Цель ауры',['INFANTRY'],{leadership:7})],[20,42,21+gap],
    {...nexus08,phase:0,round:2,externalForcedMorale:{2:true},scores:{1:cp(0),2:cp(0)}});
  if(!alive)s.models![0].wounds=0;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'unleashShadowInTheWarp'});
    await liveOK(b,live,{type:'resolveForcedMorale',dice:[3,4]});
    expect(live.current().snapshot.battleShockResults?.at(-1)?.passed).toBe(gap!==9||!alive);
  });
});

for(const gap of [6,6.05])test('ФРАКЦИЯ-08 Surging Vitality | Advance на '+gap+'″ от Synapse',async({browser,baseURL})=>{
  const s=seed([tyrant07,gaunts07],[foe],[13,14+gap,48],{...nexus08,phase:0,phaseOpening:'2:1:0',round:2,scores:{1:cp(0),2:cp(0)}});
  const choose={type:'selectSynapticImperative',mode:'Surging Vitality'};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,choose);
    await liveBlocked(a,live,{...choose,mode:'Goaded to Slaughter'},/Synaptic Imperatives/);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(1);
    await liveOK(a,live,{type:'rollAdvance',id:'1-1-0-0'});
    expect(live.current().snapshot.advances?.['1-1']?.bonus??0).toBe(gap===6?1:0);
  });
});

for(const [targetRange,allyRange,wrong] of [[24,6,false],[24.05,6,false],[22,6.05,false],[22,6,true]] as const)
test('ФРАКЦИЯ-08 Irresistible Will | '+[targetRange,allyRange,wrong].join('/'),async({browser,baseURL})=>{
  const source={...tyrant07,models:[{...tyrant07.models[0],weapons:[{...shooter,range:36,attacks:1}]}]};
  const shooter08=profile('Сосед Synapse',['TYRANIDS','INFANTRY'],{weapons:[{...shooter,range:36,attacks:48,hit:3,strength:5,ap:-3}]});
  const target=profile('Помеченная цель',['INFANTRY'],{wounds:120});
  const s=seed([source,shooter08],[target,{...target,name:'Другая цель'}],[12,13+allyRange,13+targetRange,30],
    {...nexus08,phase:2,round:2,scores:{1:cp(1),2:cp(0)}});
  s.models![3].position!.y=30;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use={type:'useIrresistibleWill',unit:'1-0',target:'2-0'};
    await liveBlocked(a,live,{...use,unit:'1-1'},/Irresistible Will/);
    if(targetRange>24){
      await liveBlocked(a,live,use,/Irresistible Will/);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
      return;
    }
    await liveOK(a,live,use);
    await liveBlocked(a,live,use,/Irresistible Will/);
    await liveOK(a,live,auditShotW(0,wrong?'2-1-0-0':'2-0-0-0','1-1-0-0'));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const p=live.current().snapshot.lastShot!.dicePools![0];
    const ones=(rolls:number[])=>rolls.flatMap((v,i)=>v===1?[i]:[]);
    const grant=allyRange===6&&!wrong;
    expect((p.hitRerolls??[]).map(r=>r.index)).toEqual(grant?ones(p.hit.rolls):[]);
    expect((p.woundRerolls??[]).map(r=>r.index)).toEqual(grant?ones(p.wound.rolls):[]);
    if(grant) expect((p.hitRerolls?.length??0)+(p.woundRerolls?.length??0)).toBeGreaterThan(0);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
  });
});

for(const [gap,use] of [[6,true],[6.05,true],[6,false]] as const)
test('ФРАКЦИЯ-08 Override Instincts | '+gap+'″, применение '+use,async({browser,baseURL})=>{
  const runner=profile('Отступающий Tyranid',['TYRANIDS','INFANTRY'],{weapons:[{...shooter,range:30}]});
  const s=seed([runner,tyrant07],[foe],[24,12,26],{...nexus08,phase:1,round:2,scores:{1:cp(2),2:cp(0)}});
  s.models![1].position!.x=19;s.models![1].position!.y=20+gap;
  const strat={type:'useRosterStratagem',rule:'Override Instincts',units:['1-0']};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,strat,/Override Instincts/);
    await liveOK(a,live,{type:'declareFallBack',id:'1-0-0-0',mode:'ordered'});
    await liveOK(a,live,{type:'finishFallBack',unit:'1-0',moves:[{id:'1-0-0-0',position:{x:19,y:19}}]});
    const allowed=gap===6&&use;
    if(use){
      if(allowed) await liveOK(a,live,strat);
      else await liveBlocked(a,live,strat,/Override Instincts/);
    }
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(allowed?1:2);
    if(allowed) await liveBlocked(a,live,strat,/Override Instincts/);
    await advanceAuditPhase(a,b,live);
    if(allowed){
      await liveOK(a,live,auditShotW(0));
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live);
      await clearAttackResults(a,b);
    }else await liveBlocked(a,live,auditShotW(0),/Fall Back|отступал/);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(3);
    const charge={type:'rollCharge',id:'1-0-0-0',targets:['2-0']};
    if(allowed) await liveOK(a,live,charge);
    else await liveBlocked(a,live,charge,/Fall Back|отступал/);
  });
});

for(const [mode,near] of [['Synaptic Augmentation',true],['Synaptic Augmentation',false],['Goaded to Slaughter',true],['Goaded to Slaughter',false]] as const)
test('ФРАКЦИЯ-08 Synaptic Imperatives | '+mode+' / '+near,async({browser,baseURL})=>{
  const melee=mode==='Goaded to Slaughter';
  const body=profile('Получатель Imperative',['TYRANIDS','INFANTRY'],
    {wounds:90,weapons:[{...blade,attacks:25,hit:4}]});
  const enemy=profile('Проверочный соперник',['INFANTRY'],
    {wounds:90,weapons:[{...shooter,attacks:26,hit:null,ap:-3,keywords:['Torrent']}]});
  const s=seed([tyrant07,body],[enemy],[12,near?19:19.05,melee?20.6:30],{
    ...nexus08,phase:melee?4:2,active:melee?1:2,round:2,...(melee?{fightMovement:{...fightSteps,phase:'2:1:4'}}:{}),nexusImperatives:{1:{round:2,active:mode,used:[mode]}},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(melee?a:b,live,{...auditShotW(0,melee?'2-0-0-0':'1-1-0-0',melee?'1-1-0-0':'2-0-0-0'),...(melee?{mode:'melee'}:{})});
    await liveOK(melee?b:a,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    if(melee) expect(pool.hit.threshold).toBe(near?3:4);
    else {
      expect(pool.saves.length).toBeGreaterThan(0);
      expect(pool.saves.every(save=>save.threshold===(near?5:6))).toBe(true);
    }
  });
});

test('ФРАКЦИЯ-08 Imperative Dominance | местный выбор вместо общеармейского',async({browser,baseURL})=>{
  const own=profile('Tyranid в Synapse',['TYRANIDS','INFANTRY'],{wounds:90});
  const s=seed([tyrant07,own,own],[foe],[16,20,22,48],{...nexus08,phase:0,phaseOpening:'2:1:0',round:2,
    nexusImperatives:{1:{round:2,active:'Surging Vitality',used:['Synaptic Augmentation','Surging Vitality']}},
    scores:{1:cp(2),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const strat={type:'useImperativeDominance',unit:'1-1',mode:'Synaptic Augmentation'};
    await liveOK(a,live,strat);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await liveBlocked(a,live,{...strat,unit:'1-2'},/Imperative Dominance/);
    await advanceAuditPhase(a,b,live);
    for(const unit of ['1-1','1-2'])await liveOK(a,live,{type:'rollAdvance',id:unit+'-0-0'});
    const advances=live.current().snapshot.advances!;
    expect(advances['1-2'].bonus??0).toBe(1);
    expect(advances['1-1'].bonus??0).toBe(0);
  });
});

for(const [gap,channelling] of [[6,false],[6.05,false],[9,true],[9.05,true]] as const)
test('ФРАКЦИЯ-08 Synapse | дробные координаты, зазор '+gap+'″, Channelling '+channelling,async({browser,baseURL})=>{
  const own=profile('Tyranid без SYNAPSE',['TYRANIDS','INFANTRY']);
  const x=channelling?7.1:5.3;
  // 12.3 − 5.3 and 17.1 − 7.1 can exceed their exact integer by 2e-15 in JS.
  const s=seed([tyrant07,own],[foe],[x,x+1+gap,48],{...nexus08,phase:0,phaseOpening:'2:1:0',round:2,
    scores:{1:cp(1),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'selectSynapticImperative',mode:'Surging Vitality'});
    if(channelling) await liveOK(a,live,{type:'useRosterStratagem',rule:'Synaptic Channelling',units:['1-0']});
    await advanceAuditPhase(a,b,live);
    await liveOK(a,live,{type:'rollAdvance',id:'1-1-0-0'});
    expect(live.current().snapshot.advances?.['1-1']?.bonus??0).toBe(Number(Number.isInteger(gap)));
  });
});

test('ФРАКЦИЯ-09 Synaptic Imperatives | оба места, следующий раунд и запрет повторения',async({browser,baseURL})=>{
  const s=seed([tyrant07],[tyrant07],[15,45],{round:2,active:1,phase:0,phaseOpening:'2:1:0',
    armyFactions:{1:'Tyranids',2:'Tyranids'},rosterDetachments:{1:['Synaptic Nexus'],2:['Synaptic Nexus']},scores:{1:cp(0),2:cp(0)}});
  const select=(mode:string)=>({type:'selectSynapticImperative',mode});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(b,live,select('Synaptic Augmentation'));
    await liveOK(a,live,select('Surging Vitality'));
    await liveBlocked(b,live,select('Goaded to Slaughter'),/Synaptic Imperatives/);
    for(let i=0;i<13;i++){
      const now=live.current().snapshot;
      if(now.round===3&&now.phase===0&&now.active===1)break;
      await advanceAuditPhase(a,b,live);
    }
    expect(live.current().snapshot).toMatchObject({round:3,phase:0,active:1});
    await liveBlocked(a,live,select('Surging Vitality'),/Synaptic Imperatives/);
    await liveBlocked(b,live,select('Synaptic Augmentation'),/Synaptic Imperatives/);
    await liveOK(a,live,select('Goaded to Slaughter'));
    await liveOK(b,live,select('Surging Vitality'));
    expect(live.current().snapshot.nexusImperatives).toMatchObject({1:{round:3,active:'Goaded to Slaughter'},2:{round:3,active:'Surging Vitality'}});
  });
});

for(const gap of [6,6.05])test('ФРАКЦИЯ-09 Surging Vitality | настоящий Charge, расстояние '+gap+'″',async({browser,baseURL})=>{
  const s=seed([tyrant07,gaunts07],[foe],[13,14+gap,24],{...nexus08,phase:0,phaseOpening:'2:1:0',round:2,scores:{1:cp(1),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'selectSynapticImperative',mode:'Surging Vitality'});
    for(let i=0;i<3;i++)await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(3);
    await liveOK(a,live,{type:'rollCharge',id:'1-1-0-0',targets:['2-0']});
    const charge=live.current().snapshot.charges?.['1-1'];
    expect(charge?.dice).toHaveLength(2);
    expect(charge?.bonus??0).toBe(gap===6?1:0);
  });
});

for(const [late,far,phase] of [[false,false,2],[true,false,2],[false,true,2],[false,false,4]] as const)
test('ФРАКЦИЯ-09 Irresistible Will | поздно '+late+', стена '+far+', фаза '+phase,async({browser,baseURL})=>{
  const melee=phase===4;
  const w={...(melee?blade:shooter),attacks:42,hit:3,strength:5,ap:-2};
  const t={...tyrant07,models:[{...tyrant07.models[0],weapons:[w],wounds:90}]};
  const s=seed([t],[profile('Мишень',['INFANTRY'],{wounds:110})],[20,melee?21.5:30],{...nexus08,phase,round:2,
    ...(melee?{fightMovement:{...fightSteps,phase:'2:1:4'}}:{}),
    scores:{1:cp(1),2:cp(0)},...(far?{layout:{...plain,terrain:[{name:'Стена',category:'dense',height:8,polygon:rect(24,15,1,8),platforms:[]}]}}:{})});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const strat={type:'useIrresistibleWill',unit:'1-0',target:'2-0'};
    if(far){await liveBlocked(a,live,strat,/Irresistible Will/);return;}
    if(!late)await liveOK(a,live,strat);
    await liveOK(a,live,{...auditShotW(0),...(melee?{mode:'melee'}:{})});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const p=live.current().snapshot.lastShot?.dicePools?.[0]!;
    const ones=(dice:number[])=>dice.flatMap((n,j)=>n===1?[j]:[]);
    expect((p.hitRerolls??[]).map(r=>r.index)).toEqual(late?[]:ones(p.hit.rolls));
    expect((p.woundRerolls??[]).map(r=>r.index)).toEqual(late?[]:ones(p.wound.rolls));
    if(late)await liveBlocked(a,live,strat,/Irresistible Will/);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(late?1:0);
  });
});

const assimilation09={armyFactions:{1:'Tyranids'} as const,rosterDetachments:{1:['Assimilation Swarm']}};
const harvest09=profile('Haruspex',['TYRANIDS','MONSTER','HARVESTER'],{wounds:20});
const regenerate09=(source:string,unit:string,heal?:string,rule='Feed the Swarm')=>({type:'useAssimilationRegeneration',rule,source,unit,heal});
for(const [gap,dead] of [[6,false],[6.05,false],[6,true]] as const)
test('ФРАКЦИЯ-09 Feed the Swarm | расстояние '+gap+'″, источник убит '+dead,async({browser,baseURL})=>{
  const recipient=profile('Раненый Tyranid',['TYRANIDS','INFANTRY'],{wounds:10});
  const s=seed([harvest09,recipient,recipient],[foe],[12,13+gap,16,41],{...assimilation09,phase:0,round:2,scores:{1:cp(0),2:cp(0)}});
  s.models![2].position!.y=22;
  s.models![1].wounds=4;s.models![2].wounds=4;
  if(dead)s.models![0].wounds=0;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=regenerate09('1-0','1-1','1-1-0-0');
    await liveBlocked(b,live,use,/Feed the Swarm/);
    if(dead||gap>6){await liveBlocked(a,live,use,/Feed the Swarm/);return;}
    await liveOK(a,live,use);
    expect([6,7,8]).toContain(live.current().snapshot.models![1].wounds);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
    await liveBlocked(a,live,regenerate09('1-0','1-2','1-2-0-0'),/Feed the Swarm/);
  });
});

for(const endless of [false,true])test('ФРАКЦИЯ-09 Feed the Swarm | возврат моделей, Endless Multitude '+endless,async({browser,baseURL})=>{
  const recipient=profile('Пехота на восстановление',['TYRANIDS','INFANTRY',...(endless?['ENDLESS MULTITUDE']:[])],{wounds:2,count:5});
  const s=seed([harvest09,recipient],[foe],[12,17,0,0,0,0,45],{...assimilation09,phase:0,round:2,scores:{1:cp(0),2:cp(0)}});
  for(const model of s.models!.slice(2,6)){model.wounds=0;model.position=null;}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,regenerate09('1-0','1-1'));
    expect(live.current().snapshot.reanimation?.queue?.[0]?.remaining).toBe(endless?3:1);
    for(let i=1;i<=(endless?3:1);i++){
      await liveOK(a,live,{type:'resolveReanimation',unit:'1-1',target:'1-1-0-'+i,position:i===3?{x:17,y:20.1}:{x:17+i*1.1,y:19}});
    }
    const restored=live.current().snapshot.models!.slice(1,6).filter(m=>m.wounds>0);
    expect(restored).toHaveLength(endless?4:2);
    expect(restored.every(m=>m.wounds===2)).toBe(true);
    expect(live.current().snapshot.reanimation).toBeUndefined();
    await liveBlocked(a,live,regenerate09('1-0','1-1'),/Feed the Swarm/);
  });
});

for(const later of [true,false])test('ФРАКЦИЯ-09 Rapacious Hunger | прошёл следующий бой '+later,async({browser,baseURL})=>{
  const hunter={...harvest09,models:[{...harvest09.models[0],weapons:[{...blade,attacks:32,hit:2,strength:15,ap:-6}]}]};
  const foeHunter=profile('Следующий атакующий',['INFANTRY'],{wounds:90,weapons:[{...blade,hit:5,attacks:1,strength:3}]});
  const victim=profile('Жертва',['INFANTRY'],{wounds:1,save:6});
  const ownVictim=profile('Другой союзник',['TYRANIDS','INFANTRY'],{wounds:90});
  const s=seed([hunter,ownVictim],[victim,foeHunter],[20,30,21.5,31.5],{...assimilation09,phase:4,round:2,
    fightMovement:{...fightSteps,phase:'2:1:4'},scores:{1:cp(1),2:cp(0)}});
  s.models![0].wounds=8;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=regenerate09('1-0','1-0','1-0-0-0','Rapacious Hunger');
    await liveBlocked(a,live,use,/Rapacious Hunger/);
    await liveOK(a,live,{...auditShotW(0),mode:'melee'});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.models![2].wounds).toBe(0);
    if(later){
      await clearAttackResults(a,b);
      await liveOK(b,live,{...auditShotW(0,'1-1-0-0','2-1-0-0'),mode:'melee'});
      await liveOK(a,live,{type:'approve'});
      await finishAllocationsU(b,a,live,2);
      await liveBlocked(a,live,use,/Rapacious Hunger/);
      expect(live.current().snapshot.models![0].wounds).toBe(8);
    }else{
      await liveOK(a,live,use);
      expect(live.current().snapshot.models![0].wounds).toBe(11);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
    }
  });
});

test('ФРАКЦИЯ-09 GitHub main · каталог детачментов по фракции комнаты',async({browser,baseURL})=>{
  const s=seed([tyrant07],[foe],[13,44],{...nexus08,round:2});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const url='/api/rooms/'+live.current().code+'/detachments';
    for(const page of [a,b]){
      const res=await page.request.get(url);
      expect(res.ok()).toBe(true);
      const json=await res.json();
      expect(json[1]).toMatchObject({selected:['Synaptic Nexus'],invalid:[],ready:true});
      expect(json[1].options).toContain('Assimilation Swarm');
    }
  });
});

for(const enhanced of [true,false])test('ФРАКЦИЯ-09 Regenerating Monstrosity | два источника, улучшение '+enhanced,async({browser,baseURL})=>{
  const recipient={...profile('Раненый носитель',['TYRANIDS','CHARACTER','INFANTRY'],{wounds:35}),
    ...(enhanced?{enhancements:['Regenerating Monstrosity']}:{})};
  const s=seed([harvest09,harvest09,harvest09,recipient],[foe],[13,18,19,17,42],{
    ...assimilation09,phase:0,round:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=22;s.models![2].position!.y=16;s.models![3].wounds=10;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=(n:number)=>regenerate09('1-'+n,'1-3','1-3-0-0');
    await liveOK(a,live,use(0));
    if(enhanced){
      await liveOK(a,live,use(1));
      expect(live.current().snapshot.models![3].wounds).toBeGreaterThanOrEqual(14);
    }else await liveBlocked(a,live,use(1),/Feed the Swarm/);
    await liveBlocked(a,live,use(2),/Feed the Swarm/);
  });
});

test('ФРАКЦИЯ-09 Feed the Swarm | нельзя вернуть уничтоженного Character из присоединённого отряда',async({browser,baseURL})=>{
  const guard=profile('Две пехотные модели',['TYRANIDS','INFANTRY'],{count:2,wounds:2});
  const character={...profile('Погибший персонаж',['TYRANIDS','INFANTRY','CHARACTER'],{rules:['Leader']}),attachedTo:1};
  const s=seed([harvest09,guard,character],[foe],[13,18,0,0,42],{...assimilation09,phase:0,round:2,scores:{1:cp(0),2:cp(0)}});
  const member=s.models![2],hero=s.models![3];
  for(const m of [member,hero]){m.wounds=0;m.position=null;}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,regenerate09('1-0','1-1'));
    await liveBlocked(a,live,{type:'resolveReanimation',unit:'1-1',target:hero.id,position:{x:19.1,y:19}},/Reanimation/);
    await liveOK(a,live,{type:'resolveReanimation',unit:'1-1',target:member.id,position:{x:19.1,y:19}});
    expect(live.current().snapshot.models!.find(m=>m.id===hero.id)?.wounds).toBe(0);
    expect(live.current().snapshot.models!.find(m=>m.id===member.id)?.wounds).toBe(2);
  });
});

for(const drift of [false,true])test('ФРАКЦИЯ-09 Imperative Dominance | защита в чужую Shooting, ушёл из Synapse '+drift,async({browser,baseURL})=>{
  const own=profile('Подопечный',['TYRANIDS','INFANTRY'],{wounds:100});
  const gun=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,attacks:24,hit:null,ap:-3,keywords:['Torrent']}]});
  const s=seed([tyrant07,own],[gun],[13,20,36],{...nexus08,phase:0,phaseOpening:'2:1:0',round:2,scores:{1:cp(1),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'useImperativeDominance',unit:'1-1',mode:'Synaptic Augmentation'});
    await advanceAuditPhase(a,b,live);
    if(drift)await liveOK(a,live,{type:'reformUnit',id:'1-1-0-0',moves:[{id:'1-1-0-0',position:{x:20.05,y:19}}]});
    for(let i=0;i<12;i++){
      const n=live.current().snapshot;
      if(n.active===2&&n.phase===2)break;
      await advanceAuditPhase(a,b,live);
    }
    expect(live.current().snapshot).toMatchObject({round:2,active:2,phase:2});
    await liveOK(b,live,auditShotW(0,'1-1-0-0','2-0-0-0'));
    await liveOK(a,live,{type:'approve'});
    await finishAllocationsU(b,a,live);
    const saves=live.current().snapshot.lastShot?.dicePools?.[0]?.saves??[];
    expect(saves.length).toBeGreaterThan(0);
    expect(saves.every(d=>d.threshold===(drift?6:5))).toBe(true);
  });
});

for(const mode of ['8″ дробные','8,05″','без CP','Battle-shock','до Shooting','после Advance'] as const)
test('СТРАТ-01 [15.06] Explosives · '+mode,async({browser,baseURL})=>{
  const source=profile('Пехота с EXPLOSIVES',['INFANTRY','EXPLOSIVES']);
  const target=profile('Цель Explosives',['INFANTRY'],{wounds:20});
  const s=seed([source],[target],[7.1,mode==='8,05″'?16.15:16.1],{
    phase:mode==='до Shooting'?1:2,round:2,scores:{1:cp(mode==='без CP'?0:2),2:cp(0)},
    ...(mode==='после Advance'?{advances:{'1-0':{turn:5,roll:2}}}:{})});
  if(mode==='Battle-shock')s.models![0].battleShocked=true;
  const use={type:'useExplosives',id:'1-0-0-0',target:'2-0',visible:true};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const before=live.current().snapshot;
    if(mode==='8″ дробные'){
      await liveOK(a,live,use);
      const label=live.current().events.at(-1)?.label??'';
      const dice=label.match(/D6: ([1-6](?:, [1-6]){5})/)?.[1]?.split(', ').map(Number);
      expect(dice).toHaveLength(6);
      expect(live.current().snapshot.models![1].wounds).toBe(20-dice!.filter(n=>n>=4).length);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
      await liveBlocked(a,live,use,/Explosives/);
    }else{
      await liveBlocked(a,live,use,/Explosives|CP/i);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(before.scores?.[1]?.cp);
      expect(live.current().snapshot.models![1].wounds).toBe(20);
    }
  });
});

test('СТРАТ-01 [15.04] Insane Bravery · автоматический успех и один раз за бой',async({browser,baseURL})=>{
  const s=seed([foe,foe],[foe],[16,23,42],{phase:0,round:2,active:1,scores:{1:cp(2),2:cp(0)}});
  s.models![0].wounds=3;s.models![1].wounds=3;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const act=(id:string)=>({type:'useInsaneBravery',id});
    await liveOK(a,live,act('1-0-0-0'));
    const now=live.current().snapshot;
    expect(now.insaneBraveryUsed).toEqual([1]);
    expect(now.scores?.[1]?.cp).toBe(1);
    expect(now.diceStats?.[1]?.d6?.count??0).toBe(0);
    expect(now.models![0].battleShocked??false).toBe(false);
    await liveBlocked(a,live,act('1-1-0-0'),/Insane Bravery|Battle-shock/i);
  });
});

for(const mode of ['стена','ближний скрыт, дальний видит','ближний видит','нет ключевого слова','дальность и видимость до одного отряда'] as const)
test('СТРАТ-02 [15.06] Explosives: '+mode,async({browser,baseURL})=>{
  const grenade=profile('Метатель',['INFANTRY','GRENADES']);
  const ordinary=profile('Без гранат',['INFANTRY']);
  const target=profile('Цель за преградой',['INFANTRY'],{wounds:20});
  const split=mode==='дальность и видимость до одного отряда';
  const distant=mode==='ближний скрыт, дальний видит';
  const wall=mode==='стена'||distant||split;
  const sourceUnit={name:'Отряд метателя',models:[(mode==='нет ключевого слова'?ordinary:grenade).models[0],...(distant?[grenade.models[0]]:[])]};
  const enemyUnit={name:'Цель',models:[target.models[0],...(split?[target.models[0]]:[])]};
  const s=seed([sourceUnit],[enemyUnit],distant?[13,11.2,21.5]:split?[13,21.5,21.5]:[13,21.5],{
    phase:2,scores:{1:cp(2),2:cp(0)},layout:{...plain,terrain:wall?[{name:'Сплошная стена',category:'dense',height:8,polygon:rect(16,16,.4,split||distant?4.1:7),platforms:[]}]:[]}});
  if(distant)s.models![1].position!.y=21.7;
  if(split)s.models![2].position!.y=23;
  const use=(id:string)=>({type:'useExplosives',id,target:'2-0',visible:true});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(mode==='ближний видит'||split){
      await liveOK(a,live,use('1-0-0-0'));
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
      expect(live.current().events.at(-1)?.label).toMatch(/D6: [1-6](, [1-6]){5}/);
    }else{
      await liveBlocked(a,live,use('1-0-0-0'),/Explosives/);
      if(distant)await liveBlocked(a,live,use('1-0-1-0'),/Explosives/);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
      expect(live.current().snapshot.models!.find(m=>m.owner===2)!.wounds).toBe(20);
    }
  });
});

for(const [mode,gap] of [['defend',6],['defend',6.05],['fray',6],['fray',6.05]] as const)
test('ФРАКЦИЯ-10 · СТРАТ-02 [15.11] Instinctive Defence '+mode+' · '+gap+'″',async({browser,baseURL})=>{
  const prime=profile('Tyranid Prime with Lash Whip',['TYRANIDS','INFANTRY','CHARACTER'],{weapons:[blade]});
  const bearer={...prime,enhancements:['Instinctive Defence']};
  const harvester=profile('Psychophage',['TYRANIDS','MONSTER','HARVESTER'],{weapons:[blade]});
  const guard=profile('Отряд, принявший чардж',['TYRANIDS','INFANTRY'],{weapons:[blade]});
  const s=seed([foe],[bearer,harvester,guard],[20.45,16.9,15.9-gap,23.5],{
    phase:3,armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Assimilation Swarm']},scores:{1:cp(0),2:cp(2)}});
  let completed=false;
  for(let attempt=0;attempt<4&&!completed;attempt++)await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'rollCharge',id:'1-0-0-0',targets:['2-2']});
    if(live.current().snapshot.charges?.['1-0']?.failed)return; // Natural low roll: use another isolated game.
    await liveOK(a,live,{type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:22,y:19}}]});
    expect(live.current().snapshot.charges?.['1-0']).toMatchObject({moved:true,successful:true});
    await liveOK(a,live,{type:'request'});
    await liveOK(b,live,{type:'react'});
    expect(live.current().snapshot.pending).toMatchObject({type:'transition',reaction:2});
    await liveOK(b,live,{type:'rollCountercharge',id:'2-0-0-0',mode,targets:['1-0']});
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(2-(mode==='fray'?2:1)+Number(gap===6));
    expect(live.current().snapshot.charges?.['2-0']?.dice).toHaveLength(2);
    completed=true;
  });
  expect(completed).toBe(true);
});

for(const leapersFirst of [false,true])test('ФРАКЦИЯ-10 · СТРАТ-02 [15.11] Pouncing Leap '+(leapersFirst?'до':'после')+' обычной стратагемы',async({browser,baseURL})=>{
  const ordinary=profile('Обычный отряд Tyranids',['TYRANIDS','INFANTRY']);
  const leapers=profile("Von Ryan's Leapers",['TYRANIDS','INFANTRY'],{rules:['Pouncing Leap']});
  const s=seed([foe],[ordinary,leapers,leapers,ordinary,ordinary],[20.45,16.9,18.5,20.5,23.1,23.5],{
    phase:3,armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Assimilation Swarm']},scores:{1:cp(0),2:cp(2)}});
  for(const [i,y] of [[2,15.55],[3,15.8],[4,15.8]])s.models![i].position!.y=y;
  let completed=false;
  for(let attempt=0;attempt<4&&!completed;attempt++)await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'rollCharge',id:'1-0-0-0',targets:['2-4']});
    if(live.current().snapshot.charges?.['1-0']?.failed)return; // Natural low roll: use another isolated game.
    await liveOK(a,live,{type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:22,y:19}}]});
    expect(live.current().snapshot.charges?.['1-0']).toMatchObject({moved:true,successful:true});
    await liveOK(a,live,{type:'request'});
    await liveOK(b,live,{type:'react'});
    const intervene=(i:number,discount=false)=>({type:'rollCountercharge',id:'2-'+i+'-0-0',mode:'defend',targets:['1-0'],
      ...(discount?{discount:'2-'+i+'-0-0'}:{})});
    for(const i of leapersFirst?[1,0,2]:[0,1,2]){
      const cpBefore=live.current().snapshot.scores?.[2]?.cp??0;
      await liveOK(b,live,intervene(i,i!==0));
      const charge=live.current().snapshot.charges?.['2-'+i];
      expect(charge?.independentCountercharge??false).toBe(i!==0);
      expect(live.current().snapshot.scores?.[2]?.cp).toBe(cpBefore-Number(i===0));
      if(!charge?.moved)await liveOK(b,live,{type:'finishCharge',id:'2-'+i+'-0-0'});
    }
    await liveBlocked(b,live,intervene(3),/уже использована/i);
    await liveBlocked(b,live,intervene(1,true),/уже был целью|недоступна|уже использована/i);
    completed=true;
  });
  expect(completed).toBe(true);
});

for(const [auraGap,recipientGap,alive] of [[12,9,true],[12.05,9,true],[12,9.05,true],[12,9,false],[12.05,6,true]] as const)
test('ФРАКЦИЯ-10 Biophagic Flow · '+auraGap+'″ к источнику, '+recipientGap+'″ к цели, носитель жив '+alive,async({browser,baseURL})=>{
  const prime={...profile('Tyranid Prime with Lash Whip',['TYRANIDS','CHARACTER','INFANTRY']),
    enhancements:['Biophagic Flow (Aura)']};
  const recipient=profile('Раненый получатель',['TYRANIDS','INFANTRY'],{wounds:12});
  const s=seed([prime,harvest09,recipient],[foe],[20-1-auraGap,20,21+recipientGap,48],{
    ...assimilation09,phase:0,round:2,scores:{1:cp(0),2:cp(0)}});
  s.models![0].wounds=alive?8:0;
  s.models![2].wounds=5;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action=regenerate09('1-1','1-2','1-2-0-0');
    const allowed=recipientGap<=6||alive&&auraGap<=12&&recipientGap<=9;
    if(allowed){
      await liveOK(a,live,action);
      expect([7,8,9]).toContain(live.current().snapshot.models![2].wounds);
    }else{
      await liveBlocked(a,live,action,/Feed the Swarm/);
      expect(live.current().snapshot.models![2].wounds).toBe(5);
    }
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
  });
});

for(const harvester of [true,false])test('ФРАКЦИЯ-10 · СТРАТ-02 Broodguard Impulse · настоящее уничтожение, Harvester '+harvester,async({browser,baseURL})=>{
  const killer=profile('Соперник, уничтоживший цель',['INFANTRY'],{wounds:110,weapons:[{...shooter,name:'Гарантированный залп',attacks:32,hit:null,keywords:['Torrent'],strength:12,ap:-6}]});
  const bystander={...killer,name:'Другой противник'};
  const victim=profile('Уничтоженная цель',['TYRANIDS',...(harvester?['HARVESTER','MONSTER']:['INFANTRY'])],{wounds:1,save:6});
  const fighter=profile('Ответ Tyranids',['TYRANIDS','INFANTRY'],{wounds:40,weapons:[{...shooter,attacks:24,range:32,hit:null,keywords:['Torrent'],strength:5,ap:-2}]});
  const s=seed([victim,fighter,fighter],[killer,bystander],[24,26,27,32,35],{
    ...assimilation09,phase:2,active:2,round:2,scores:{1:cp(2),2:cp(0)}});
  s.models![0].position!.y=15;s.models![2].position!.y=23;s.models![4].position!.y=23;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use={type:'useBroodguardImpulse',unit:'1-0'};
    await liveBlocked(a,live,use,/Broodguard Impulse/);
    await liveOK(b,live,auditShotW(0,'1-0-0-0','2-0-0-0'));
    await liveOK(a,live,{type:'approve'});
    await finishAllocationsU(b,a,live);
    expect(live.current().snapshot.models![0].wounds).toBe(0);
    if(harvester){
      await liveOK(a,live,use);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
      expect(live.current().snapshot.broodguardPrey?.[1]).toEqual(['2-0']);
      await liveBlocked(a,live,use,/Broodguard Impulse/);
    }else{
      await liveBlocked(a,live,use,/Broodguard Impulse/);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
      return;
    }
    await clearAttackResults(a,b);
    for(let i=0;i<5;i++)await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot).toMatchObject({round:3,active:1,phase:2});
    for(const i of [0,1]){
      await liveOK(a,live,auditShotW(0,'2-'+i+'-0-0','1-'+(i+1)+'-0-0'));
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live,i+2);
      expect(live.current().snapshot.lastShot?.dicePools?.[0]?.wound.threshold).toBe(i===0?3:4);
      await clearAttackResults(a,b);
    }
  });
});

test('СТРАТ-02 [15.06] меню Explosives: доступна только видимая цель',async({browser,baseURL})=>{
  const source=profile('Метатель Explosives',['INFANTRY','EXPLOSIVES']);
  const target=profile('Цель на виду',['INFANTRY'],{wounds:20});
  const hidden=profile('Цель за стеной',['INFANTRY'],{wounds:20});
  const s=seed([source],[target,hidden],[13,13,21.5],{phase:2,scores:{1:cp(2),2:cp(0)},
    layout:{...plain,terrain:[{name:'Сплошная стена',category:'dense',height:8,polygon:rect(16,16,.4,7),platforms:[]}]}});
  s.models![1].position!.y=24;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await a.locator('[data-board-model="1-0-0-0"]').click();
    await a.getByRole('button',{name:'Explosives',exact:true}).click();
    await expect(a.getByRole('button',{name:/видимый Цель за стеной/i})).toHaveCount(0);
    await a.getByRole('button',{name:/видимый Цель на виду/i}).click();
    await expect.poll(()=>live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await expect(b.getByText(/Explosives.*Цель на виду.*D6/).first()).toBeAttached();
  });
});

for(const [gap,wall] of [[18,false],[18.05,false],[18,true]] as const)
test('СТРАТ-02 [15.06] Gheistskull · '+gap+'″, стена '+wall,async({browser,baseURL})=>{
  const source=profile('Imperial Navy Breachers',['AGENTS OF THE IMPERIUM','INFANTRY','GRENADES'],{rules:['Gheistskull']});
  const target=profile('Удалённая цель',['INFANTRY'],{wounds:20});
  const s=seed([source],[target],[12.1,13.1+gap],{phase:2,scores:{1:cp(2),2:cp(0)},
    layout:{...plain,terrain:wall?[{name:'Стена',category:'dense',height:8,polygon:rect(21,16,.4,7),platforms:[]}]:[]}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use={type:'useExplosives',id:'1-0-0-0',target:'2-0',visible:true};
    await liveBlocked(a,live,use,/Explosives/);
    if(!wall&&gap===18){
      await liveOK(a,live,{...use,option:'gheistskull'});
      expect(live.current().snapshot.gheistskullUsed).toEqual(['1-0']);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
      await liveBlocked(a,live,{...use,option:'gheistskull'},/Explosives/);
    }else{
      await liveBlocked(a,live,{...use,option:'gheistskull'},/Explosives/);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
    }
  });
});

for(const gap of [6,6.05])test('ФРАКЦИЯ-10 Instinctive Defence · реальная очерёдность Fight, Harvester '+gap+'″',async({browser,baseURL})=>{
  const prime={...profile('Tyranid Prime with Lash Whip',['TYRANIDS','INFANTRY','CHARACTER'],{wounds:50,weapons:[blade]}),
    enhancements:['Instinctive Defence']};
  const harvester=profile('Psychophage',['TYRANIDS','MONSTER','HARVESTER']);
  const neutral=profile('Обычный противник',['INFANTRY'],{wounds:80,weapons:[blade]});
  const first=fighter('Другое столкновение Fights First',true);
  const defenderFirst=fighter('Другой защитник Fights First',true);
  const s=seed([neutral,first],[prime,harvester,defenderFirst],[23.5,36,22,21-gap,37.6],{
    phase:4,armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Assimilation Swarm']},
    fightMovement:fightSteps,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const primary={...auditShotW(0,'2-2-0-0','1-1-0-0'),mode:'melee'};
    const bearer={...auditShotW(0,'1-0-0-0','2-0-0-0'),mode:'melee'};
    await liveBlocked(b,live,bearer,/очередь|сначала|активац|выберите|не может/i);
    await liveOK(a,live,primary);
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    await clearAttackResults(a,b);
    if(gap===6){
      await liveOK(b,live,bearer);
      await liveOK(a,live,{type:'approve'});
      await finishAllocationsU(b,a,live,2);
      expect(live.current().snapshot.fighting?.used).toContain('2-0');
    }else{
      await liveBlocked(b,live,bearer,/очередь|сначала|активац|выберите|не может/i);
      await liveOK(b,live,{...auditShotW(0,'1-1-0-0','2-2-0-0'),mode:'melee'});
      await liveOK(a,live,{type:'approve'});
      await finishAllocationsU(b,a,live,2);
      expect(live.current().snapshot.fighting?.used).toContain('2-2');
    }
  });
});

for(const [label,lossDistance,healDistance,shock,late] of [
  ['две границы 6″',6,6,'none',false],
  ['потеря в 6,05″',6.05,6,'none',false],
  ['получатель в 6,05″',6,6.05,'none',false],
  ['шок у Harvester',6,6,'source',false],
  ['шок у получателя',6,6,'recipient',false],
  ['после следующей нелетальной атаки',6,6,'none',true],
] as const)test('ФРАКЦИЯ-11 · СТРАТ-03 Reclaim Biomass · '+label,async({browser,baseURL})=>{
  const casualty=profile('Уязвимая модель Tyranids',['TYRANIDS','INFANTRY'],{wounds:1,save:6});
  const harvest=profile('Psychophage',['TYRANIDS','MONSTER','HARVESTER'],{wounds:12});
  const recipient=profile('Раненый получатель',['TYRANIDS','INFANTRY'],{wounds:12});
  const attacker=profile('Вражеский стрелок',['INFANTRY'],{weapons:[{...shooter,hit:null,keywords:['Torrent'],attacks:28,strength:12,ap:-6}]});
  const other=profile('Второй вражеский стрелок',['INFANTRY'],{weapons:[{...shooter,hit:null,keywords:['Torrent'],attacks:1,strength:8,ap:-3}]});
  const s=seed([casualty,harvest,recipient,recipient],[attacker,other],[19-lossDistance,20,21+healDistance,38,19-lossDistance,38],{
    ...assimilation09,phase:2,active:2,round:2,scores:{1:cp(2),2:cp(0)}});
  s.models![2].wounds=5;
  s.models![4].position!.y=28;s.models![5].position!.y=28;
  if(shock!=='none')s.models![shock==='source'?1:2].battleShocked=true;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=regenerate09('1-1','1-2','1-2-0-0','Reclaim Biomass');
    await liveBlocked(a,live,use,/Reclaim Biomass/);
    await liveOK(b,live,auditShotW(0,'1-0-0-0','2-0-0-0'));
    await liveOK(a,live,{type:'approve'});
    await finishAllocationsU(b,a,live);
    expect(live.current().snapshot.models![0].wounds).toBe(0);
    if(late){
      await clearAttackResults(a,b);
      await liveOK(b,live,auditShotW(0,'1-3-0-0','2-1-0-0'));
      await liveOK(a,live,{type:'approve'});
      await finishAllocationsU(b,a,live,2);
      expect(live.current().snapshot.models![3].wounds).toBeGreaterThanOrEqual(11);
    }
    if(late||lossDistance>6||healDistance>6||shock==='source'){
      await liveBlocked(a,live,use,/Reclaim Biomass/);
      expect(live.current().snapshot.models![2].wounds).toBe(5);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
    }else{
      await liveBlocked(a,live,regenerate09('1-1','1-0',undefined,'Reclaim Biomass'),/Reclaim Biomass/);
      await liveOK(a,live,use);
      expect([7,8,9]).toContain(live.current().snapshot.models![2].wounds);
      expect(live.current().snapshot.models![2].battleShocked??false).toBe(shock==='recipient');
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
      await liveBlocked(a,live,use,/Reclaim Biomass/);
    }
  });
});

for(const status of ['своя точка','вражеская точка','вне точки'] as const)
test('ФРАКЦИЯ-11 · СТРАТ-03 Ablative Carapace · '+status,async({browser,baseURL})=>{
  const w={...shooter,attacks:16,range:28,hit:null,strength:14,ap:-6,damage:2,keywords:['Torrent']};
  const gunner=profile('Стрелок с двумя профилями',['INFANTRY'],{weapons:[w,{...w,name:'Второй профиль'}]});
  const enemyOC=profile('Контролирует точку противника',['INFANTRY'],{oc:8});
  const pyro=profile('Pyrovores',['TYRANIDS','HARVESTER','INFANTRY'],{wounds:99,toughness:5,oc:2});
  const other=profile('Обычная цель',['TYRANIDS','INFANTRY'],{wounds:99});
  const s=seed([gunner,enemyOC],[pyro,pyro,other],[24,status==='вражеская точка'?18.6:10,24,28,31],{
    phase:2,round:2,armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Assimilation Swarm']},scores:{1:cp(0),2:cp(3)},
    layout:{...plain,objectives:[{name:'Проверочная точка',marker:{x:status==='вне точки'?42:21,y:19}}]}});
  s.models![0].position!.y=29;s.models![3].position!.y=22;
  const use=(id:string)=>({type:'useRosterStratagem',rule:'Ablative Carapace',units:[id]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(b,live,use('2-0'),/Ablative Carapace/);
    const shot=auditShotW(0,'2-0-0-0','1-0-0-0');
    const extra={attacker:'1-0-0-0',target:'2-2-0-0',weapon:1};
    await liveOK(a,live,{...shot,additionalWeapons:[extra]});
    await liveBlocked(b,live,use('2-1'),/Ablative Carapace/);
    await liveOK(b,live,use('2-0'));
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(1);
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const threshold=status==='своя точка'?4:5;
    const last=live.current().snapshot.lastShot!;
    const rolls=last.feelNoPainRolls??[];
    expect(rolls.length).toBeGreaterThan(0);
    expect(rolls.every(r=>r.id==='2-0-0-0'&&r.threshold===threshold)).toBe(true);
    expect(live.current().snapshot.models![2].wounds).toBe(99-rolls.filter(r=>r.rolled<threshold).length);
    expect(last.dicePools?.[1]?.feelNoPain).toEqual([]);
    await clearAttackResults(a,b);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(3);
    const effects=live.current().snapshot.rosterStratagemEffects??{};
    expect(effects['Ablative Carapace:2-0']).not.toBe('2:1:3');
  });
});

for(const [tactical,alreadyShot] of [[false,false],[true,false],[true,true]] as const)
test('СТРАТ-03 [15.06] Explosives после Fall Back · Tactical '+tactical+', уже стрелял '+alreadyShot,async({browser,baseURL})=>{
  const marine=profile('Intercessor Squad',['ADEPTUS ASTARTES','INFANTRY','EXPLOSIVES'],{rules:['Combat Doctrines'],weapons:[shooter]});
  const enemy=profile('Противник',['INFANTRY'],{wounds:22});
  const s=seed([marine,marine],[enemy],[24,22,26],{
    phase:0,phaseOpening:'2:1:0',round:2,armyFactions:{1:'Adeptus Astartes'},scores:{1:cp(3),2:cp(0)}});
  s.models![1].position!.y=23;
  const explosives=(id:string)=>({type:'useExplosives',id,target:'2-0',visible:true});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(tactical)await liveOK(a,live,{type:'selectCombatDoctrine',mode:'tactical'});
    else await liveOK(a,live,{type:'selectCombatDoctrine'});
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(1);
    await liveOK(a,live,{type:'declareFallBack',id:'1-0-0-0',mode:'ordered'});
    await liveOK(a,live,{type:'finishFallBack',unit:'1-0',moves:[{id:'1-0-0-0',position:{x:19,y:19}}]});
    expect(live.current().snapshot.fallBacks?.['1-0']?.moved).toBe(true);
    await advanceAuditPhase(a,b,live);
    const before=live.current().snapshot.scores?.[1]?.cp??0;
    if(alreadyShot){
      await liveOK(a,live,auditShotW(0));
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live);
      await clearAttackResults(a,b);
    }
    if(tactical&&!alreadyShot){
      await liveOK(a,live,explosives('1-0-0-0'));
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(before-1);
      expect(live.current().events.at(-1)?.label).toMatch(/D6: [1-6](, [1-6]){5}/);
      await liveBlocked(a,live,explosives('1-1-0-0'),/Explosives/);
      await liveOK(a,live,auditShotW(0));
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live);
    }else{
      await liveBlocked(a,live,explosives('1-0-0-0'),/Explosives/);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(before);
    }
  });
});

for(const mainstay of [false,true])test('СТРАТ-04 [15.06] Explosives во время Vital Link · Tactical Mainstay '+mainstay,async({browser,baseURL})=>{
  const model=profile(mainstay?'Intercessor Squad':'Контрольный отряд без Tactical Mainstay',['ADEPTUS ASTARTES','INFANTRY','EXPLOSIVES'],{rules:mainstay?['Tactical Mainstay']:[],weapons:[shooter]});
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
  const s=seed([model],[profile('Цель за пределами маркера',['INFANTRY'],{wounds:24})],[20,28],{
    phase:2,round:2,layout:{...plain,objectives:[{name:'Центральная цель 1',marker:{x:20,y:19}}]},
    setup:{sideWinner:1,defender:1,ready:[1,2]},scores:{1:cp(2),2:cp(0)},armyFactions:{1:'Adeptus Astartes'},
    missions:{pack:vitalPack,queued:[],players:{1:{...common,primary:'Vital Link'},2:{...common,primary:'Destroyer’s Wrath'}}}});
  const use={type:'useExplosives',id:'1-0-0-0',target:'2-0',visible:true};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'beginObjectiveMissionAction',unit:'1-0',objective:0});
    expect(live.current().snapshot.unitActions?.['1-0']).toBe(5);
    if(mainstay){
      await liveOK(a,live,use);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
      expect(live.current().snapshot.unitActions?.['1-0']).toBe(5);
      expect(live.current().events.at(-1)?.label).toMatch(/D6: [1-6](, [1-6]){5}/);
    }else{
      await liveBlocked(a,live,use,/Explosives/);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
    }
  });
});

for(const [name,rule,faction,nativeFirst] of [
  ['Krieg Combat Engineers','Grenadiers','ASTRA MILITARUM',true],
  ['Krieg Combat Engineers','Grenadiers','ASTRA MILITARUM',false],
  ['Reductus Saboteur','Primed and Ready','GENESTEALER CULTS',true],
  ['Reductus Saboteur','Primed and Ready','GENESTEALER CULTS',false],
] as const)test('ФРАКЦИЯ-12 · СТРАТ-04 Explosives '+rule+' · бесплатный сначала '+nativeFirst,async({browser,baseURL})=>{
  const special=profile(name,[faction,'INFANTRY','GRENADES',...(rule==='Primed and Ready'?['CHARACTER']:['REGIMENT','SMOKE'])],{rules:[rule]});
  const ordinary=profile('Другой метатель',[faction,'INFANTRY','EXPLOSIVES']);
  const s=seed([special,ordinary],[profile('Цель',['INFANTRY'],{wounds:25})],[16,17,24],{
    phase:2,round:2,scores:{1:cp(2),2:cp(0)}});
  s.models![1].position!.y=21;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const native={type:'useExplosives',id:'1-0-0-0',target:'2-0',option:'native',visible:true};
    const paid={type:'useExplosives',id:'1-1-0-0',target:'2-0',visible:true};
    await liveBlocked(a,live,{...native,id:'1-1-0-0'},/Explosives/);
    await liveOK(a,live,nativeFirst?native:paid);
    const label=live.current().events.at(-1)?.label??'';
    expect(label).toMatch(/D6: [1-6](, [1-6]){5}/);
    if(nativeFirst)expect(label).toContain(rule);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(nativeFirst?2:1);
    await liveBlocked(a,live,nativeFirst?paid:native,/Explosives/);
    await liveBlocked(a,live,nativeFirst?native:paid,/Explosives/);
  });
});

for(const gap of [6,6.05])test('СТРАТ-04 [15.11] Into the Fray против не чарджившего · '+gap+'″',async({browser,baseURL})=>{
  test.setTimeout(75000);
  const fighter=profile('Контратакующий',['INFANTRY'],{weapons:[blade]});
  const s=seed([foe,foe],[fighter],[21+gap,20,20],{phase:3,round:2,scores:{1:cp(0),2:cp(2)}});
  s.models![1].position!.y=15;
  let witnessed=false;
  for(let attempt=0;attempt<6&&!witnessed;attempt++)await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'request'});
    await liveOK(b,live,{type:'react'});
    const act=(mode:string,target='1-0')=>({type:'rollCountercharge',id:'2-0-0-0',mode,targets:[target]});
    await liveBlocked(b,live,act('defend'),/нет подходящих целей|допустимые цели/i);
    if(gap>6){
      await liveBlocked(b,live,act('fray'),/допустимые цели|нет подходящих/i);
      expect(live.current().snapshot.scores?.[2]?.cp).toBe(2);
      witnessed=true;
      return;
    }
    await liveOK(b,live,act('fray'));
    const charge=live.current().snapshot.charges?.['2-0'];
    expect(charge?.countercharge).toBe('fray');
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(0);
    if(charge!.dice.reduce((a,b)=>a+b,0)<=6)return;
    expect(live.current().events.at(-1)?.label).toMatch(/= 6″/);
    const move=(x:number,y:number)=>({type:'reformUnit',id:'2-0-0-0',moves:[{id:'2-0-0-0',position:{x,y}}]});
    await liveBlocked(b,live,move(26.1,19.65),/дальн|лимит|чардж/i);
    await liveOK(b,live,move(26,19));
    witnessed=true;
  });
  expect(witnessed).toBe(true);
});

for(const phase of [2,4])test('ФРАКЦИЯ-12 · СТРАТ-04 Subdermal Cysts · '+(phase===2?'Shooting':'Fight'),async({browser,baseURL})=>{
  const shoot={...shooter,attacks:20,hit:null,keywords:['Torrent'],strength:13,ap:-6,damage:3};
  const melee={...blade,attacks:26,hit:2,strength:13,ap:-6,damage:3};
  const attacker=profile('Нападающий',['INFANTRY'],{weapons:[phase===2?shoot:melee]});
  const monster=profile('Screamer-Killer',['TYRANIDS','MONSTER'],{wounds:200,save:6,weapons:[blade]});
  const infantry=profile('Контрольная пехота',['TYRANIDS','INFANTRY'],{wounds:110,save:6,weapons:[blade]});
  const s=seed(phase===2?[attacker,attacker]:[attacker],[monster,infantry],phase===2?[12,12,23,25]:[20,21.5,18.5],{
    phase,round:2,armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Crusher Stampede']},scores:{1:cp(0),2:cp(3)},
    ...(phase===4?{fightMovement:{...fightSteps,phase:'2:1:4'}}:{})});
  if(phase===2){s.models![1].position!.y=22;s.models![3].position!.y=23;}
  const use=(u:string)=>({type:'useRosterStratagem',rule:'Subdermal Cysts',units:[u]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(b,live,use('2-0'),/Subdermal Cysts/);
    await liveOK(a,live,{...auditShotW(0),...(phase===4?{mode:'melee'}:{})});
    await liveBlocked(b,live,use('2-1'),/Subdermal Cysts/);
    await liveOK(b,live,use('2-0'));
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(1);
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const damage=live.current().snapshot.lastShot?.dicePools?.[0]?.damage??[];
    expect(damage.length).toBeGreaterThan(0);
    expect(damage.every(d=>d.lost===2)).toBe(true);
    if(phase===2){
      await clearAttackResults(a,b);
      await liveOK(a,live,auditShotW(0,'2-0-0-0','1-1-0-0'));
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live,2);
      const plainDamage=live.current().snapshot.lastShot?.dicePools?.[0]?.damage??[];
      expect(plainDamage.length).toBeGreaterThan(0);
      expect(plainDamage.every(d=>d.lost===3)).toBe(true);
    }
  });
});

for(const revive of [false,true])test('ФРАКЦИЯ-12 · СТРАТ-04 Rapacious Hunger без Harvester · '+(revive?'возврат':'лечение'),async({browser,baseURL})=>{
  const hunter=profile('Не-Harvester атакующий',['TYRANIDS','INFANTRY'],{count:revive?2:1,
    wounds:20,weapons:[{...blade,attacks:30,hit:2,strength:15,ap:-6}]});
  const enemy=profile('Цель на одну рану',['INFANTRY'],{wounds:1,save:6});
  const s=seed([hunter],[enemy],revive?[20,0,21.6]:[20,21.6],{...assimilation09,round:2,phase:4,
    fightMovement:{...fightSteps,phase:'2:1:4'},scores:{1:cp(1),2:cp(0)}});
  if(revive){
    s.models![1].position=null;s.models![1].wounds=0;
  }else s.models![0].wounds=10;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=regenerate09('1-0','1-0',revive?undefined:'1-0-0-0','Rapacious Hunger');
    await liveBlocked(a,live,use,/Rapacious Hunger/);
    await liveOK(a,live,{...auditShotW(0),mode:'melee'});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.models!.at(-1)?.wounds).toBe(0);
    await liveOK(a,live,use);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
    if(revive){
      expect(live.current().snapshot.reanimation?.queue?.[0]?.remaining).toBe(1);
      await liveOK(a,live,{type:'resolveReanimation',unit:'1-0',target:'1-0-0-1',position:{x:18.9,y:19}});
      expect(live.current().snapshot.models![1]).toMatchObject({wounds:20,position:{x:18.9,y:19}});
    }else{
      expect([12,13,14]).toContain(live.current().snapshot.models![0].wounds);
      expect(live.current().events.at(-1)?.label).toMatch(/D3\+1/);
    }
  });
});

test('ФРАКЦИЯ-13 · СТРАТ-05 Biophagic Flow: 8″ для Feed the Swarm, но не для Reclaim Biomass',async({browser,baseURL})=>{
  const victim=profile('Потеря Tyranids',['TYRANIDS','INFANTRY'],{wounds:1,save:6});
  const harvest=profile('Psychophage',['TYRANIDS','MONSTER','HARVESTER']);
  const prime={...profile('Tyranid Prime with Lash Whip',['TYRANIDS','INFANTRY','CHARACTER']),enhancements:['Biophagic Flow (Aura)']};
  const body=profile('Получатель регенерации',['TYRANIDS','INFANTRY'],{wounds:14});
  const attacker=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,hit:null,keywords:['Torrent'],attacks:28,strength:12,ap:-6}]});
  const s=seed([victim,harvest,body,body,prime],[attacker],[13,20,27,29,20,13],{
    ...assimilation09,phase:2,active:2,round:2,scores:{1:cp(2),2:cp(0)}});
  s.models![2].wounds=5;s.models![3].wounds=5;s.models![4].position!.y=10;s.models![5].position!.y=29;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(b,live,auditShotW(0,'1-0-0-0','2-0-0-0'));
    await liveOK(a,live,{type:'approve'});
    await finishAllocationsU(b,a,live);
    expect(live.current().snapshot.models![0].wounds).toBe(0);
    await liveBlocked(a,live,regenerate09('1-1','1-3','1-3-0-0','Reclaim Biomass'),/Reclaim Biomass/);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
    await liveOK(a,live,regenerate09('1-1','1-2','1-2-0-0','Reclaim Biomass'));
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    expect([7,8,9]).toContain(live.current().snapshot.models![2].wounds);
    expect(live.current().snapshot.models![3].wounds).toBe(5);
    await clearAttackResults(a,b);
    for(let i=0;i<3;i++)await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot).toMatchObject({phase:0,active:1,round:3});
    const cpBefore=live.current().snapshot.scores?.[1]?.cp;
    await liveOK(a,live,regenerate09('1-1','1-3','1-3-0-0'));
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(cpBefore);
    expect([7,8,9]).toContain(live.current().snapshot.models![3].wounds);
  });
});

test('ФРАКЦИЯ-13 · СТРАТ-05 Reinforced Hive Node: два профиля первого стрелка, затем истечение',async({browser,baseURL})=>{
  const w={...shooter,attacks:24,hit:null,keywords:['Torrent'],strength:12,ap:-1};
  const gunner=profile('Первый стрелок',['INFANTRY'],{weapons:[w,{...w,name:'Второй профиль',attacks:36,strength:14}]});
  const next=profile('Следующий стрелок',['INFANTRY'],{weapons:[w]});
  const target=profile('Maleceptor',['TYRANIDS','MONSTER','SYNAPSE'],{save:3,wounds:130});
  const neighbor=profile('Не выбранная цель SYNAPSE',['TYRANIDS','INFANTRY','SYNAPSE']);
  const s=seed([gunner,next],[target,neighbor],[12,12,24,26],{
    phase:2,round:2,armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Synaptic Nexus']},scores:{1:cp(0),2:cp(2)}});
  s.models![1].position!.y=22;s.models![3].position!.y=22;
  const use=(u:string)=>({type:'useRosterStratagem',rule:'Reinforced Hive Node',units:[u]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(b,live,use('2-0'),/Reinforced Hive Node/);
    await liveOK(a,live,{...auditShotW(0),additionalWeapons:[{attacker:'1-0-0-0',target:'2-0-0-0',weapon:1}]});
    await liveBlocked(b,live,use('2-1'),/Reinforced Hive Node/);
    await liveOK(b,live,use('2-0'));
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(1);
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const first=live.current().snapshot.lastShot?.dicePools??[];
    expect(first).toHaveLength(2);
    expect(first.every(pool=>pool.saves.length>0&&pool.saves.every(s=>s.threshold===3&&s.ap===0&&s.saved===(s.final>=3)))).toBe(true);
    await clearAttackResults(a,b);
    await liveOK(a,live,auditShotW(0,'2-0-0-0','1-1-0-0'));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live,2);
    const saves=live.current().snapshot.lastShot?.dicePools?.[0]?.saves??[];
    expect(saves.length).toBeGreaterThan(0);
    console.log('HIVE-NODE-NATURAL-THREES', JSON.stringify({first:first.map(pool=>pool.saves.filter(s=>s.original===3).length),second:saves.filter(s=>s.original===3).length}));
    expect(saves.every(s=>s.threshold===4&&s.ap===-1&&s.saved===(s.final>=4))).toBe(true);
  });
});

test('ФРАКЦИЯ-14 · СТРАТ-06 Imperative Dominance истекает к следующей своей Command',async({browser,baseURL})=>{
  const own=profile('Подопечный',['TYRANIDS','INFANTRY'],{wounds:100});
  const s=seed([tyrant07,own],[foe],[13,20,43],{...nexus08,phase:0,phaseOpening:'2:1:0',round:2,scores:{1:cp(2),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use={type:'useImperativeDominance',unit:'1-1',mode:'Surging Vitality'};
    await liveOK(a,live,use);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await advanceAuditPhase(a,b,live);
    await liveOK(a,live,{type:'rollAdvance',id:'1-1-0-0'});
    expect(live.current().snapshot.advances?.['1-1']?.bonus).toBe(1);
    for(let i=0;i<12;i++){
      const n=live.current().snapshot;
      if(n.active===1&&n.round===3&&n.phase===0)break;
      await advanceAuditPhase(a,b,live);
    }
    expect(live.current().snapshot).toMatchObject({round:3,active:1,phase:0});
    await advanceAuditPhase(a,b,live);
    await liveBlocked(a,live,use,/Imperative Dominance/);
    await liveOK(a,live,{type:'rollAdvance',id:'1-1-0-0'});
    expect(live.current().snapshot.advances?.['1-1']?.bonus??0).toBe(0);
  });
});

for(const harvester of [false,true])test('ФРАКЦИЯ-14 · СТРАТ-06 Secure Biomass Lethal Hits, Harvester '+harvester,async({browser,baseURL})=>{
  const own=profile(harvester?'Haruspex':'Tyranid боец',['TYRANIDS','INFANTRY',...(harvester?['HARVESTER']:[])],
    {wounds:100,weapons:[{...blade,hit:3,attacks:54,strength:5,ap:-1}]});
  const target=profile('Мишень Secure Biomass',['INFANTRY'],{wounds:150});
  const s=seed([own],[target],[20,21.5],{...assimilation09,phase:4,round:2,
    fightMovement:{...fightSteps,phase:'2:1:4'},scores:{1:cp(2),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use={type:'useRosterStratagem',rule:'Secure Biomass',units:['1-0']};
    await liveBlocked(b,live,{...use,units:['2-0']},/Secure Biomass|Недопустимые/);
    await liveOK(a,live,use);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await liveBlocked(a,live,use,/Secure Biomass|Недопустимые/);
    await liveOK(a,live,{...auditShotW(0),mode:'melee'});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const shot=live.current().snapshot.lastShot!;
    const natural=shot.dicePools![0].hit.rolls;
    expect(natural).toContain(5);
    expect(natural).toContain(6);
    expect(shot.automaticWounds).toBe(natural.filter(x=>x>=(harvester?5:6)).length);
  });
});

test('ФРАКЦИЯ-14 · СТРАТ-06 Irresistible Will не переносится из Shooting в Fight',async({browser,baseURL})=>{
 const ally=profile('Tyranid рядом',['TYRANIDS','INFANTRY'],{wounds:100,weapons:[{...blade,hit:3,attacks:48,strength:5,ap:-2}]});
 const target=profile('Помеченная цель Fight',['INFANTRY'],{wounds:150});
 const s=seed([tyrant07,ally],[target],[15,20,21.5],{...nexus08,phase:2,round:2,scores:{1:cp(1),2:cp(0)}});
 await room(browser,baseURL!,s,async(a,b,live)=>{
   const use={type:'useIrresistibleWill',unit:'1-0',target:'2-0'};
   await liveOK(a,live,use);
   expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
   await advanceAuditPhase(a,b,live);
   await advanceAuditPhase(a,b,live);
   expect(live.current().snapshot.phase).toBe(4);
   await liveOK(a,live,{type:'passFightMovement',step:'pileIn'});
   await liveOK(b,live,{type:'passFightMovement',step:'pileIn'});
   await liveOK(a,live,{...auditShotW(0,'2-0-0-0','1-1-0-0'),mode:'melee'});
   await liveOK(b,live,{type:'approve'});
   await finishAllocationsU(a,b,live);
   const p=live.current().snapshot.lastShot!.dicePools![0];
   expect(p.hit.rolls).toContain(1);
   expect(p.wound.rolls).toContain(1);
   expect(p.hitRerolls??[]).toEqual([]);
   expect(p.woundRerolls??[]).toEqual([]);
 });
});

for(const payFirst of [false,true])test('ФРАКЦИЯ-15 · СТРАТ-07 Reclaim Biomass: второе уничтожение, первая покупка '+payFirst,async({browser,baseURL})=>{
  const victim=profile('Уязвимый отряд Tyranids',['TYRANIDS','INFANTRY'],{wounds:1,save:6});
  const harvest=profile('Psychophage',['TYRANIDS','MONSTER','HARVESTER'],{wounds:12});
  const recipient=profile('Раненый получатель',['TYRANIDS','INFANTRY'],{wounds:24});
  const attacker=profile('Вражеский стрелок',['INFANTRY'],{weapons:[{...shooter,hit:null,keywords:['Torrent'],attacks:28,strength:12,ap:-6}]});
  const s=seed([victim,harvest,recipient,victim],[attacker,attacker],[13,20,27,16,13,16],{
    ...assimilation09,phase:2,active:2,round:2,scores:{1:cp(2),2:cp(0)}});
  s.models![2].wounds=5;
  s.models![4].position!.y=28;s.models![5].position!.y=29;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=regenerate09('1-1','1-2','1-2-0-0','Reclaim Biomass');
    const current=()=>live.current().snapshot;
    await liveBlocked(a,live,use,/Reclaim Biomass/);
    await liveOK(b,live,auditShotW(0,'1-0-0-0','2-0-0-0'));
    await liveOK(a,live,{type:'approve'});
    await finishAllocationsU(b,a,live);
    expect(current().models![0].wounds).toBe(0);
    if(payFirst)await liveOK(a,live,use);
    const initialWounds=current().models![2].wounds;
    expect(payFirst?[7,8,9]:[5]).toContain(initialWounds);
    expect(current().scores?.[1]?.cp).toBe(payFirst?1:2);
    await clearAttackResults(a,b);
    await liveOK(b,live,auditShotW(0,'1-3-0-0','2-1-0-0'));
    await liveOK(a,live,{type:'approve'});
    await finishAllocationsU(b,a,live,2);
    expect(current().models![3].wounds).toBe(0);
    if(payFirst){
      await liveBlocked(a,live,use,/Reclaim Biomass/);
      expect(current().models![2].wounds).toBe(initialWounds);
    }else{
      await liveOK(a,live,use);
      expect([7,8,9]).toContain(current().models![2].wounds);
    }
    expect(current().scores?.[1]?.cp).toBe(1);
  });
});

test('ФРАКЦИЯ-15 Alien Cunning: передислокация на столе в своей зоне с общим лимитом',async({browser,baseURL})=>{
  const bearer={...tyrant07,enhancements:['Alien Cunning']};
  const s=seed([bearer,gaunts07,gaunts07,gaunts07],[foe],[4,6,8,10,54],{
    firstPlayer:undefined,phase:0,armyFactions:{1:'Tyranids'},rosterDetachments:{1:['Invasion Fleet']},
    layout:reserveBoard,setup:{...reserveForms([]),deployment:{next:null,skip:[],completed:['1-0','1-1','1-2','1-3','2-0']},redeployment:{next:1,passes:0}}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const move=(id:string,x:number,y:number)=>({type:'placeModel',id,position:{x,y}});
    const now=()=>live.current().snapshot;
    const reserve=(i:number)=>({type:'datasheetRedeployToReserves',id:'1-'+i+'-0-0'});
    await liveOK(a,live,{type:'beginDatasheetRedeploy',id:'1-0-0-0',rule:'Alien Cunning'});
    await liveBlocked(a,live,move('1-1-0-0',16,21),/развёртывания|зон/i);
    expect(now().setup?.redeployment?.plan?.selected).toEqual([]);
    await liveOK(a,live,move('1-1-0-0',6,25));
    await liveOK(a,live,move('1-1-0-0',7,26));
    await liveOK(a,live,reserve(2));
    await liveOK(a,live,reserve(3));
    expect(now().setup?.redeployment?.plan?.selected).toEqual(['1-1','1-2','1-3']);
    await liveBlocked(a,live,move('1-0-0-0',5,28),/Alien Cunning/);
    await liveOK(a,live,{type:'finishDatasheetRedeploy'});
    expect(now().models![1].position).toMatchObject({x:7,y:26});
    expect(now().setup?.formations?.[1]?.reserves).toEqual([2,3]);
  });
});

for(const stage of ['hit','wound','save','damage'] as const)test('ФРАКЦИЯ-15 Perfectly Adapted: реальный бесплатный переброс '+stage,async({browser,baseURL})=>{
  const w={...shooter,name:'Контрольная винтовка Perfectly Adapted',attacks:16,hit:2,range:30,strength:12,ap:stage==='damage'?-6:0,damage:stage==='damage'?'2D6' as const:1};
  const bearer={...profile('Носитель Perfectly Adapted',['TYRANIDS','CHARACTER','INFANTRY'],{wounds:50,weapons:[w]}),enhancements:['Perfectly Adapted']};
  const foeGun=profile('Соперник',['INFANTRY'],{wounds:50,weapons:[{...w,hit:null,keywords:['Torrent']}]});
  const defending=stage==='save';
  const s=seed([bearer],[foeGun],[20,30],{...invasion06,phase:2,active:defending?2:1,round:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const win=()=>now().attackRollWindow;
    await liveOK(defending?b:a,live,defending?auditShotW(0,'1-0-0-0','2-0-0-0'):auditShotW(0));
    await liveOK(defending?a:b,live,{type:'approve'});
    if(stage==='wound'||stage==='damage'){
      expect(win()?.stage).toBe('hit');
      await liveOK(a,live,{type:'resolveAttackRoll',choice:'pass'});
      if(stage==='damage'){
        expect(win()?.stage).toBe('wound');
        await liveOK(a,live,{type:'resolveAttackRoll',choice:'pass'});
      }
    }
    expect(win()).toMatchObject({owner:1,source:'1-0-0-0',rule:'Perfectly Adapted',stage});
    const die=win()!.rerollDice![0];
    await liveOK(a,live,{type:'resolveAttackRoll',choice:stage==='damage'?{rerollIndex:die.index}:{rerollIndex:die.index,commandReroll:'Perfectly Adapted'}});
    await finishAllocationsU(a,b,live);
    const pool=now().lastShot!.dicePools![0];
    const rerolls=stage==='save'?pool.saves.map(x=>x.rerollSource):stage==='hit'?pool.hitRerolls.map(x=>x.source):stage==='wound'?pool.woundRerolls.map(x=>x.source):pool.damageDice.flatMap(x=>x.rerolls.map(y=>y.source));
    expect(rerolls.filter(x=>x==='Perfectly Adapted')).toHaveLength(stage==='damage'?2:1);
    expect(now().scores?.[1]?.cp).toBe(0);
    expect(now().attackAbilityUses?.['1-0-0-0:Perfectly Adapted']).toBeTruthy();
  });
});

test('ФРАКЦИЯ-15 Perfectly Adapted: Charge бесплатно, но не второй раз в том же ходу',async({browser,baseURL})=>{
  const bearer={...profile('Носитель Perfectly Adapted',['TYRANIDS','CHARACTER','INFANTRY']),enhancements:['Perfectly Adapted']};
  const s=seed([bearer,gaunts07],[foe],[20,20,24],{...invasion06,phase:3,round:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=21;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const reroll=(id:string)=>({type:'rerollCharge',id,perfectlyAdapted:true});
    const now=()=>live.current().snapshot;
    await liveBlocked(a,live,reroll('1-0-0-0'),/Переброс чарджа/);
    await liveOK(a,live,{type:'rollCharge',id:'1-0-0-0',targets:['2-0']});
    const draws=now().diceStats?.[1]?.d6?.count??0;
    await liveOK(a,live,reroll('1-0-0-0'));
    expect(now().charges?.['1-0']).toMatchObject({rerolled:true});
    expect(now().diceStats?.[1]?.d6?.count).toBe(draws+2);
    expect(now().scores?.[1]?.cp).toBe(0);
    await liveBlocked(a,live,reroll('1-0-0-0'),/Переброс чарджа/);
  });
});

const beast15=profile('Чудовище Crusher Stampede',['TYRANIDS','MONSTER'],{movement:8});
const crusher15={armyFactions:{1:'Tyranids' as const},rosterDetachments:{1:['Crusher Stampede']},scores:{1:cp(2),2:cp(0)}};
const ferocity15=(unit='1-0')=>({type:'useRosterStratagem',rule:'Untrammelled Ferocity',units:[unit]});
test('ФРАКЦИЯ-15 · СТРАТ-07 Untrammelled Ferocity: окно при Charge и проход через стену',async({browser,baseURL})=>{
  for(const buy of [true,false]){
    const s=seed([beast15,gaunts07],[foe],[21,14,24.8],{...crusher15,phase:3,round:2,layout:wall17(5)});
    await room(browser,baseURL!,s,async(a,b,live)=>{
      const now=()=>live.current().snapshot;
      await liveBlocked(a,live,ferocity15(),/Untrammelled Ferocity/);
      await liveOK(a,live,{type:'rollCharge',id:'1-0-0-0',targets:['2-0']});
      expect(now().pendingChargeDeclaration).toMatchObject({id:'1-0-0-0'});
      await liveBlocked(b,live,ferocity15(),/чардж|Untrammelled Ferocity/i);
      await liveBlocked(a,live,ferocity15('1-1'),/Untrammelled Ferocity/);
      await expect(b.getByRole('button',{name:/^Untrammelled Ferocity · 1 CP$/})).toHaveCount(0);
      if(buy)await a.getByRole('button',{name:/^Untrammelled Ferocity · 1 CP$/}).click();
      else await a.getByRole('button',{name:'Пропустить',exact:true}).click();
      await expect.poll(()=>now().pendingChargeDeclaration).toBeUndefined();
      expect(now().charges?.['1-0']?.dice).toHaveLength(2);
      expect(now().scores?.[1]?.cp).toBe(buy?1:2);
      await liveBlocked(a,live,ferocity15(),/Untrammelled Ferocity/);
      if(buy){
        await liveOK(a,live,commandMove17(23));
        expect(now().charges?.['1-0']).toMatchObject({successful:true,moved:true});
        expect(now().models![0].position?.x).toBe(23);
        expect(now().diceStats?.[1]?.d6?.count).toBe(2);
      }else{
        await liveBlocked(a,live,commandMove17(23),/препятств|террейн|лимит/i);
        expect(now().models![0].position?.x).toBe(21);
      }
    });
  }
});

test('ФРАКЦИЯ-15 · СТРАТ-07 Untrammelled Ferocity: движение через 5″, без лишнего кубика',async({browser,baseURL})=>{
  const s=seed([beast15],[foe],[21,45],{...crusher15,phase:1,round:2,layout:wall17(5)});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveBlocked(a,live,commandMove17(24),/препятств|террейн|лимит/i);
    await liveOK(a,live,ferocity15());
    await liveOK(a,live,commandMove17(24));
    expect(now().models![0].position?.x).toBe(24);
    expect(now().scores?.[1]?.cp).toBe(1);
    expect(now().diceStats?.[1]?.d6?.count??0).toBe(0);
    expect(now().models![0].battleShocked??false).toBe(false);
    await liveBlocked(a,live,ferocity15(),/Untrammelled Ferocity/);
  });
});

const crusherName='Crusher Stampede';
function withCrusher(s:Snapshot,seat:Seat=1){
  s.rosterDetachments={[seat]:[crusherName]};
  return s;
}

for(const [wounds,upgrade,threshold,skill,woundThreshold] of [
  [8,false,4,4,4],[7,false,3,4,4],[8,true,3,3,4],[7,true,2,3,4],[4,true,2,3,4],[3,true,2,3,3],
] as const)test('ФРАКЦИЯ-16 Enhanced Senses и Enraged Behemoths · '+wounds+'W · upgrade '+upgrade,async({browser,baseURL})=>{
  const [own]=await enrichGdcRoster([profile('Carnifexes',['TYRANIDS','MONSTER','CARNIFEXES'],
    {weapons:[{...shooter,name:'Stranglethorn cannon',hit:6}]})],true);
  const cannon=own.models[0].weapons?.[0];
  expect(cannon?.hit).toBe(4);
  expect(cannon?.strength).toBe(8);
  if(upgrade)own.enhancements=['Enhanced Senses (Upgrade)'];
  const s=withCrusher(seed([own],[profile('Стрелковая цель',['INFANTRY'],{wounds:100,toughness:8})],[13,29],
    {phase:2,scores:{1:cp(0),2:cp(0)}}));
  s.models![0].wounds=wounds;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'proposeShot',attacker:s.models![0].id,target:s.models![1].id,weapon:0});
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.hit.skill).toBe(skill);
    expect(pool.hit.threshold).toBe(threshold);
    expect(pool.hit.skillRule).toBe(upgrade?'Enhanced Senses':undefined);
    expect(pool.wound.threshold).toBe(woundThreshold);
    expect(pool.hit.successes).toEqual(pool.hit.rolls.map(r=>r>=threshold));
  });
});

for(const support of [false,true])test('ФРАКЦИЯ-16 Singular Purpose · удержание под огнём, поддержка '+support,async({browser,baseURL})=>{
  test.setTimeout(120000);
  const norn=profile('Norn Emissary',['TYRANIDS','MONSTER'],{wounds:16,oc:5,toughness:11,save:2,
    rules:['Singular Purpose'],footprint:{shape:'round',diameter:100}});
  // The range and single damage isolate the official 5+ FNP on the selected marker.
  const enemy=profile('Атакующий с 16 OC',['INFANTRY'],{oc:16,weapons:[{...shooter,attacks:1,hit:null,strength:30,ap:-6,keywords:['Torrent']}]});
  const layout={...plain,objectives:[{name:'Relay',marker:{x:22,y:19}}]};
  for(let i=0;i<8;i++){
    let wounded=false;
    const s=withCrusher(seed(support?[norn,profile('Союзник с 2 OC',['TYRANIDS','INFANTRY'])]:[norn],
      [enemy],support?[20,22,25]:[20,25],{firstPlayer:2,active:2,phase:0,phaseOpening:'1:2:0',layout,scores:{1:cp(0),2:cp(0)}}));
    if(support)s.models![1].position!.y=21.6;
    await room(browser,baseURL!,s,async(a,b,live)=>{
      const read=()=>live.current().snapshot;
      await a.getByRole('region',{name:'Singular Purpose'}).getByLabel('Norn Emissary').selectOption('objective:0');
      await expect.poll(()=>read().singularPurpose?.[s.models![0].id]).toEqual({objective:0});
      await advanceAuditPhase(a,b,live);
      await advanceAuditPhase(a,b,live);
      expect(read().phase).toBe(2);
      expect(read().objectiveState?.[0].controller).toBe(1);
      expect(objectiveControlForState(read())[0].oc[1]).toBe(support?19:17);
      expect(objectiveControlForState(read())[0].oc[2]).toBe(16);
      await liveOK(b,live,{type:'proposeShot',attacker:s.models!.at(-1)!.id,target:s.models![0].id,weapon:0});
      await confirmAuditShotD(a);
      await finishAllocationsU(a,b,live);
      await clearAttackResults(a,b);
      wounded=read().models![0].wounds===15;
      if(!wounded)return;
      expect(objectiveControlForState(read())[0].oc[1]).toBe(support?17:15);
      expect(objectiveControlForState(read())[0].oc[2]).toBe(16);
      await advanceAuditPhase(a,b,live);
      expect(read().phase).toBe(3);
      expect(read().objectiveState?.[0].controller).toBe(support?1:2);
    });
    if(wounded)return;
  }
  throw new Error('Штатные кубики не дали ровно одну потерянную рану в восьми независимых комнатах');
});

for(const [mode,retained,used,melee] of [
  ['crusher-one',false,false,true],['crusher-two',true,false,true],
  ['crusher-two',false,true,true],['crusher-two',false,false,false],
] as const)test('ФРАКЦИЯ-16 Enraged Reserves · '+mode+' · fought '+used+' · melee '+melee,async({browser,baseURL})=>{
  test.skip(process.env.QA_DICE_MODE!==mode,'Отдельный тестовый сервер с явно заданным граничным кубиком');
  const unit=profile('Carnifexes',['TYRANIDS','MONSTER','CARNIFEXES'],{wounds:1,weapons:[{...blade,ap:-6,strength:12}]});
  unit.enhancements=['Enraged Reserves'];
  const enemy=profile('Проверка уничтожения',['INFANTRY'],{weapons:[{...(melee?blade:shooter),attacks:1,hit:2,strength:12,ap:-6,damage:10}]});
  const s=withCrusher(seed([unit],[enemy],melee?[20,21.5]:[20,29],
    {phase:melee?4:2,active:2,firstPlayer:2,scores:{1:cp(0),2:cp(0)}}));
  if(melee){
    const phase='1:2:4';
    s.fightMovement={...fightSteps,phase};
    if(used)s.fighting={phase,used:['1-0']};
  }
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    await liveOK(b,live,{type:'proposeShot',...(melee?{mode:'melee'}:{}),attacker:s.models![1].id,target:s.models![0].id,weapon:0});
    await confirmAuditShotD(a);
    await finishAllocationsU(a,b,live);
    expect(read().models![0].wounds).toBe(0);
    const id=s.models![0].id;
    expect(read().fightOnDeathRules?.[id]).toBe(retained?'Enraged Reserves':undefined);
    expect(read().retainedFighters?.[id]).toBeUndefined();
    if(retained){
      expect(read().models![0].position).not.toBeNull();
      await clearAttackResults(a,b);
      await liveBlocked(b,live,{type:'request'},/Сначала разыграйте Enraged Reserves/);
      await liveOK(a,live,{type:'proposeShot',mode:'melee',attacker:id,target:s.models![1].id,weapon:0});
      await confirmAuditShotD(b);
      await finishAllocationsU(a,b,live,2);
      expect(read().fightOnDeath).toBeUndefined();
      expect(read().fightOnDeathRules?.[id]).toBeUndefined();
      expect(read().lastShot?.dicePools?.[0]?.attacker).toBe(s.models![0].unit);
      expect(read().models![1].wounds).toBeLessThan(s.models![1].wounds);
    }
    // Positions of lost models can remain in the replay snapshot. The model
    // must no longer be selectable or appear as a live token for either seat.
    for(const page of [a,b])await expect(page.locator('[data-board-model="'+id+'"]')).toHaveCount(0);
  });
});

const card17=(rule:string,...units:string[])=>({type:'useRosterStratagem',rule,units});
const salvo17='Swarm-guided Salvoes';
const roar17='Savage Roar';
const monster17=profile('Crusher Monster',['TYRANIDS','MONSTER'],{wounds:180,weapons:[{...auditCarbine,hit:4,attacks:32,strength:5}]});
for(const mode of ['до выбора','после выбора','после пропуска','контроль эффекта','чужой ход','без CP'] as const)
test('ФРАКЦИЯ-17 · СТРАТ-08 Swarm-guided Salvoes · '+mode,async({browser,baseURL})=>{
  const target=profile('Цель Stealth в укрытии',['INFANTRY','STEALTH'],{wounds:150,save:4});
  // A fixture-only selection hook makes the generic explicit selection reachable
  // before any attack is proposed. No powers from this hook are used.
  const shooterUnit=mode.startsWith('после')?{...monster17,models:[{...monster17.models[0],rules:['Unmasking Suite']}]}:monster17;
  const s=withCrusher(seed([shooterUnit,rifle],[target],[13,13,24],
    {phase:2,active:mode==='чужой ход'?2:1,round:2,scores:{1:cp(mode==='без CP'?0:2),2:cp(0)},
      layout:{...plain,terrainAreas:[rect(22.4,15,7,11)],terrain:[{...lightFeature,polygon:rect(23,23,1,1)}]},
      lastRangedAttackTurn:{'2-0':4}}));
  s.models![1].position!.y=22;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=card17(salvo17,'1-0');
    await liveBlocked(a,live,card17(salvo17,'1-1'),/Swarm-guided Salvoes/);
    if(mode==='чужой ход'||mode==='без CP'){await liveBlocked(a,live,use,/Swarm-guided Salvoes/);return;}
    if(mode==='после выбора'||mode==='после пропуска'){
      await liveOK(a,live,{type:'selectShootingUnit',id:'1-0-0-0'});
      expect(live.current().snapshot.shootingSelection?.unit).toBe('1-0');
      if(mode==='после пропуска')await liveOK(a,live,{type:'selectShootingUnit',id:'1-0-0-0',finish:true});
      if(mode==='после выбора'&&process.env.QA_EXPECT_FAC17_BUG==='1'){
        await liveOK(a,live,use);
        expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
      }else{
        await liveBlocked(a,live,use,/Swarm-guided Salvoes/);
        expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
      }
      return;
    }
    if(mode==='до выбора'){
      await liveOK(a,live,use);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
      await liveBlocked(a,live,use,/Swarm-guided Salvoes/);
    }
    await liveOK(a,live,auditShotW(0));
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    const result=live.current().snapshot.lastShot!.dicePools![0];
    expect(result.hit.threshold).toBe(mode==='до выбора'?4:5);
    expect(result.hit.successes).toEqual(result.hit.rolls.map(x=>x>=result.hit.threshold!));
  });
});

for(const [leadership,pass] of [[2,true],[12,false]] as const)
test('ФРАКЦИЯ-17 · СТРАТ-08 Savage Roar · тест Battle-shock '+(pass?'пройден':'провален'),async({browser,baseURL})=>{
  test.setTimeout(75000);
  const sword={...blade,hit:3,attacks:25,strength:5};
  const attacker=profile('Атакующий',['INFANTRY'],{leadership,weapons:[sword,{...sword,name:'Второй клинок',keywords:['Extra Attacks']}]});
  const prey=profile('Пехота вне защиты',['TYRANIDS','INFANTRY'],{wounds:140,weapons:[blade]});
  for(let i=0;i<4;i++){
    let exact=false;
    const s=withCrusher(seed([attacker],[monster17,prey,monster17],[20,21.5,18.5,33],{phase:4,round:2,
      fightMovement:{...fightSteps,phase:'2:1:4'},scores:{1:cp(0),2:cp(2)}}),2);
    await room(browser,baseURL!,s,async(a,b,live)=>{
      const use=card17(roar17,'2-0');
      await liveBlocked(b,live,use,/Savage Roar/);
      const shot={...auditShotW(0),mode:'melee',additionalWeapons:[{attacker:'1-0-0-0',target:'2-1-0-0',weapon:1}]};
      await liveOK(a,live,shot);
      await liveBlocked(b,live,card17(roar17,'2-1'),/Savage Roar/);
      await liveBlocked(b,live,card17(roar17,'2-2'),/Savage Roar/);
      await liveOK(b,live,use);
      expect(live.current().snapshot.scores?.[2]?.cp).toBe(1);
      const shock=a.getByRole('dialog',{name:'Проверка Battle-shock',exact:true});
      const roll=shock.getByRole('button',{name:'Бросить 2D6',exact:true});
      await expect.poll(async()=>!!live.current().snapshot.battleShockResults?.length || await roll.isVisible()).toBe(true);
      if(!live.current().snapshot.battleShockResults?.length)await roll.click();
      await expect.poll(()=>live.current().snapshot.battleShockResults?.at(-1)?.rule).toBe(roar17);
      exact=live.current().snapshot.battleShockResults!.at(-1)!.passed===pass;
      if(!exact)return;
      for(const p of [a,b]){
        const result=p.getByRole('dialog',{name:'Результат Battle-shock',exact:true});
        if(await result.isVisible())await result.getByRole('button',{name:'Продолжить',exact:true}).click();
      }
      await liveBlocked(b,live,use,/Savage Roar/);
      await confirmAuditShotD(b);
      await finishAllocationsU(a,b,live);
      const pools=live.current().snapshot.lastShot!.dicePools!;
      const protectedPool=pools.find(p=>p.target===monster17.name)!;
      const usual=pools.find(p=>p.target===prey.name)!;
      expect([protectedPool.hit.threshold,protectedPool.wound.threshold]).toEqual([4,pass?4:5]);
      expect([usual.hit.threshold,usual.wound.threshold]).toEqual([3,4]);
    });
    if(exact)return;
  }
  throw new Error('Штатные кубики не дали ожидаемую ветку Battle-shock');
});

test('ФРАКЦИЯ-17 Enraged Reserves · после всех пулов отвечает именно присоединённый носитель',async({browser,baseURL})=>{
  test.skip(process.env.QA_DICE_MODE!=='crusher-two','Отдельный тестовый сервер: граничный бросок 2');
  const guard=profile('Tyrant Guard',['TYRANIDS','INFANTRY'],{wounds:35,weapons:[{...blade,ap:-5,strength:12}]});
  const leader={...profile('Hive Tyrant',['TYRANIDS','MONSTER','CHARACTER'],{wounds:1,
    rules:['Leader'],footprint:{shape:'round',diameter:60},weapons:[{...blade,ap:-5,strength:12}]}),
    attachedTo:0,enhancements:['Enraged Reserves']};
  const blade1={...blade,hit:2,attacks:1,strength:12,ap:-6,damage:1,keywords:['Precision']};
  const enemy=profile('Ближний противник',['INFANTRY'],{wounds:15,weapons:[blade1,{...blade1,name:'Второй клинок',keywords:['Extra Attacks']}]});
  const s=withCrusher(seed([guard,leader],[enemy],[20,20,22],{phase:4,active:2,firstPlayer:2,
    fightMovement:{...fightSteps,phase:'1:2:4'},scores:{1:cp(0),2:cp(0)}}));
  s.models![0].position!.y=20.4;
  const [body,hero,rival]=s.models!;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(b,live,{type:'proposeShot',mode:'melee',attacker:rival.id,target:body.id,weapon:0,precisionTarget:hero.id,
      additionalWeapons:[{attacker:rival.id,target:body.id,weapon:1}]});
    await confirmAuditShotD(a);
    await finishAllocationsU(a,b,live);
    const read=()=>live.current().snapshot;
    expect(read().models!.find(m=>m.id===hero.id)?.wounds).toBe(0);
    expect(read().models!.find(m=>m.id===body.id)?.wounds).toBe(body.wounds-1);
    expect(read().fightOnDeathRules?.[hero.id]).toBe('Enraged Reserves');
    expect(read().lastShot?.dicePools).toHaveLength(2);
    await clearAttackResults(a,b);
    const answer={type:'proposeShot',mode:'melee',attacker:body.id,target:rival.id,weapon:0};
    if(process.env.QA_EXPECT_FAC17_BUG==='1'){await liveOK(a,live,answer);return;}
    await liveBlocked(a,live,answer,/ответной атаки.*Enraged Reserves/);
    await liveOK(a,live,{...answer,attacker:hero.id});
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live,2);
    expect(read().fightOnDeath).toBeUndefined();
    expect(read().models!.find(m=>m.id===rival.id)?.wounds).toBeLessThan(rival.wounds);
    expect(read().fighting?.used).not.toContain('1-0');
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+hero.id+'"]')).toHaveCount(0);
      await expect(p.locator('[data-board-model="'+body.id+'"]')).toBeVisible();
    }
  });
});

for(const [mode,buy] of [['Advance',true],['Advance',false],['Fall Back',true],['Fall Back',false]] as const)
test('ФРАКЦИЯ-17 · СТРАТ-08 Untrammelled Ferocity · '+mode+' · покупка '+buy,async({browser,baseURL})=>{
  const advance=mode==='Advance', id='1-0-0-0';
  const s=seed([beast15],[foe],[21,advance?45:18.4],{...crusher15,phase:1,round:2,layout:wall17(5)});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveOK(a,live,advance?{type:'rollAdvance',id}:{type:'declareFallBack',id,mode:'ordered'});
    if(advance){
      expect(now().pendingAdvanceRoll?.id).toBe(id);
      const offer=a.getByRole('dialog',{name:'Стратагема перед броском Advance',exact:true});
      if(buy)await offer.getByRole('button',{name:/Untrammelled Ferocity.*1 CP/}).click();
      else await offer.getByRole('button',{name:'Пропустить',exact:true}).click();
      await expect.poll(()=>now().pendingAdvanceRoll).toBeUndefined();
      expect(now().advances?.['1-0']?.roll).toBeGreaterThanOrEqual(1);
    }else{
      expect(now().fallBacks?.['1-0']?.moved).toBe(false);
      const offer=a.getByRole('dialog',{name:'Untrammelled Ferocity',exact:true});
      if(buy)await offer.getByRole('button',{name:/Untrammelled Ferocity · MOBILE · 1 CP/}).click();
      else await offer.getByRole('button',{name:'Пропустить',exact:true}).click();
      await expect.poll(()=>now().fallBackStratagemStart).toBeUndefined();
    }
    expect(now().scores?.[1]?.cp).toBe(buy?1:2);
    const move=advance?commandMove17(25):{type:'finishFallBack',unit:'1-0',moves:[{id,position:{x:25,y:19}}]};
    if(buy){
      await liveOK(a,live,move);
      expect(now().models![0].position?.x).toBe(25);
      await expect(b.locator('[data-board-model="'+id+'"]')).toBeVisible();
      expect(!!now().models![0].battleShocked).toBe(false);
    }else{
      await liveBlocked(a,live,move,/препятств|террейн|маршрут/i);
      expect(now().models![0].position?.x).toBe(21);
    }
    expect(now().diceStats?.[1]?.d6?.count??0).toBe(advance?1:0);
  });
});

for(const buy of [false,true])test('ФРАКЦИЯ-17 · СТРАТ-08 Swarm-guided Salvoes · отдельное укрытие '+buy,async({browser,baseURL})=>{
  const ordinary=profile('Обычная пехота в Light',['INFANTRY'],{wounds:150});
  const s=withCrusher(seed([monster17],[ordinary],[8,24],{phase:2,round:2,scores:{1:cp(1),2:cp(0)},
    layout:{...plain,terrainAreas:[rect(22.4,15,7,11)],terrain:[lightFeature]}}));
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(buy)await liveOK(a,live,card17(salvo17,'1-0'));
    await liveOK(a,live,auditShotW(0));
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0].hit.threshold).toBe(buy?4:5);
  });
});

const ramp18='Rampaging Monstrosities';
const rampRule18='rampagingMonstrosities';
for(const mode of ['выбор куба','отказ от переброса','чужой ход','нет CP','другая фаза','другой детачмент','после выбора'] as const)
test('ФРАКЦИЯ-18 · СТРАТ-09 Rampaging Monstrosities · '+mode,async({browser,baseURL})=>{
  const sword={...blade,attacks:24,hit:4};
  const attacker=profile('Norn Emissary',['TYRANIDS','MONSTER'],{weapons:[sword],rules:['Fights First'],wounds:45});
  const infantry=profile('Tyranids Infantry',['TYRANIDS','INFANTRY'],{weapons:[sword],wounds:45});
  const prey=profile('Цель Rampaging',['INFANTRY'],{weapons:[blade],wounds:150});
  const active=mode==='чужой ход'?2:1;
  const phase=mode==='другая фаза'?2:4;
  const s=withCrusher(seed([attacker,infantry],[prey],[20,30,21.5],{active,phase,
    fightMovement:{...fightSteps,phase:'1:'+active+':4'},scores:{1:cp(mode==='нет CP'?0:2),2:cp(0)}}));
  if(mode==='другой детачмент')s.rosterDetachments![1]=['Invasion Fleet'];
  if(mode==='после выбора')s.fightActivation={phase:'1:1:4',unit:'1-0'};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const use=card17(ramp18,'1-0');
    const shot={...auditShotW(0),mode:'melee'};
    const token=a.locator('[data-board-model="1-0-0-0"]');
    await token.click();
    const button=a.getByRole('button',{name:/^Rampaging Monstrosities · /});
    if(process.env.QA_FAC18_BASELINE==='1'){
      await expect(button).toHaveCount(0);
      const before=live.current().version;
      expect((await gameCommand(a,live.current().code,use)).type).toBe('error');
      expect(live.current().version).toBe(before);
      expect(now().scores?.[1]?.cp).toBe(2);
      return;
    }
    if(['нет CP','другая фаза','другой детачмент','после выбора'].includes(mode)){
      await expect(button).toHaveCount(0);
      await liveBlocked(a,live,use,/Rampaging Monstrosities/);return;
    }
    await liveBlocked(a,live,card17(ramp18,'1-1'),/Rampaging Monstrosities/);
    await liveBlocked(b,live,use,/Rampaging Monstrosities/);
    await button.click();
    const buy=a.getByRole('dialog',{name:ramp18}).getByRole('button',{name:/Norn Emissary.*1 CP/});
    if(await buy.isVisible())await buy.click();
    await expect.poll(()=>now().scores?.[1]?.cp).toBe(1);
    await liveBlocked(a,live,use,/Rampaging Monstrosities/);
    await liveBlocked(a,live,{...shot,detachmentStratagem:rampRule18},/Стратагема детачмента/);
    await liveOK(a,live,shot);
    await confirmAuditShotD(b);
    await expect.poll(()=>now().attackRollWindow?.rule).toBe(ramp18);
    const w=now().attackRollWindow!;
    expect(w.stage).toBe('hit');
    const chosen=w.rerollDice!.find(d=>!d.failed)!.index;
    const missed=w.rerollDice!.find(d=>d.failed)!.index;
    await liveBlocked(b,live,{type:'resolveAttackRoll',choice:{rerollIndices:[chosen]}},/переброс|игрок|своего броска/i);
    await liveBlocked(a,live,{type:'resolveAttackRoll',choice:{rerollIndices:[chosen,chosen]}},/куб|переброс/i);
    const prompt=a.getByRole('dialog',{name:ramp18});
    if(mode==='отказ от переброса') await prompt.getByRole('button',{name:'Оставить кубы',exact:true}).click();
    else{
      for(const box of await prompt.getByRole('checkbox').all())await box.uncheck();
      await prompt.locator('input[name=hit][value="'+chosen+'"]').check();
      await prompt.getByRole('button',{name:'Подтвердить выбор',exact:true}).click();
    }
    await expect.poll(()=>!!now().lastShot || now().attackRollWindow?.rule!==ramp18).toBe(true);
    await finishAllocationsU(a,b,live);
    const pool=now().lastShot!.dicePools![0];
    expect(pool.hitRerolls?.map(r=>[r.index,r.source])??[]).toEqual(mode==='отказ от переброса'?[]:[[chosen,ramp18]]);
    expect(pool.hit.successes?.[missed]).toBe(false);
    expect(now().scores?.[1]?.cp).toBe(1);
  });
});

for(const use of [true,false])test('ФРАКЦИЯ-18 · СТРАТ-09 Swarm-guided Salvoes · Heavy остаётся '+use,async({browser,baseURL})=>{
  const weapon={...auditCarbine,hit:4,attacks:24,strength:5,keywords:['Heavy']};
  const monster=profile('Монстр Heavy',['TYRANIDS','MONSTER'],{weapons:[weapon]});
  const target=profile('Цель Stealth',['INFANTRY','STEALTH'],{wounds:100});
  const s=withCrusher(seed([monster],[target],[14,24],{phase:2,scores:{1:cp(1),2:cp(0)}}));
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(use) await liveOK(a,live,card17(salvo17,'1-0'));
    await liveOK(a,live,auditShotW(0));
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.hit.threshold).toBe(use?3:4);
    expect(pool.hit.successes).toEqual(pool.hit.rolls.map(d=>d>=(use?3:4)));
  });
});

for(const mode of ['гарантированный урон обеим сторонам','монстр с FLY','без CP'] as const)
test('ФРАКЦИЯ-18 · СТРАТ-09 Corrosive Viscera · '+mode,async({browser,baseURL})=>{
  const attacking=profile('Стрелок около монстра',['INFANTRY'],{wounds:20,weapons:[{...light19,attacks:16}]});
  const victim=profile('Монстр Deadly Demise',['TYRANIDS','MONSTER',...(mode==='монстр с FLY'?['FLY']:[])],
    {rules:['Deadly Demise 2'],wounds:1});
  const ally=profile('Свой в пределах',['TYRANIDS','INFANTRY'],{wounds:20});
  const far=profile('Свой вне предела',['TYRANIDS','INFANTRY'],{wounds:20});
  const s=withCrusher(seed([attacking],[victim,ally,far],[21.6,25,25,32.05],{phase:2,scores:{1:cp(0),2:cp(mode==='без CP'?0:1)}}),2);
  s.models![2].position!.y=26; // 6 inches base to base; the other ally is 6.05 inches away.
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const snap=()=>live.current().snapshot;
    const use={type:'resolveDeadlyDemise',id:'2-0-0-0',corrosiveViscera:true};
    await liveBlocked(b,live,use,/Deadly Demise|Corrosive Viscera/);
    await liveOK(a,live,auditShotW(0));
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    expect(snap().models![1].wounds).toBe(0);
    const prev=snap().scores?.[2]?.cp;
    await liveBlocked(a,live,use,/Deadly Demise|Corrosive Viscera/);
    if(mode!=='гарантированный урон обеим сторонам'){
      await liveBlocked(b,live,use,/Deadly Demise|Corrosive Viscera/);
      expect(snap().scores?.[2]?.cp).toBe(prev);
      return;
    }
    const window=snap().diceStats?.[2]?.d6?.count??0;
    await liveOK(b,live,use);
    expect(snap().scores?.[2]?.cp).toBe(0);
    expect(snap().diceStats?.[2]?.d6?.count??0).toBe(window);
    expect(live.current().events.at(-1)?.label).toMatch(/автоматически · Corrosive Viscera/);
    expect(snap().models!.map(m=>m.wounds)).toEqual([18,0,18,20]);
    await liveBlocked(b,live,use,/Deadly Demise|Corrosive Viscera/);
  });
});

for(const enhanced of [true,false])test('ФРАКЦИЯ-19 Ominous Presence · реальный контроль и потеря раны '+enhanced,async({browser,baseURL})=>{
  const norn=profile('Hive Tyrant',['TYRANIDS','MONSTER','CHARACTER'],{wounds:8,toughness:4,oc:3,save:6});
  if(enhanced)norn.enhancements=['Ominous Presence'];
  const gun={...shooter,hit:null,strength:20,attacks:4,ap:-6,keywords:['Torrent','Anti-Monster 2+']};
  const opponent=profile('Стрелок OC 7',['INFANTRY'],{oc:7,weapons:[gun]});
  const s=withCrusher(seed([norn],[opponent],[20,24],{phase:2,active:2,firstPlayer:2,
    layout:{...plain,objectives:[{name:'Релейная цель',marker:{x:22,y:19}}]},scores:{1:cp(0),2:cp(0)}}));
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const hud=(page:Page)=>page.getByRole('img',{name:/Релейная цель/}).locator('[data-control]');
    expect(objectiveControlForState(live.current().snapshot)[0].oc[1]).toBe(enhanced?8:5);
    for(const p of [a,b])await expect(hud(p)).toHaveAttribute('data-control',enhanced?'1':'2');
    await liveOK(b,live,auditShotW(0,'1-0-0-0','2-0-0-0'));
    await confirmAuditShotD(a);
    await finishAllocationsU(a,b,live);
    const result=live.current().snapshot.lastShot!;
    expect(result.dicePools![0].wound.rolls).toHaveLength(4);
    expect(live.current().snapshot.models![0].wounds).toBeLessThan(8);
    expect(live.current().snapshot.models![0].wounds).toBeGreaterThanOrEqual(4);
    expect(objectiveControlForState(live.current().snapshot)[0].oc[1]).toBe(enhanced?6:3);
    for(const p of [a,b])await expect(hud(p)).toHaveAttribute('data-control','2');
    await clearAttackResults(a,b);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.objectiveState?.[0].controller).toBe(2);
  });
});

for(const [tag,melee,want] of [
  ['VEHICLE',true,3],['MONSTER',true,3],['INFANTRY',true,4],['VEHICLE',false,4],
] as const)test('ФРАКЦИЯ-19 Monstrous Nemesis · '+tag+' · '+(melee?'Fight':'Shooting'),async({browser,baseURL})=>{
  const carnifex=profile('Hive Tyrant',['TYRANIDS','MONSTER','CHARACTER'],{wounds:8,
    weapons:[{...(melee?blade:shooter),hit:4,strength:4,attacks:24}]});
  carnifex.enhancements=['Monstrous Nemesis'];
  const victim=profile('Цель '+tag,[tag],{wounds:100,toughness:4});
  const s=withCrusher(seed([carnifex],[victim],[20,melee?21.5:27],{phase:melee?4:2,
    ...(melee?{fightMovement:fightSteps}:{}),scores:{1:cp(0),2:cp(0)}}));
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),...(melee?{mode:'melee'}:{})});
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.wound.threshold).toBe(want);
    expect(pool.wound.successes).toEqual(pool.wound.rolls.map(d=>d>=want));
    for(const p of [a,b])await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
  });
});

for(const mode of ['свой Command','чужой Command','свой Movement','чужой детачмент'] as const)
test('ФРАКЦИЯ-19 Protean Purpose · '+mode,async({browser,baseURL})=>{
  const norn=(name:string)=>profile(name,['TYRANIDS','MONSTER'],{wounds:16,oc:5,rules:['Singular Purpose']});
  const s=seed([norn('Norn Emissary'),norn('Norn Assimilator')],[foe],[20,22.5,24.5],{
    active:mode==='чужой Command'?2:1,round:2,phase:mode==='свой Movement'?1:0,
    rosterDetachments:{1:[mode==='чужой детачмент'?'Crusher Stampede':'Talons of the Norn Queen']},
    singularPurpose:{'1-0-0-0':{objective:0},'1-1-0-0':{objective:0}},
    layout:{...plain,objectives:[{name:'Исходная цель',marker:{x:21,y:19}}]},
    scores:{1:cp(0),2:cp(0)},
  });
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const choice={type:'selectSingularPurpose',id:'1-0-0-0',purpose:{target:'2-0'}};
    const panel=a.getByRole('region',{name:'Singular Purpose'});
    if(mode!=='свой Command'){
      await expect(panel).toHaveCount(0);
      await liveBlocked(a,live,choice,/Singular Purpose/);
      return;
    }
    expect(objectiveControlForState(live.current().snapshot)[0].oc[1]).toBe(30);
    const select=panel.locator('label').filter({hasText:'Protean Purpose · Norn Emissary'}).locator('select');
    await liveBlocked(b,live,choice,/Singular Purpose/);
    await liveBlocked(a,live,{...choice,purpose:{target:'1-1'}},/вражеский/);
    expect(live.current().snapshot.proteanPurposeUses??[]).toEqual([]);
    await select.selectOption('enemy:2-0');
    await expect.poll(()=>live.current().snapshot.singularPurpose?.['1-0-0-0']).toEqual({target:'2-0'});
    expect(live.current().snapshot.proteanPurposeUses).toEqual(['1-0-0-0']);
    expect(objectiveControlForState(live.current().snapshot)[0].oc[1]).toBe(20);
    expect(live.current().snapshot.singularPurpose?.['1-1-0-0']).toEqual({objective:0});
    await expect(select).toHaveCount(0);
    await liveBlocked(a,live,{...choice,purpose:{objective:0}},/Singular Purpose/);
    await liveOK(a,live,{...choice,id:'1-1-0-0'});
    expect(live.current().snapshot.proteanPurposeUses).toEqual(['1-0-0-0','1-1-0-0']);
    expect(objectiveControlForState(live.current().snapshot)[0].oc[1]).toBe(10);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
  });
});

for(const [tag,melee,crit] of [['CHARACTER',false,2],['INFANTRY',false,6],['CHARACTER',true,6]] as const)
test('ФРАКЦИЯ-19 Destabilising Predation · '+tag+' · '+(melee?'Fight':'Shooting'),async({browser,baseURL})=>{
  const weapon={...(melee?blade:shooter),strength:4,attacks:24,keywords:[]};
  const norn=profile('Norn Emissary',['TYRANIDS','MONSTER','CHARACTER'],{wounds:16,weapons:[weapon]});
  norn.enhancements=['Destabilising Predation (Upgrade)'];
  const victim=profile('Цель '+tag,[tag],{wounds:100,toughness:4});
  const s=seed([norn],[victim],[20,melee?21.5:27],{phase:melee?4:2,
    ...(melee?{fightMovement:fightSteps}:{}),rosterDetachments:{1:['Talons of the Norn Queen']},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),...(melee?{mode:'melee'}:{})});
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.wound.threshold).toBe(4);
    expect(pool.wound.critical).toBe(crit);
    expect(pool.wound.successes).toEqual(pool.wound.rolls.map(d=>d>=Math.min(4,crit)));
  });
});

for(const upgrade of [true,false])test('ФРАКЦИЯ-19 Synaptoprescience · спасбросок от AP -5 · '+upgrade,async({browser,baseURL})=>{
  const norn=profile('Norn Assimilator',['TYRANIDS','MONSTER','CHARACTER'],{wounds:16,save:2,toughness:11});
  if(upgrade)norn.enhancements=['Synaptoprescience (Upgrade)'];
  const opponent=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,hit:null,strength:30,attacks:8,ap:-5,keywords:['Torrent']}]});
  const s=seed([norn],[opponent],[20,28],{active:2,firstPlayer:2,phase:2,
    rosterDetachments:{1:['Talons of the Norn Queen']},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(b,live,auditShotW(0,'1-0-0-0','2-0-0-0'));
    await confirmAuditShotD(a);
    await finishAllocationsU(a,b,live);
    const saves=live.current().snapshot.lastShot!.dicePools![0].saves;
    expect(saves.length).toBeGreaterThan(0);
    for(const save of saves){
      expect(save.threshold).toBe(upgrade?4:7);
      expect(save.saved).toBe(save.final>=(upgrade?4:7));
    }
  });
});

const ravenerChainPose=(x:number,y:number)=>[
  {x,y},{x:x+2,y},{x:x+4,y},{x:x+1,y:y+2},{x:x+3,y:y+2},
];

test('РАВЕНЕРЫ-C: пять обычных Raveners открывают туннель для Psychophage',async({browser,baseURL})=>{
  const [rav]=await enrichGdcRoster([profile('Raveners',['TYRANIDS','INFANTRY','BURROWERS'],{
    count:5,wounds:3,footprint:{shape:'round',diameter:40},rules:['Deep Strike','Death From Below'],
  })],true);
  const psych=profile('Psychophage',['TYRANIDS','MONSTER','HARVESTER'],{wounds:12,footprint:{shape:'oval',width:120,length:92}});
  const s=seed([rav,psych],[foe],[0,0,0,0,0,0,40],{
    firstPlayer:1,active:2,round:1,phase:4,
    rosterDetachments:subFaction2,armyFactions:{1:'Tyranids'},layout:reserveBoard,setup:reserveForms([1]),
    fightMovement:{...fightSteps,phase:'1:2:4',consolidate:{passes:[1,2],moved:[]}},
    scores:{1:cp(0),2:cp(0)},
  });
  const r=s.models!.slice(0,5);
  expect(r).toHaveLength(5);
  for(const [i,model] of r.entries()){
    expect(model.keywords?.map(k=>k.toUpperCase())).toContain('BURROWERS');
    model.position=ravenerChainPose(15,19)[i];
  }
  s.models![5].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const lift={type:'returnToReserves',id:r[0].id,mode:'reserve',source:{kind:'datasheet',rule:'Death From Below'}};
    await liveBlocked(a,live,lift,/Death From Below/);
    for(let i=0;i<2&&!isEndTurn(live.current().snapshot.pending);i++)await advanceAuditPhase(a,b,live);
    expect(now().pending).toMatchObject({type:'transition',endTurn:true});
    await liveOK(a,live,lift);
    expect(now().scores?.[1]?.cp).toBe(0);
    expect(now().models!.slice(0,5).every(m=>m.position===null)).toBe(true);
    for(let i=0;i<5&&(now().active!==1||now().phase!==1||now().round!==2);i++)await advanceAuditPhase(a,b,live);
    expect(now()).toMatchObject({phase:1,round:2,active:1});
    const group=(x:number)=>({type:'arriveUnit',id:r[0].id,placements:r.map((m,i)=>({id:m.id,position:ravenerChainPose(x,19)[i]}))});
    await liveBlocked(a,live,group(23),/6″.*края/i);
    await liveBlocked(a,live,{...group(27),closeDeepStrike:'Standard Deep Strike'},/8″/i);
    await liveBlocked(a,live,{...reservesAct('1-1-0-0',30,25),closeDeepStrike:'Standard Deep Strike'},/подходящем Deep Strike/);
    await a.getByRole('group',{name:'Резервы',exact:true}).getByRole('button',{name:/1-0-0-0$/}).click();
    await expect(a.getByLabel('Режим Deep Strike').getByRole('option',{name:/свыше 8″/})).toHaveCount(1);
    await liveOK(a,live,{...group(23),closeDeepStrike:'Standard Deep Strike'});
    expect(now().arrivals?.['1-0']).toMatchObject({deepStrike:true});
    expect(now().pendingTunnelMarker).toMatchObject({owner:1,unit:'1-0'});
    await liveOK(a,live,{type:'placeTunnelMarker',position:{x:28.7,y:19}});
    const [id]=Object.keys(now().tunnelMarkers??{});
    expect(now().tunnelMarkers?.[id]).toMatchObject({owner:1,position:{x:28.7,y:19}});
    const placement=reservesAct('1-1-0-0',30,25);
    const before=now().scores?.[1]?.cp;
    await liveBlocked(a,live,placement,/6″.*края/i);
    await liveBlocked(a,live,{...reservesAct('1-1-0-0',29,31),tunnelMarker:id},/целиком.*9″/);
    await liveOK(a,live,{...placement,tunnelMarker:id});
    expect(now().scores?.[1]?.cp).toBe(before);
    expect(now().pendingTunnelMarker).toBeFalsy();
    expect(Object.keys(now().tunnelMarkers??{})).toEqual([id]);
    expect(now().models![5].position).toMatchObject({x:30,y:25});
    await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
    const replay=await b.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(replay.ok()).toBe(true);
    expect((await replay.json()).events.at(-1).after.arrivals['1-1']).toEqual(now().arrivals?.['1-1']);
  });
});

test('РАВЕНЕРЫ-C: Retreat Below выбирает два настоящих отряда BURROWERS',async({browser,baseURL})=>{
  const [rav]=await enrichGdcRoster([profile('Raveners',['TYRANIDS','INFANTRY','BURROWERS'],{
    count:5,wounds:3,footprint:{shape:'round',diameter:40},rules:['Deep Strike','Death From Below'],
  })],true);
  const psych=profile('Psychophage',['TYRANIDS','MONSTER'],{wounds:12,footprint:{shape:'oval',width:120,length:92}});
  const s=seed([rav,rav,psych],[foe],[...Array(10).fill(0),28,40],{
    firstPlayer:1,active:2,round:2,phase:4,
    rosterDetachments:subFaction2,armyFactions:{1:'Tyranids'},layout:reserveBoard,setup:reserveForms([]),
    fightMovement:{...fightSteps,phase:'2:2:4',consolidate:{passes:[1,2],moved:[]}},
    scores:{1:cp(1),2:cp(0)},
  });
  [...ravenerChainPose(12,17),...ravenerChainPose(18,23)].forEach((position,i)=>s.models![i].position=position);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=(units:string[])=>({type:'useRetreatBelow',units});
    await liveBlocked(a,live,use(['1-0','1-1']),/Retreat Below/);
    for(let i=0;i<2&&!isEndTurn(live.current().snapshot.pending);i++)await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.pending).toMatchObject({endTurn:true});
    await liveBlocked(a,live,use(['1-0','1-2']),/Retreat Below/);
    await liveOK(a,live,use(['1-0','1-1']));
    const now=live.current().snapshot;
    expect(now.setup?.formations?.[1]?.reserves).toEqual([0,1]);
    expect(now.models!.slice(0,10).every(m=>m.position===null)).toBe(true);
    expect(now.models![10].position).not.toBeNull();
    expect(now.scores?.[1]?.cp).toBe(0);
    await liveBlocked(a,live,use(['1-2']),/Retreat Below/);
  });
});

const talons20={1:['Talons of the Norn Queen']};
for(const mode of ['попадание','промах','не Assimilator','чужой детачмент'] as const)
test('ФРАКЦИЯ-20 Tanglestrike Rounds · '+mode,async({browser,baseURL})=>{
  const hit=mode!=='промах', legal=mode==='попадание';
  const weapon={...shooter,range:24,attacks:hit?12:3,hit:hit?2:6,strength:1,keywords:[]};
  const norn=profile(mode==='не Assimilator'?'Norn Emissary':'Norn Assimilator',['TYRANIDS','MONSTER'],{weapons:[weapon]});
  const target=profile('Цель M8',['VEHICLE'],{wounds:80,movement:8});
  const original=seed([norn],[target,target],[15,26,43],{phase:2,round:2,scores:{1:cp(2),2:cp(0)},
    rosterDetachments:mode==='чужой детачмент'?{1:['Invasion Fleet']}:talons20});
  for(let attempt=0;attempt<(hit?1:10);attempt++){
    let replay=false;
    await room(browser,baseURL!,structuredClone(original),async(a,b,live)=>{
      const use={type:'useTanglestrikeRounds',target:'2-0'};
      const now=()=>live.current().snapshot;
      await liveBlocked(a,live,use,/попал|Tanglestrike/i);
      await liveOK(a,live,auditShotW(0));
      await confirmAuditShotD(b);
      await finishAllocationsU(a,b,live);
      const successes=now().lastShot?.dicePools?.[0].hit.successes;
      if(!hit && successes?.some(Boolean)){replay=true;return;}
      const panel=a.getByRole('dialog',{name:'Tanglestrike Rounds',exact:true});
      if(!legal){
        await expect(panel).toHaveCount(0);
        await liveBlocked(a,live,use,/попал|Tanglestrike/i);
        expect(now().scores?.[1]?.cp).toBe(2);return;
      }
      expect(successes?.some(Boolean)).toBe(true);
      await clearAttackResults(a,b);
      await liveBlocked(a,live,{...use,target:'2-1'},/попал|Tanglestrike/i);
      await liveBlocked(b,live,use,/попал|Tanglestrike/i);
      await panel.getByRole('button',{name:'Цель M8 · 1 CP',exact:true}).click();
      await expect.poll(()=>now().scores?.[1]?.cp).toBe(1);
      await liveBlocked(a,live,use,/попал|Tanglestrike/i);
      for(let i=0;i<12 && !(now().active===2&&now().phase===1);i++)await advanceAuditPhase(a,b,live);
      expect([now().active,now().phase]).toEqual([2,1]);
      const move=(x:number)=>({type:'moveUnit',id:'2-0-0-0',position:{x,y:19}});
      await liveBlocked(b,live,move(32.05),/лимит|дистанц|движен/i);
      await liveOK(b,live,move(32));
      await expect(a.locator('[data-board-model="2-0-0-0"]')).toBeVisible();
      for(let i=0;i<12 && !(now().active===1&&now().phase===0);i++)await advanceAuditPhase(a,b,live);
      expect([now().active,now().phase,now().round]).toEqual([1,0,3]);
      expect(movementCharacteristic(now(),now().models!.find(m=>m.id==='2-0-0-0')!)).toBe(8);
    });
    if(!replay)return;
  }
  throw new Error('Не получен полный промах штатными кубиками');
});

for(const [name,mode] of [['Norn Emissary','бой'],['Norn Assimilator','бой'],['Norn Emissary','нет CP'],['Norn Emissary','другой детачмент'],['Norn Emissary','стрельба'],['Hive Tyrant','не Norn']] as const)
test('ФРАКЦИЯ-20 Lesser Prey · '+name+' · '+mode,async({browser,baseURL})=>{
  const melee=mode!=='стрельба', legal=mode==='бой';
  const norn=profile(name,['TYRANIDS','MONSTER'],{rules:['Fights First'],wounds:45,
    weapons:[{...(melee?blade:shooter),hit:2,strength:4,attacks:16}]});
  const target=profile('Цель T5',['INFANTRY'],{weapons:[blade],toughness:5,wounds:85});
  const s=seed([norn],[target],[20,melee?21.5:27],{phase:melee?4:2,
    ...(melee?{fightMovement:fightSteps}:{}),scores:{1:cp(mode==='нет CP'?0:2),2:cp(0)},
    rosterDetachments:mode==='другой детачмент'?{1:['Invasion Fleet']}:talons20});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=card17('Lesser Prey','1-0');
    const now=()=>live.current().snapshot;
    const shot={...auditShotW(0),...(melee?{mode:'melee'}:{})};
    await a.locator('[data-board-model="1-0-0-0"]').click();
    const button=a.getByRole('button',{name:/^Lesser Prey · /});
    if(process.env.QA_OLD_LESSER==='1'){
      await expect(button).toHaveCount(0);
      expect(now().scores?.[1]?.cp).toBe(2);
      return;
    }
    if(legal){
      await liveBlocked(b,live,use,/Lesser Prey/);
      await button.click();
      const buy=a.getByRole('dialog',{name:'Lesser Prey'}).getByRole('button',{name:/Norn.*1 CP/});
      if(await buy.isVisible())await buy.click();
      await expect.poll(()=>now().scores?.[1]?.cp).toBe(1);
      await liveBlocked(a,live,use,/Lesser Prey/);
      await liveBlocked(a,live,{...shot,detachmentStratagem:'lesserPrey'},/Стратагема детачмента/);
    }else{
      await expect(button).toHaveCount(0);
      await liveBlocked(a,live,use,/Lesser Prey/);
    }
    await liveOK(a,live,shot);
    if(!legal)await liveBlocked(a,live,use,/Lesser Prey|Подтвердите|действие/i);
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    expect(now().lastShot!.dicePools![0].wound.threshold).toBe(legal?3:5);
  });
});

for(const mode of ['Assimilator: mortal','Emissary: mortal','Assimilator: обычный урон'] as const)
test('ФРАКЦИЯ-20 Catalytic Biofortification · '+mode,async({browser,baseURL})=>{
  const mortal=mode.endsWith(': mortal'), legal=mode==='Assimilator: mortal';
  const defender=profile(mortal&&!legal?'Norn Emissary':'Norn Assimilator',['TYRANIDS','MONSTER'],{wounds:26,toughness:3,save:6});
  const attacker=profile('Intercessor Squad',['ADEPTUS ASTARTES','INFANTRY','GRENADES','EXPLOSIVES'],{
    weapons:[{...shooter,hit:2,strength:8,attacks:12,damage:1,ap:-6}]
  });
  await room(browser,baseURL!,seed([defender],[attacker],[20,24],{phase:2,active:2,firstPlayer:2,round:2,
    scores:{1:cp(2),2:cp(2)},rosterDetachments:talons20}),async(a,b,live)=>{
    const use=card17('Catalytic Biofortification','1-0');
    const now=()=>live.current().snapshot;
    await liveBlocked(a,live,use,/Catalytic Biofortification/);
    if(!mortal){
      await liveOK(b,live,auditShotW(0,'1-0-0-0','2-0-0-0'));
      await liveBlocked(a,live,use,/Catalytic Biofortification/);
      await confirmAuditShotD(a); await finishAllocationsU(b,a,live);
      expect(now().models![0].wounds).toBeLessThan(26);
      expect(now().scores?.[1]?.cp).toBe(2);
      return;
    }
    await liveOK(b,live,{type:'useExplosives',id:'2-0-0-0',target:'1-0',visible:true});
    const label=live.current().events.at(-1)!.label;
    const rolled=label.match(/D6: ((?:[1-6], ){5}[1-6])/);
    expect(rolled).toBeTruthy();
    const inflicted=rolled![1].split(', ').filter(x=>Number(x)>=4).length;
    if(inflicted===0)test.skip(true,'Штатный бросок Explosives не нанёс mortal wound, повторите прогон');
    if(!legal){
      await liveBlocked(a,live,use,/Catalytic Biofortification/);
      expect(now().models![0].wounds).toBe(26-inflicted);
      return;
    }
    expect(now().floatingDeathDamage?.wounds).toBe(inflicted);
    expect(now().models![0].wounds).toBe(26);
    await liveBlocked(b,live,use,/Catalytic Biofortification/);
    const opt=a.getByRole('button',{name:/Catalytic Biofortification/}).first();
    await opt.click();
    await expect.poll(()=>now().scores?.[1]?.cp).toBe(1);
    await liveBlocked(a,live,use,/Catalytic Biofortification/);
    for(let i=0;i<inflicted&&now().floatingDeathDamage;i++)
      await liveOK(a,live,{type:'allocateFloatingDeath',id:'1-0-0-0'});
    expect(now().floatingDeathDamage).toBeUndefined();
    expect(now().models![0].wounds).toBeGreaterThanOrEqual(26-inflicted);
    expect(now().diceStats?.[1]?.d6?.count).toBe(inflicted);
  });
});

for(const mode of ['Corrosive Viscera','обычный D6'] as const)
test('ФРАКЦИЯ-21 · СТРАТ-12 Maleceptor в Fight · '+mode,async({browser,baseURL})=>{
  test.skip(!/^viscera-(fail|trigger)$/.test(process.env.QA_DICE_MODE ?? ''),'Изолированный управляемый бросок');
  const use=mode==='Corrosive Viscera';
  const triggered=use||process.env.QA_DICE_MODE==='viscera-trigger';
  const striker=profile('Боец — контрольный профиль',['INFANTRY'],{wounds:20,rules:['Fights First'],
    weapons:[{...blade,hit:2,attacks:1,strength:24,damage:3,ap:-6}]});
  const dead=profile('Maleceptor',['TYRANIDS','MONSTER','PSYKER','SYNAPSE'],{rules:['Deadly Demise D3','Encephalic Diffusion'],
    weapons:[blade],wounds:14,toughness:11,save:3,invulnerable:4,oc:4,footprint:{shape:'oval',width:120,length:92}});
  const near=profile('Два союзных бойца — контроль',['TYRANIDS','INFANTRY'],{count:2,wounds:20});
  const far=profile('Вне радиуса',['TYRANIDS','INFANTRY'],{wounds:20});
  const halfWidth=60/25.4, halfLength=46/25.4;
  const s=withCrusher(seed([striker],[dead,near,far],[25-halfWidth-1,25,25,26.02,25+halfWidth+0.5+6.05],{phase:4,
    fightMovement:fightSteps,scores:{1:cp(0),2:cp(1)}}),2);
  s.models![1].wounds=1; // Initial scenario: printed monster arrived wounded, not yet destroyed.
  s.models![2].position!.y=s.models![3].position!.y=19+halfLength+0.5+6;
  s.models![2].wounds=19; // One wounded model receives all three wounds; one roll per unit.
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const state=()=>live.current().snapshot;
    const pay={type:'resolveDeadlyDemise',id:'2-0-0-0',corrosiveViscera:true};
    const paidButton=(p:Page)=>p.getByRole('button',{name:'Corrosive Viscera · 1 CP',exact:true});
    await expect(paidButton(b)).toHaveCount(0);
    await liveOK(a,live,{...auditShotW(0),mode:'melee'});
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    expect(state().models![1].wounds).toBe(0);
    expect(state().deadlyDemise).toEqual(['2-0-0-0']);
    await expect(paidButton(a)).toHaveCount(0);
    await liveBlocked(a,live,pay,/Deadly Demise|Corrosive Viscera/);
    const d6=state().diceStats?.[2]?.d6?.count??0;
    const d3=state().diceStats?.[2]?.d3?.count??0;
    const sum=state().diceStats?.[2]?.d3?.sum??0;
    await clearAttackResults(a,b);
    await expect(paidButton(b)).toBeVisible();
    await (use?paidButton(b):b.getByRole('button',{name:'Бросить D6',exact:true})).click();
    await expect.poll(()=>state().deadlyDemise?.length??0).toBe(0);
    const label=live.current().events.at(-1)?.label;
    expect(label).toMatch(use?/автоматически · Corrosive Viscera/:process.env.QA_DICE_MODE==='viscera-trigger'?/D6: 6/:/D6: 1/);
    expect(state().scores?.[2]?.cp).toBe(use?0:1);
    expect((state().diceStats?.[2]?.d6?.count??0)-d6).toBe(use?0:1);
    expect((state().diceStats?.[2]?.d3?.count??0)-d3).toBe(triggered?2:0);
    expect((state().diceStats?.[2]?.d3?.sum??0)-sum).toBe(triggered?4:0);
    if(triggered) {
      expect(label).toContain('1-0: 1 (D3: 1)');
      expect(label).toContain('2-1: 3 (D3: 3)');
    }
    expect(state().models!.map(m=>m.wounds)).toEqual(triggered?[19,0,16,20,20]:[20,0,19,20,20]);
    for(const p of [a,b]){
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      expect((await replay.json()).events.at(-1).after.models.map((m:{wounds:number})=>m.wounds)).toEqual(state().models!.map(m=>m.wounds));
    }
    await liveBlocked(b,live,pay,/Deadly Demise|Corrosive Viscera/);
  });
});

test('ФРАКЦИЯ-21 Adaptive Biology · остаётся 4+ после Spirit Leech',async({browser,baseURL})=>{
  test.skip(!/^adaptive-(three|four)$/.test(process.env.QA_DICE_MODE ?? ''),'Изолированный управляемый бросок');
  test.setTimeout(105000);
  const rolled=process.env.QA_DICE_MODE==='adaptive-three'?3:4;
  const squad=profile('Zoanthropes',['TYRANIDS','INFANTRY','PSYKER','SYNAPSE']);
  squad.models=[
    profile('Neurothrope',['TYRANIDS','INFANTRY','PSYKER','SYNAPSE'],{wounds:3,invulnerable:4,rules:['Spirit Leech']}).models[0],
    profile('Zoanthrope',['TYRANIDS','INFANTRY','PSYKER','SYNAPSE'],{wounds:3,invulnerable:4,count:2}).models[0],
  ];
  const leader={...profile('Neurotyrant',['TYRANIDS','CHARACTER','MONSTER','PSYKER','SYNAPSE'],{
    footprint:{shape:'round' as const,diameter:50},wounds:9,toughness:8,save:4,invulnerable:4,
    rules:['Leader','Shadow in the Warp','Psychic Terror'],
  }),attachedTo:0,enhancements:['Adaptive Biology']};
  const sniper=profile('Стрелок Precision — контроль',['INFANTRY'],{leadership:7,wounds:10,
    weapons:[{...auditPrecisionGun,name:'Один выстрел Precision',attacks:1,hit:2,strength:20,damage:1,keywords:['Precision']}]});
  const s=seed([squad,leader],[sniper],[20,20,20,21.7,27],{...invasion06,phase:2,active:2,round:2,
    externalForcedMorale:{2:true},scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=17.99;
  s.models![2].position!.y=20.01;
  const hero=s.models!.find(m=>m.name==='Neurotyrant')!, foe=s.models!.find(m=>m.owner===2)!;
  const body=s.models!.find(m=>m.name==='Neurothrope')!;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const wounds=(id:string)=>now().models!.find(model=>model.id===id)!.wounds;
    const shoot=async(seq:number,threshold:number)=>{
      await liveOK(b,live,{...auditShotW(0,body.id,foe.id),precisionTarget:hero.id});
      await confirmAuditShotD(a);
      await finishAllocationsU(a,b,live,seq);
      const pool=now().lastShot!.dicePools![0];
      expect(pool.saves).toEqual(expect.arrayContaining([expect.objectContaining({id:hero.id,final:1,saved:false})]));
      expect(pool.feelNoPain).toEqual([{id:hero.id,threshold,rolled}]);
      await clearAttackResults(a,b);
    };
    expect(wounds(hero.id)).toBe(9);
    await shoot(1,5);
    expect(wounds(hero.id)).toBe(8);
    expect(wounds(body.id)).toBe(3);
    expect(now().adaptiveBiologyUpgrades).toBeUndefined();
    for(let i=0;i<12&&!(now().phase===0&&now().active===2&&now().round===3);i++)await advanceAuditPhase(a,b,live);
    expect([now().phase,now().active,now().round]).toEqual([0,2,3]);
    expect(now().adaptiveBiologyUpgrades).toEqual([hero.id]);
    expect(wounds(hero.id)).toBe(8);
    await liveOK(a,live,{type:'unleashShadowInTheWarp'});
    await liveOK(b,live,{type:'resolveForcedMorale',dice:[2,2]});
    expect(now().battleShockResults?.at(-1)).toMatchObject({unit:'2-0',passed:false});
    expect(wounds(foe.id)).toBe(9);
    expect(wounds(hero.id)).toBe(9);
    expect(wounds(body.id)).toBe(3);
    expect(live.current().events.at(-1)?.label).toMatch(/Spirit Leech.*восстановлено ран: 1/);
    expect(now().adaptiveBiologyUpgrades).toEqual([hero.id]);
    const dismissMorale=async()=>{
      for(const p of [a,b]){
        const dialog=p.getByRole('dialog',{name:'Результат Battle-shock',exact:true});
        await dialog.getByRole('button',{name:'Продолжить',exact:true}).click();
      }
    };
    await dismissMorale();
    await liveOK(b,live,{type:'request'});
    if(now().commandBattleShockStep){
      // Some windows auto-roll once their prior result is dismissed. Either the
      // browser or this seated command can win; the recorded new result is authoritative.
      if(!now().battleShockResults?.at(-1)?.passed) await gameCommand(b,live.current().code,{type:'rollBattleShock',id:foe.id});
      await expect.poll(()=>now().battleShockResults?.at(-1)?.passed).toBe(true);
      await dismissMorale();
    }
    for(let i=0;i<4&&now().phase!==2;i++)await advanceAuditPhase(a,b,live);
    expect([now().phase,now().active,now().round]).toEqual([2,2,3]);
    await shoot(2,4);
    expect(wounds(hero.id)).toBe(rolled===4?9:8);
    const replay=await a.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(replay.ok()).toBe(true);
    expect((await replay.json()).events.at(-1).after.adaptiveBiologyUpgrades).toEqual([hero.id]);
  });
});

for(const mode of ['оставить оба','без Stealth','без Enhanced Senses','без обоих','все модификаторы','авто','укрытие снято','укрытие без карты','без карты'] as const)
test('ФРАКЦИЯ-22 · СТРАТ-13 Swarm-guided Salvoes · '+mode,async({browser,baseURL})=>{
  const bought=mode!=='без карты'&&mode!=='укрытие без карты';
  const cover=mode.startsWith('укрытие');
  const opts={...auditCarbine,name:'Deathspitters — контроль BS4+',hit:4,strength:6,ap:-1,attacks:64};
  const source={...profile('Carnifexes',['TYRANIDS','MONSTER','CARNIFEXES'],{weapons:[opts],wounds:8,toughness:9,save:2}),enhancements:['Enhanced Senses']};
  const target=profile(cover?'Цель в укрытии':'Lictor',['INFANTRY',...(cover?[]:['TYRANIDS','VANGUARD INVADER','STEALTH'])],
    {rules:cover?[]:['Stealth'],wounds:170,toughness:5,save:3});
  const area=rect(21,16,7,8);
  const s=withCrusher(seed([source],[target],[14,24],{phase:2,scores:{1:cp(1),2:cp(0)},
    layout:cover?{...plain,terrainAreas:[area],terrain:[{...lightFeature,polygon:rect(25,21.8,2,1)}]}:plain}));
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const pay=card17('Swarm-guided Salvoes','1-0');
    const section='Swarm-guided Salvoes · '+opts.name+' · модификаторы';
    const auto=mode==='авто';
    if(bought){
      await liveOK(a,live,pay);
      expect(now().scores?.[1]?.cp).toBe(0);
      await liveBlocked(a,live,pay,/Swarm-guided Salvoes/);
    }else{
      const rejected={...auditShotW(0),salvoesIgnore:{allHit:true}};
      await liveBlocked(a,live,rejected,/Swarm-guided Salvoes/);
    }
    if(cover&&(!bought))await liveOK(a,live,auditShotW(0));
    else{
      await drag(a,'1-0-0-0',24);
      const whole=a.getByRole('button',{name:'Вся стрельба отряда',exact:true});
      const add=a.getByRole('button',{name:'Добавить в атаку',exact:true});
      const draft=a.getByRole('complementary',{name:'Черновик атаки'});
      await expect(draft.or(whole).or(add).first()).toBeVisible();
      if(await whole.isVisible())await whole.click();
      else if(await add.isVisible()){
        const weapon=a.getByRole('checkbox',{name:/Deathspitters — контроль/});
        if(!await weapon.isChecked())await weapon.check();
        await add.click();
      }
      await draft.getByRole('button',{name:/^(Настройки атаки|Выбрать способности и рассчитать)$/}).click();
      const draftSettings=a.getByRole('button',{name:'Предложить стрельбу',exact:true});
      await expect(draftSettings).toBeVisible();
      const controls=a.getByText(section,{exact:true});
      if(process.env.QA_OLD_SALVOES==='1'){
        await expect(controls).toHaveCount(0);
        expect(now().scores?.[1]?.cp).toBe(0);
        return;
      }
      if(bought){
        await expect(controls).toBeVisible();
        if(!auto){
          await controls.click();
          await a.getByRole('checkbox',{name:'Выбирать модификаторы вручную',exact:true}).check();
          if(mode==='без Enhanced Senses'||mode==='без обоих')await a.getByLabel('Какие модификаторы BS игнорировать',{exact:true}).selectOption('Enhanced Senses');
          if(mode==='без Stealth'||mode==='без обоих')await a.getByLabel('Какие модификаторы Hit игнорировать',{exact:true}).selectOption('Stealth');
          if(mode==='все модификаторы'){
            await a.getByRole('checkbox',{name:'Игнорировать все модификаторы BS',exact:true}).check();
            await a.getByRole('checkbox',{name:'Игнорировать все модификаторы Hit',exact:true}).check();
          }
        }
      }else await expect(controls).toHaveCount(0);
      await draftSettings.click();
    }
    await expect.poll(()=>now().pending?.type).toBe('shot');
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    const hit=now().lastShot!.dicePools![0].hit;
    const skill=['без Enhanced Senses','без обоих','все модификаторы'].includes(mode)?4:3;
    const expected=({
      'оставить оба':4,'без Stealth':3,'без Enhanced Senses':5,'без обоих':4,'все модификаторы':4,
      'авто':3,'укрытие снято':3,'укрытие без карты':4,'без карты':4,
    })[mode];
    expect(hit.skill).toBe(skill);
    if(bought&&!auto&&['оставить оба','без Enhanced Senses'].includes(mode)) expect(hit.modifier).toBe(-1);
    if(bought&&!auto&&!['оставить оба','без Enhanced Senses'].includes(mode)) expect(hit.modifier??0).toBe(0);
    expect(hit.threshold).toBe(expected);
    for(const roll of [3,4])expect(hit.rolls).toContain(roll);
    expect(hit.successes).toEqual(hit.rolls.map(d=>d>=expected));
    for(const p of [a,b]){
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      const data=await replay.json();
      expect(data.events.at(-1).after.lastShot.dicePools[0].hit.threshold).toBe(expected);
    }
  });
});

test('ФРАКЦИЯ-22 · СТРАТ-13 Salvoes · два профиля и другой отряд без права',async({browser,baseURL})=>{
  const gun={...auditCarbine,name:'Deathspitters — профиль 1',hit:4,attacks:30};
  const monster={...profile('Carnifexes',['TYRANIDS','MONSTER','CARNIFEXES'],{
    weapons:[gun,{...gun,name:'Devourers — профиль 2'}]}),enhancements:['Enhanced Senses']};
  const other=profile('Другой монстр',['TYRANIDS','MONSTER'],{weapons:[gun]});
  const defender=profile('Lictor',['INFANTRY','STEALTH'],{rules:['Stealth'],wounds:180});
  const s=withCrusher(seed([monster,other],[defender],[14,15.3,24],{phase:2,scores:{1:cp(1),2:cp(0)}}));
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    await liveOK(a,live,card17('Swarm-guided Salvoes','1-0'));
    await liveBlocked(a,live,{...auditShotW(0,'2-0-0-0','1-1-0-0'),salvoesIgnore:{allHit:true}},/Swarm-guided Salvoes/);
    await liveBlocked(a,live,{...auditShotW(0),psychicIgnore:{allHit:true}},/Psychic/);
    await liveOK(a,live,{...auditShotW(0),salvoesIgnore:{hit:['Stealth']},
      additionalWeapons:[{attacker:'1-0-0-0',weapon:1,salvoesIgnore:{skill:['Enhanced Senses']}}]});
    expect(read().pending).toMatchObject({salvoesIgnore:{hit:['Stealth']},additionalWeapons:[{weapon:1,salvoesIgnore:{skill:['Enhanced Senses']}}]});
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    const hits=read().lastShot!.dicePools!.map(p=>({weapon:p.weapon,skill:p.hit.skill,modifier:p.hit.modifier??0,threshold:p.hit.threshold}));
    expect(hits).toEqual([
      {weapon:gun.name,skill:3,modifier:0,threshold:3},
      {weapon:'Devourers — профиль 2',skill:4,modifier:-1,threshold:5},
    ]);
    expect(read().scores?.[1]?.cp).toBe(0);
  });
});

const swarm23Gaunt=(count:number,gun:string)=>profile('Termagant',['TYRANIDS'],{count,weapons:[{
  ...shooter,name:gun,count:1,
}]}).models[0];
const swarm23Unit=(special=false)=>({name:'Termagants',models:special?
  [swarm23Gaunt(9,'Fleshborer'),swarm23Gaunt(1,'Strangleweb')]:[swarm23Gaunt(10,'Fleshborer')]});
for(const mode of ['both-pass','second-fails'] as const)
test('СТРАТ-14 Endless Swarm · реальные потери, тесты морали и Neuroloids · '+mode,async({browser,baseURL})=>{
  test.setTimeout(120000);
  const own=await enrichGdcRoster([swarm23Unit(true),swarm23Unit(),tyrant07],true);
  const enemy=(name:string,n:number)=>profile(name,['INFANTRY'],{wounds:100,save:6,oc:name==='Стрелок A'?14:0,
    weapons:[{...shooter,name:'Контрольный залп',hit:null,ap:-6,attacks:n,strength:20,keywords:['Torrent']}]});
  const s=seed(own,[enemy('Стрелок A',5),enemy('Стрелок B',6)],[...Array(10).fill(17),...Array(10).fill(31),11.5,21.6,26],{
    ...invasion06,phase:2,active:2,round:2,scores:{1:cp(2),2:cp(0)},
    layout:{...plain,objectives:[{name:'Центральная цель 1',marker:{x:18,y:19}}]},
  });
  const members=(snapshot:Snapshot,unit:string)=>snapshot.models!.filter(m=>m.id.startsWith(unit+'-'));
  const squads=['1-0','1-1'];
  const aMembers=members(s,squads[0]),bMembers=members(s,squads[1]);
  const ids=(models:typeof aMembers)=>models.map(m=>m.id);
  expect(aMembers).toHaveLength(10);expect(bMembers).toHaveLength(10);
  for(const [i,model] of [...aMembers,...bMembers].entries()){
    const j=i%10;
    model.position={x:(i<10?17:31)+Math.floor(j/5)*1.25,y:16+(j%5)*1.25};
  }
  const web=aMembers.find(m=>own[0].models[Number(m.id.split('-')[2])]?.weapons?.some(w=>w.name==='Strangleweb'))!;
  expect(web).toBeDefined();
  expect(web.maxWounds).toBe(1);
  const revive=[aMembers.slice(5),bMembers.slice(4)];
  expect(ids(revive[0])).toContain(web.id);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const alive=(unit:string)=>members(now(),unit).filter(m=>m.wounds>0);
    const assign={type:'assignNeuroloids',id:'1-2-0-0',targets:['1-1']};
    for(const i of [0,1]){
      await liveOK(b,live,auditShotW(0,(i===0?aMembers:bMembers)[0].id,'2-'+i+'-0-0'));
      await confirmAuditShotD(a);
      const wanted=ids(revive[i]);
      for(let k=0;k<60&&now().lastShot?.sequence!==i+1;k++){
        await expect.poll(()=>now().attackRollWindow?.stage??(now().lastShot?.sequence===i+1?'done':undefined)).toBeTruthy();
        const w=now().attackRollWindow;
        if(!w)break;
        const casualty=w.casualtyTargets?.find(id=>wanted.includes(id));
        if(w.stage==='casualty')expect(casualty).toBeTruthy();
        await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:w.stage==='casualty'?{casualtyTarget:casualty}:'pass'});
      }
      expect(now().lastShot?.sequence).toBe(i+1);
      expect(members(now(),squads[i]).filter(m=>m.wounds===0).map(m=>m.id)).toEqual(wanted);
      await clearAttackResults(a,b);
    }
    for(let i=0;i<8&&!(now().active===1&&now().phase===0);i++)await advanceAuditPhase(a,b,live);
    expect([now().active,now().phase,alive(squads[0]).length,alive(squads[1]).length]).toEqual([1,0,5,4]);
    expect(objectiveControlForState(now())[0]).toMatchObject({oc:{1:10,2:14},controller:2});
    const before=now().scores?.[1]?.cp;
    const old=process.env.QA_OLD_ENDLESS==='1';
    if(old){
      await liveOK(a,live,endless06('1-0'));
      expect(now().reanimation?.queue[0]?.unit).toBe('1-0');
      expect(now().battleShockResults ?? []).toHaveLength(0);
      return;
    }
    await liveBlocked(a,live,endless06('1-0'),/Endless Swarm/);
    await liveBlocked(a,live,assign,/Neuroloids/);
    await liveOK(a,live,{type:'request'});
    for(const i of [0,1]){
      const testId=alive(squads[i])[0].id;
      await liveOK(a,live,{type:'rollBattleShock',id:testId,dice:i===0?[6,6,6]:mode==='both-pass'?[6,6]:[1,1]});
      for(const p of [a,b]){
        const result=p.getByRole('dialog',{name:'Результат Battle-shock',exact:true});
        await result.getByRole('button',{name:'Продолжить',exact:true}).click();
      }
      expect(now().battleShockResults?.at(-1)).toMatchObject({unit:squads[i],passed:i===0||mode==='both-pass'});
    }
    await liveBlocked(a,live,endless06(...squads),/Endless Swarm/);
    await liveOK(a,live,assign);
    expect(now().neuroloids?.['1-1']).toBe(now().round);
    if(mode==='second-fails'){
      await liveBlocked(a,live,endless06('1-1'),/Endless Swarm/);
      expect(alive('1-1').every(m=>m.battleShocked)).toBe(true);
    }
    expect(now().scores?.[1]?.cp).toBe(before);
    await a.locator('[data-board-model="'+alive('1-0')[0].id+'"]').click();
    await a.getByRole('button',{name:/^Endless Swarm · /}).click();
    const buy=a.getByRole('dialog',{name:'Endless Swarm',exact:true});
    await buy.getByRole('button',{name:mode==='both-pass'?/Termagants.*\+.*Termagants.*1 CP/i:/^Termagants · 1 CP$/i}).click();
    await expect.poll(()=>now().scores?.[1]?.cp).toBe(before!-1);
    expect(now().scores?.[1]?.cp).toBe(before!-1);
    expect(now().reanimation?.queue.map(r=>[r.unit,r.remaining])).toEqual(mode==='both-pass'?[['1-0',4],['1-1',6]]:[['1-0',4]]);
    const place=[ [web,...revive[0].filter(m=>m.id!==web.id)].slice(0,4), mode==='both-pass'?revive[1]:[] ];
    for(const [i,placed] of place.entries())for(const model of placed)
      await liveOK(a,live,{type:'resolveReanimation',unit:squads[i],target:model.id,position:model.position});
    expect(now().reanimation).toBeUndefined();
    expect(alive('1-0')).toHaveLength(9);
    expect(alive('1-1')).toHaveLength(mode==='both-pass'?10:4);
    expect(objectiveControlForState(now())[0]).toMatchObject({oc:{1:18,2:14},controller:1});
    await expect(b.locator('[data-board-model="'+web.id+'"]')).toBeVisible();
    for(let i=0;i<4&&now().phase!==2;i++)await advanceAuditPhase(a,b,live);
    expect([now().active,now().phase]).toEqual([1,2]);
    const armed=now().models!.find(m=>m.id===web.id)!;
    const index=own[0].models[Number(web.id.split('-')[2])].weapons!.findIndex(w=>w.name==='Strangleweb');
    expect(armed.wounds).toBe(1);
    await liveOK(a,live,auditShotW(index,'2-0-0-0',web.id));
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live,3);
    const pool=now().lastShot!.dicePools![0];
    expect(pool.weapon).toBe('Strangleweb');expect(pool.hit.rolls).toEqual([]);
    const replay=await b.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(replay.ok()).toBeTruthy();
    expect((await replay.json()).events.at(-1).after.models.find((m:{id:string})=>m.id===web.id).wounds).toBe(1);
    await expect(b.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
  });
});

for(const mode of ['alone','stack-once','in-reserve','destroyed'] as const)
test('ФРАКЦИЯ-24 Psychic Terror · '+mode,async({browser,baseURL})=>{
  const [neuro,wing]=await enrichGdcRoster([profile('Neurotyrant',['TYRANIDS','SYNAPSE','MONSTER','CHARACTER'],{
    rules:['Neuroloids','Shadow in the Warp','Psychic Terror'],footprint:{shape:'round',diameter:50},
  }),hiveFaction1],true);
  expect(neuro.models[0].rules).toEqual(expect.arrayContaining(['Psychic Terror','Shadow in the Warp']));
  const enemy=profile('Цель Ld7',['INFANTRY'],{leadership:7});
  const alive=mode==='alone'||mode==='stack-once';
  const team=mode==='alone'?[neuro]:mode==='stack-once'?[neuro,neuro,wing]:[neuro,wing];
  const s=seed(team,[enemy,enemy,enemy,enemy],mode==='alone'?[20,0,0,48,52]:mode==='stack-once'?[20,36,20,0,0,48,52]:[20,20,0,0,48,52],
    {phase:0,active:2,round:2,armyFactions:{1:'Tyranids'},externalForcedMorale:{2:true},scores:{1:cp(0),2:cp(2)}});
  if(!alive){s.models![0].position=null;if(mode==='destroyed')s.models![0].wounds=0;}
  if(mode==='stack-once')s.models![2].position!.y=15;
  const anchor=s.models![mode==='alone'||mode==='stack-once'?0:1];
  const enemies=s.models!.filter(m=>m.owner===2);
  const width=anchor.width;
  enemies[0].position={x:20-width/50.8-.5-(alive?6:4.5),y:19};
  enemies[1].position={x:20+width/50.8+.5+(alive?6.05:9),y:19};
  if(mode==='stack-once')s.models![1].position={x:39,y:34};
  enemies[3].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const command=a.getByRole('button',{name:'Shadow in the Warp',exact:true});
    await command.click();
    const now=()=>live.current().snapshot;
    const exp=[alive?2:1,alive?1:0,alive?1:0];
    await expect.poll(()=>now().forcedMoraleWindow?.tests.map(t=>t.penalty)).toEqual(exp);
    expect(now().forcedMoraleWindow?.tests.map(t=>t.unit)).toEqual(['2-0','2-1','2-2']);
    for(const [i,penalty] of exp.entries()){
      // Identical 2D6 total = 8 for all three targets; only a total -2 causes failure.
      await liveOK(b,live,{type:'resolveForcedMorale',dice:[4,4]});
      expect(now().battleShockResults?.at(-1)).toMatchObject({
        unit:'2-'+i, leadership:7, penalty, dice:[4,4], passed:penalty<2,
      });
    }
    expect(now().models?.filter(m=>m.owner===2).map(m=>!!m.battleShocked)).toEqual([alive,false,false,false]);
    await expect(command).toHaveCount(0);
    await liveBlocked(a,live,{type:'unleashShadowInTheWarp'},/Shadow in the Warp/);
    for(const p of [a,b]){
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      expect((await rr.json()).events.at(-1).after.battleShockResults.map((r:{penalty:number})=>r.penalty)).toEqual(exp);
    }
  });
});

for(const mode of ['inside','outside','full','dead'] as const)
test('ФРАКЦИЯ-24 Deathleaper · Fear of the Unseen · '+mode,async({browser,baseURL})=>{
  const [death]=await enrichGdcRoster([profile('Deathleaper',['TYRANIDS','INFANTRY','CHARACTER'],{
    rules:['Fear of the Unseen'],footprint:{shape:'round',diameter:60},
  })],true);
  expect(death.models[0].rules).toContain('Fear of the Unseen');
  const enemy=profile('Пятёрка Ld7',['INFANTRY'],{count:5,leadership:7});
  const s=seed([death],[enemy],[16,0,0,0,0,0],{phase:0,active:2,round:2,scores:{1:cp(0),2:cp(2)}});
  const anchor=s.models![0],width=anchor.width;
  if(mode==='dead'){anchor.wounds=0;anchor.position=null;}
  const nearest=16+width/50.8+.5+(mode==='outside'?6.05:6);
  for(const [i,m] of s.models!.slice(1).entries())m.position={x:nearest,y:19+i*1.3};
  if(mode!=='full'){s.models![5].wounds=0;s.models![5].position=null;}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveOK(b,live,{type:'request'});
    const d=b.getByRole('dialog',{name:'Проверка Battle-shock',exact:true});
    if(mode!=='inside'){
      expect(now().commandBattleShockStep).toBeUndefined();
      await expect(d).toHaveCount(0);
      await liveBlocked(b,live,{type:'rollBattleShock',id:'2-0-0-0',dice:[3,4]},/Battle-shock|боевого шока|эффекты/i);
      return;
    }
    expect(now().commandBattleShockStep).toBe('2:2:0');
    await expect(d).toContainText('Ld 8+');
    await liveOK(b,live,{type:'rollBattleShock',id:'2-0-0-0',dice:[3,4]});
    expect(now().battleShockResults?.at(-1)).toMatchObject({unit:'2-0',leadership:8,penalty:0,dice:[3,4],passed:false});
    await expect(a.getByRole('dialog',{name:'Результат Battle-shock',exact:true})).toContainText('Проверка провалена');
    await liveBlocked(b,live,{type:'rollBattleShock',id:'2-0-0-0',dice:[6,6]},/боевого шока/i);
  });
});

for(const [mode,ordered,failed,testDiscipline,detachment] of [
  ['приказ, Battle-shock провален',true,true],
  ['приказ, Battle-shock пройден',true,false],
  ['без приказа, Battle-shock провален',false,true],
  ['приказ и провал',true,true,true,'Grizzled Company'],
  ['приказ и успех',true,false,true,'Grizzled Company'],
  ['нет приказа и провал',false,true,true,'Grizzled Company'],
  ['Combined Arms, приказ и провал',true,true,true,'Combined Arms'],
  ['истечение приказа',true,false,true,'Grizzled Company'],
] as const)
test((testDiscipline?'ФРАКЦИЯ-50 Ruthless Discipline · ':'ФРАКЦИЯ-25 Voice of Command · ')+mode,async({browser,baseURL})=>{
  test.setTimeout(90000);
  test.skip(!!testDiscipline && process.env.QA_DICE_MODE!=='grizzled-hit-one','Изолированный контроль натуральной единицы');
  const mk=(name:string,count:number,keywords:string[],weapons:string[])=>profile(name,keywords,{
    count,weapons:weapons.map(name=>({...shooter,name,range:name==='Close combat weapon'||name==='Chainsword'?null:24})),
  }).models[0];
  const keywords=['ASTRA MILITARUM','INFANTRY','REGIMENT','PLATOON'];
  const [cadians,officer,lictor]=await enrichGdcRoster([
    {name:'Cadian Shock Troops',models:[mk('Shock Trooper',9,keywords,['Lasgun','Close combat weapon']),
      mk('Shock Trooper Sergeant',1,keywords,['Laspistol','Chainsword'])]},
    {name:'Cadian Castellan',models:[mk('Cadian Castellan',1,['ASTRA MILITARUM','INFANTRY','OFFICER'],['Laspistol','Chainsword'])]},
    profile('Lictor',['TYRANIDS','INFANTRY','VANGUARD INVADER'],{rules:['Fights First','Infiltrators','Lone Operative','Stealth'],footprint:{shape:'round',diameter:50},weapons:[{...blade,name:'Lictor claws and talons'}]}),
  ],true);
  const melee=cadians.models[0].weapons!.findIndex(w=>w.name==='Close combat weapon');
  expect(cadians.models[0].weapons![melee]).toMatchObject({hit:4,attacks:1,range:null});
  expect(officer.models[0].officerOrders?.limit).toBeGreaterThan(0);
  const s=seed([cadians,officer],[lictor],[...Array(10).fill(38),34.9,36.23],{phase:0,round:2,
    scores:{1:cp(2),2:cp(1)},setup:{sideWinner:1,defender:1,ready:[1,2]},armyFactions:{1:'Astra Militarum',2:'Tyranids'},
    rosterDetachments:{1:[detachment??'Combined Arms'],2:['Vanguard Onslaught']},externalForcedMorale:{1:true}});
  s.models!.slice(0,10).forEach((m,i)=>m.position={x:38+(i%5)*1.27,y:19+Math.floor(i/5)*1.27});
  s.models![10].position!.y=16.5;
  s.models![11].position!.y=18.45;
  if(mode==='истечение приказа')s.models![11].position={x:12,y:38};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const order='Fix Bayonets!';
    if(ordered){
      await a.locator('[data-board-model="1-1-0-0"]').click();
      await a.getByRole('button',{name:/^Voice of Command · \d/}).click();
      await a.getByRole('combobox',{name:'Приказ',exact:true}).selectOption(order);
      await a.getByRole('region',{name:'Voice of Command',exact:true}).getByRole('button',{name:'Cadian Shock Troops',exact:true}).click();
      await expect.poll(()=>read().guardOrders?.['1-0']).toEqual([order]);
    }
    if(mode==='истечение приказа'){
      const ours=()=>read().round===3&&read().active===1&&read().phase===0;
      const their=()=>read().active===2&&read().phase===0;
      for(let i=0;i<10&&!their();i++)await advanceAuditPhase(a,b,live);
      expect(their()).toBe(true);
      expect(read().guardOrders?.['1-0']).toEqual([order]);
      for(let i=0;i<10&&!ours();i++)await advanceAuditPhase(a,b,live);
      expect(ours()).toBe(true);
      expect(read().guardOrders?.['1-0']??[]).toEqual([]);
      for(const p of [a,b]){
        const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
        expect(replay.ok()).toBe(true);
        expect((await replay.json()).events.at(-1).after.guardOrders?.['1-0']??[]).toEqual([]);
      }
      console.log('RUTHLESS50_EXPIRY',JSON.stringify({round:read().round,active:read().active,phase:read().phase}));
      return;
    }
    for(let i=0;i<6&&read().phase!==4;i++)await advanceAuditPhase(a,b,live);
    expect(read().phase).toBe(4);
    await liveOK(a,live,{type:'passFightMovement',step:'pileIn'});
    await liveOK(b,live,{type:'passFightMovement',step:'pileIn'});
    await liveOK(b,live,{...auditShotW(0,'1-0-0-0','2-0-0-0'),mode:'melee'});
    await b.getByRole('button',{name:/^Surprise Assault · Lictor → /}).click();
    await expect.poll(()=>read().forcedMoraleWindow?.tests[0]?.unit).toBe('1-0');
    await liveOK(a,live,{type:'resolveForcedMorale',dice:failed?[2,2]:[5,5]});
    expect(read().battleShockResults?.at(-1)).toMatchObject({unit:'1-0',rule:'Surprise Assault',passed:!failed});
    expect(read().models!.slice(0,10).every(m=>!!m.battleShocked===failed)).toBe(true);
    const retained=ordered&&(!failed||process.env.QA_OLD_GUARD!=='1');
    expect(read().guardOrders?.['1-0']??[]).toEqual(retained?[order]:[]);
    const moraleVersion=live.current().version;
    let attackVersion:number|undefined;
    if(process.env.QA_OLD_GUARD!=='1'){
      for(const p of [a,b]){
        const morale=p.getByRole('dialog',{name:'Результат Battle-shock',exact:true});
        if(await morale.isVisible()) await morale.getByRole('button',{name:'Продолжить',exact:true}).click();
      }
      await liveOK(a,live,{type:'approve'});
      for(let i=0;i<25&&(read().lastShot?.sequence??0)<1;i++){
        const w=read().attackRollWindow;
        if(w?.stage==='casualty')await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:{casualtyTarget:w.casualtyTargets!.at(-1)}});
        else if(w)await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:'pass'});
        else break;
      }
      await expect.poll(()=>read().lastShot?.sequence).toBe(1);
      await clearAttackResults(a,b);
      await liveOK(a,live,{...auditShotW(melee,'2-0-0-0','1-0-0-0'),mode:'melee'});
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live,2);
      const hit=read().lastShot?.dicePools?.[0]?.hit;
      expect(hit?.threshold).toBe(ordered?3:4);
      if(testDiscipline){
        const pool=read().lastShot!.dicePools![0];
        const old=process.env.QA_OLD_DISCIPLINE==='1';
        const applies=detachment==='Grizzled Company'&&ordered&&(!failed||!old);
        expect(pool.weapon).toBe('Close combat weapon');
        expect(hit?.rolls).toEqual([1]);
        expect(pool.hitRerolls??[]).toEqual(applies?[{index:0,value:6,source:'Ruthless Discipline'}]:[]);
        expect(hit?.successes).toEqual([applies]);
        attackVersion=live.current().version;
        for(const p of [a,b]){
          const report=p.getByRole('dialog',{name:'Результат атаки',exact:true});
          await expect(report).toBeVisible();
        }
        console.log('RUTHLESS50',JSON.stringify({mode,old,failed,ordered,threshold:hit?.threshold,rolls:hit?.rolls,rerolls:pool.hitRerolls??[]}));
      }else expect(hit?.successes).toEqual(hit?.rolls.map(d=>d>=(ordered?3:4)));
    }
    for(const p of [a,b]){
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      const events=(await replay.json()).events;
      const event=events.find((entry:{version:number})=>entry.version===moraleVersion);
      expect(event.after.guardOrders?.['1-0']??[]).toEqual(retained?[order]:[]);
      if(attackVersion!==undefined){
        const attack=events.find((entry:{version:number})=>entry.version===attackVersion);
        expect(attack.after.lastShot.dicePools[0].hitRerolls??[]).toEqual(read().lastShot?.dicePools?.[0].hitRerolls??[]);
      }
    }
  });
});

for(const selected of [0,1])test('ФРАКЦИЯ-26 Pyrovores Burning Spray · выбрана цель '+selected,async({browser,baseURL})=>{
  test.setTimeout(90000);
  const [pyros]=await enrichGdcRoster([profile('Pyrovores',['TYRANIDS','INFANTRY','HARVESTER'],{count:2,
    footprint:{shape:'round',diameter:80},rules:['Burning Spray'],
    weapons:[{...shooter,name:'Flamespurt',hit:null},{...blade,name:'Chitin-barbed limbs'}]})],true);
  const flame=pyros.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='flamespurt');
  expect(pyros.models[0]).toMatchObject({count:2,wounds:5,toughness:6,save:3,oc:1,footprint:{shape:'round',diameter:80}});
  expect(pyros.models[0].weapons![flame]).toMatchObject({attacks:'D6+1',range:12,hit:null,
    keywords:expect.arrayContaining(['Twin-linked','Torrent','Ignores Cover'])});
  const rifle=profile('Контрольный стрелок BS4+',['TYRANIDS','INFANTRY'],{weapons:[{...shooter,hit:4,attacks:64}]});
  const target=(n:string)=>profile(n,['INFANTRY'],{wounds:160,toughness:7,save:3,rules:['Stealth']});
  const targets=[target('Альфа'),target('Браво'),target('Не обстрелян')];
  const s=seed([pyros,rifle,rifle,rifle],[...targets],[14,14,12,12,12,23,23,23],{
    round:2,phase:2,armyFactions:{1:'Tyranids'},rosterDetachments:{1:['Invasion Fleet']},scores:{1:cp(0),2:cp(0)},
    layout:{...plain,terrainAreas:[rect(21,12,9,18)],terrain:[{...lightFeature,polygon:rect(26,26,2,1)}]}});
  [17,22,15,20,26,16,22,27].forEach((y,i)=>s.models![i].position!.y=y);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const choose=(n:number)=>({type:'resolveBurningSpray',target:'2-'+n});
    await liveBlocked(a,live,choose(selected),/Burning Spray/);
    await liveOK(a,live,{...auditShotW(flame,'2-0-0-0','1-0-0-0'),
      additionalWeapons:[{attacker:'1-0-0-1',weapon:flame,target:'2-1-0-0'}]});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(now().lastShot?.dicePools).toHaveLength(2);
    for(const pool of now().lastShot!.dicePools!){
      expect(pool.weapon).toBe('Flamespurt');
      expect(pool.hit.rolls).toHaveLength(0);
      expect(pool.attackCounts[0]).toBeGreaterThanOrEqual(2);
      expect(pool.attackCounts[0]).toBeLessThanOrEqual(7);
    }
    expect(now().burningSpray).toMatchObject({player:1,targets:['2-0','2-1']});
    await liveBlocked(a,live,choose(2),/Burning Spray/);
    await liveBlocked(b,live,choose(selected),/Burning Spray/);
    await clearAttackResults(a,b);
    await a.getByRole('button',{name:(selected===0?'Альфа':'Браво')+' · 2-'+selected,exact:true}).click();
    await expect.poll(()=>now().burningSpray).toBeUndefined();
    await liveBlocked(a,live,choose(1-selected),/Burning Spray/);
    for(const [i,n] of [selected,1-selected,2].entries()){
      await liveOK(a,live,auditShotW(0,'2-'+n+'-0-0','1-'+(i+1)+'-0-0'));
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live,i+2);
      const hit=now().lastShot!.dicePools![0].hit;
      // Stealth grants Benefit of Cover (§24.33); it does not stack with terrain.
      // The December exception is specifically for the [Ignores Cover] weapon ability.
      const threshold=i===0?4:5;
      expect(hit.threshold).toBe(threshold);
      expect(hit.modifier??0).toBe(0);
      expect(hit.successes).toEqual(hit.rolls.map(d=>d>=threshold));
      const ver=live.current().version;
      for(const p of [a,b]){
        const reply=await p.request.get('/api/rooms/'+live.current().code+'/replay');
        expect(reply.ok()).toBe(true);
        const event=(await reply.json()).events.find((v:{version:number})=>v.version===ver);
        expect(event.after.lastShot.dicePools[0].hit.threshold).toBe(threshold);
      }
      await clearAttackResults(a,b);
    }
    for(let i=0;i<14&&(now().round!==3||now().active!==1||now().phase!==2);i++) await advanceAuditPhase(a,b,live);
    expect(now()).toMatchObject({round:3,active:1,phase:2});
    await liveOK(a,live,auditShotW(0,'2-'+selected+'-0-0','1-1-0-0'));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live,5);
    expect(now().lastShot!.dicePools![0].hit.threshold).toBe(5);
  });
});

for(const [label,gap,solid,allowed] of [
  ['Hidden на 8″, виден',8,false,true],
  ['Hidden на 8,05″, виден но далеко',8.05,false,false],
  ['Hidden на 8″, сплошная стена',8,true,false],
] as const)
test('СТРАТ-15 [15.06] Explosives, Cadian Shock Troops · '+label,async({browser,baseURL})=>{
  const keywords=['ASTRA MILITARUM','INFANTRY','PLATOON','REGIMENT'];
  const mk=(name:string,count:number,weapons:string[])=>profile(name,keywords,{
    count,weapons:weapons.map(name=>({...shooter,name,range:name==='Chainsword'||name==='Close combat weapon'?null:24}))}).models[0];
  const [cadians]=await enrichGdcRoster([{name:'Cadian Shock Troops',models:[
    mk('Shock Trooper Sergeant',1,['Laspistol','Chainsword']),mk('Shock Trooper',9,['Lasgun','Close combat weapon']),
  ]}],true);
  expect(cadians.models[0].keywords.map(k=>k.toUpperCase())).toEqual(expect.arrayContaining(['GRENADES']));
  const victim=profile('Пехота в укрытии',['INFANTRY'],{wounds:40,footprint:{shape:'round',diameter:25.4}});
  const area=rect(19.5,14,5.5,12);
  const layout={...plain,terrainAreas:[area],terrain:[{...lightFeature,polygon:rect(22,24,1,1)},
    ...(solid?[{name:'Сплошная стена',category:'dense' as const,height:8,polygon:rect(16,17,.4,5),platforms:[]}]:[])]};
  const s=seed([cadians],[victim],[...Array(10).fill(12),21],{layout,phase:2,round:2,
    scores:{1:cp(2),2:cp(0)},armyFactions:{1:'Astra Militarum'},rosterDetachments:{1:['Combined Arms']}});
  const source=s.models![0], target=s.models![10];
  s.models!.slice(1,10).forEach((m,i)=>m.position={x:i<5?10.8:9.6,y:16.6+(i%5)*1.2});
  target.position!.x=source.position!.x+(source.width+target.width)/50.8+gap;
  expect(isHidden(s,target)).toBe(true);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use={type:'useExplosives',id:source.id,target:'2-0',visible:true};
    await a.locator('[data-board-model="1-0-0-0"]').click();
    const button=a.getByRole('button',{name:'Explosives',exact:true});
    if(!allowed){
      await expect(button).toHaveCount(0);
      await liveBlocked(a,live,use,/Explosives/);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
      return;
    }
    await button.click();
    await a.getByRole('button',{name:/^Explosives · 1 CP · видимый Пехота в укрытии$/}).click();
    await expect.poll(()=>live.current().snapshot.scores?.[1]?.cp).toBe(1);
    const event=live.current().events.at(-1)!;
    const rolls=event.label.match(/D6: ([1-6](?:, [1-6]){5})/)?.[1].split(', ').map(Number);
    expect(rolls).toHaveLength(6);
    expect(live.current().snapshot.models!.find(m=>m.id===target.id)?.wounds).toBe(40-rolls!.filter(d=>d>=4).length);
    await liveBlocked(a,live,use,/Explosives/);
    const reply=await b.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(reply.ok()).toBe(true);
    expect((await reply.json()).events.at(-1).label).toBe(event.label);
  });
});

for(const failed of [true,false])test('СТРАТ-15 Vanguard Onslaught Surprise Assault · Battle-shock '+(failed?'провален':'пройден'),
async({browser,baseURL})=>{
  const [brood]=await enrichGdcRoster([profile('Gargoyles',['TYRANIDS','INFANTRY','VANGUARD INVADER'],{count:10,
    footprint:{shape:'round',diameter:32},weapons:[{...shooter,name:'Fleshborer'}]})],true);
  const flesh=brood.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='fleshborer');
  expect(brood.models[0].weapons![flesh]).toMatchObject({hit:4,strength:5});
  expect(brood.models[0].keywords.map(k=>k.toUpperCase())).toContain('VANGUARD INVADER');
  const infantry=(n:string)=>profile(n,['INFANTRY'],{wounds:45,toughness:5,save:4,leadership:7});
  const s=seed([brood],[infantry('Цель первая'),infantry('Цель вторая'),infantry('Незаявленная цель')],
    [...Array(10).fill(13),22,22,23],{phase:2,round:2,armyFactions:{1:'Tyranids'},
      rosterDetachments:{1:['Vanguard Onslaught']},scores:{1:cp(2),2:cp(0)},externalForcedMorale:{2:true}});
  s.models!.slice(0,10).forEach((m,i)=>m.position={x:13+(i%2)*1.45,y:16+Math.floor(i/2)*1.45});
  for(const [j,y] of [17,22,26].entries())s.models![10+j].position!.y=y;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const buy=(target:string)=>({type:'useVanguardSurpriseAssault',target});
    await liveBlocked(a,live,buy('2-1'),/Surprise Assault/);
    await liveOK(a,live,{...auditShotW(flesh,'2-0-0-0','1-0-0-0'),
      additionalWeapons:[{attacker:'1-0-0-1',weapon:flesh,target:'2-1-0-0'}]});
    await liveBlocked(a,live,buy('2-2'),/Surprise Assault/);
    await liveBlocked(b,live,buy('2-1'),/Surprise Assault/);
    await a.getByRole('button',{name:/^Surprise Assault · Gargoyles → Цель вторая/}).click();
    await expect.poll(()=>read().forcedMoraleWindow?.tests[0]?.unit).toBe('2-1');
    expect(read().scores?.[1]?.cp).toBe(1);
    await liveOK(b,live,{type:'resolveForcedMorale',dice:failed?[2,2]:[4,4]});
    expect(read().battleShockResults?.at(-1)).toMatchObject({unit:'2-1',rule:'Surprise Assault',passed:!failed});
    expect(!!read().models!.find(m=>m.id==='2-1-0-0')?.battleShocked).toBe(failed);
    await liveBlocked(a,live,buy('2-0'),/Surprise Assault/);
    for(const p of [a,b]){
      const morale=p.getByRole('dialog',{name:'Результат Battle-shock',exact:true});
      if(await morale.isVisible())await morale.getByRole('button',{name:'Продолжить',exact:true}).click();
    }
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const actual=read().lastShot!.dicePools!.map(p=>[p.target,p.hit.threshold,p.wound.threshold]);
    expect(actual).toEqual([['Цель первая',4,4],['Цель вторая',3,failed?3:4]]);
    for(const p of [a,b]){
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      const event=(await replay.json()).events.at(-1);
      expect(event.after.lastShot.dicePools.map((p:{target:string;hit:{threshold:number};wound:{threshold:number}})=>[p.target,p.hit.threshold,p.wound.threshold])).toEqual(actual);
    }
  });
});

for (const name of ['Neophyte Hybrids','Aberrants','Atalan Jackals'] as const)
test('ПРЕДПРОГОН-GSC · Cult Ambush · '+name,async({browser,baseURL})=>{
  test.setTimeout(120000);
  const neos=name==='Neophyte Hybrids', bikes=name==='Atalan Jackals';
  const count=neos?10:bikes?9:5, cost=neos?2:bikes?5:3;
  const gun=(n:string)=>({...shooter,name:n,count:1});
  const close={...blade,name:'Close combat weapon',count:1};
  const model=(nm:string,count:number)=>profile(nm,['GENESTEALER CULTS',bikes?'MOUNTED':'INFANTRY'],{
    count,weapons:neos?[gun('Autopistol'),gun('Hybrid firearm'),close]:
      bikes?[gun('Atalan small arms'),...(nm==='Atalan Wolfquad'?[gun('Heavy stubber')]:[]),close]:
      [{...blade,name:'Aberrant weapons',count:1}],
  }).models[0];
  const unit=()=>({name,models:[
    model(neos?'Neophyte Leader':bikes?'Atalan Wolfquad':'Aberrant Hypermorph',1),
    model(neos?'Neophyte Hybrid':bikes?'Atalan Jackal':'Aberrant',count-1),
  ]});
  const [target,reserve]=await enrichGdcRoster([unit(),unit()],true);
  const foe=profile('Контрольный стрелок',['INFANTRY'],{weapons:[
    {...shooter,name:'Контрольный залп',hit:null,ap:-6,attacks:count,strength:20,damage:8,keywords:['Torrent']},
  ]});
  const s=seed([target,reserve],[foe],[...Array(count*2).fill(25),32],{
    phase:2,round:1,active:2,firstPlayer:2,armyFactions:{1:'Genestealer Cults'},
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{
      1:{pointLimit:1000,reserves:[1],passengers:[]},2:{pointLimit:1000,reserves:[],passengers:[]},
    }},layout:auditZones,scores:{1:cp(1),2:cp(0)},
  });
  const members=(snapshot:Snapshot,unit:string)=>snapshot.models!.filter(m=>m.id.startsWith(unit+'-'));
  expect(target.models.every(m=>m.rules?.includes('Cult Ambush'))).toBe(true);
  expect(members(s,'1-0')).toHaveLength(count);
  for (const [i,m] of members(s,'1-0').entries()) m.position={x:(bikes?20:25)+Math.floor(i/5)*(bikes?2.8:1.5),y:(bikes?13:16)+(i%5)*(bikes?2.8:1.5)};
  for (const m of members(s,'1-1')) m.position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveOK(b,live,auditShotW(0,'1-0-0-0','2-0-0-0'));
    await confirmAuditShotD(a);
    await finishAllocationsU(a,b,live);
    console.log('GSC-CASUALTIES',JSON.stringify({name,remaining:members(now(),'1-0').filter(m=>m.wounds>0).length,offer:now().cultAmbush?.offers[0]?.cost}));
    expect(members(now(),'1-0').every(m=>!m.wounds)).toBe(true);
    const offer=now().cultAmbush?.offers.find(x=>x.unit==='1-0');
    const displayed=offer?.cost;
    expect(now().cultAmbush?.points[1]).toBe(6);
    await expect(a.getByText(displayed+' / 6 Resurgence',{exact:true})).toBeVisible();
    await expect(b.getByText('Соперник решает, применять ли Cult Ambush',{exact:true})).toBeVisible();
    await expect(a.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
    await clearAttackResults(a,b);
    const choose=a.getByRole('button',{name:'Поставить маркер Cult Ambush',exact:true});
    await choose.click();
    await a.getByRole('button',{name:'Поставить в найденной позиции',exact:true}).click();
    await expect.poll(()=>now().cultAmbush?.offers.length).toBe(0);
    const replacement=Object.keys(now().cultAmbush!.units)[0];
    expect(replacement).not.toBe('1-0');
    const restored=members(now(),replacement);
    expect(restored).toHaveLength(count);
    expect(restored.every(m=>!m.position&&m.wounds===m.maxWounds)).toBe(true);
    for(const [i,m] of restored.entries()){
      const source=target.models[Number(members(s,'1-0')[i].id.split('-')[2])];
      expect(now().spawnedProfiles?.[m.id].weapons).toEqual(source.weapons);
    }
    console.log('GSC-DECEMBER-OFFER',JSON.stringify({name,count,displayed,remaining:now().cultAmbush?.points[1]}));
    expect(displayed).toBe(cost);
    expect(now().cultAmbush?.points[1]).toBe(6-cost);
    if(!neos)return;
    await clearAttackResults(a,b);
    const arrive=(models:typeof restored,x:number)=>({type:'arriveUnit',id:models[0].id,placements:models.map((m,i)=>({
      id:m.id,position:{x:x+(i%2)*1.3,y:13+Math.floor(i/2)*1.3},
    }))});
    await liveBlocked(a,live,arrive(restored,3),/выставлен|разрешён|резерв|фаз/i);
    for(let i=0;i<10&&!(now().active===1&&now().phase===1);i++)await advanceAuditPhase(a,b,live);
    expect([now().round,now().active,now().phase]).toEqual([1,1,1]);
    await liveBlocked(a,live,arrive(members(now(),'1-1'),3),/второго раунда|резерв/i);
    await liveBlocked(a,live,arrive(restored,20),/6″ от края/);
    const before=now().scores?.[1]?.cp;
    const reg=new RegExp(restored[0].id+'$');
    await a.getByRole('button',{name:reg}).first().click();
    const field=a.getByLabel('Игровое поле');
    const box=(await field.boundingBox())!;
    for(const pt of arrive(restored,3).placements)
      await field.click({position:{x:box.width*pt.position.x/60,y:box.height*pt.position.y/44}});
    await a.getByRole('button',{name:'Подтвердить выход из резерва',exact:true}).click();
    await expect.poll(()=>now().arrivals?.[replacement]?.method).toBe('reserve');
    expect(now().arrivals?.[replacement]?.method).toBe('reserve');
    expect(now().cultAmbush?.points[1]).toBe(4);
    expect(now().scores?.[1]?.cp).toBe(before);
    await expect(b.getByLabel('Игровое поле').locator('[data-board-model="'+restored[0].id+'"]')).toBeVisible();
    console.log('GSC-DECEMBER-ARRIVAL',JSON.stringify({round:now().round,remaining:now().cultAmbush?.points[1],enemyFirst:true,method:now().arrivals?.[replacement]?.method}));
  });
});

const seeded28Profiles=(legacy=false)=>enrichGdcRoster([
  profile('Lictor',['TYRANIDS','INFANTRY'],{footprint:{shape:'round',diameter:50},weapons:[{...blade,name:'Lictor claws and talons'}]}),
  profile('Deathleaper',['TYRANIDS','INFANTRY','CHARACTER'],{footprint:{shape:'round',diameter:60},weapons:[{...blade,name:'Lictor claws and talons'}]}),
  profile('Pyrovores',['TYRANIDS','INFANTRY'],{footprint:{shape:'round',diameter:80},
    weapons:[{...shooter,name:'Flamespurt',hit:null},{...blade,name:'Chitin-barbed limbs'}]}),
  profile('Winged Hive Tyrant',['TYRANIDS','MONSTER','CHARACTER'],{footprint:{shape:'round',diameter:60},
    ...(legacy?{rules:['Will of the Hive Mind']}:{}),
    weapons:[{...blade,name:'Monstrous bonesword and lash whip'},{...blade,name:'Tyrant talons'}]}),
],true);
const seeded28Card=(...units:string[])=>({type:'useSeededBroods',units});
async function seeded28Arrive(p:Page,live:Awaited<ReturnType<typeof connect>>,id:string,x:number,y:number){
  await p.getByRole('button',{name:new RegExp(id+'$')}).first().click();
  const field=p.getByLabel('Игровое поле'), box=(await field.boundingBox())!;
  await field.click({position:{x:box.width*x/60,y:box.height*y/44}});
  await p.getByRole('button',{name:'Подтвердить выход из резерва',exact:true}).click();
  await expect.poll(()=>live.current().snapshot.arrivals?.[id.split('-').slice(0,2).join('-')]?.method).toBe('reserve');
}
for(const mode of ['пара в R1','пара в R2','один не Vanguard'] as const)
test('СТРАТ-16 Seeded Broods · '+mode,async({browser,baseURL})=>{
  test.setTimeout(120000);
  const own=await seeded28Profiles();
  const round=mode==='пара в R2'?2:1, single=mode==='один не Vanguard';
  expect(own[0].models[0].keywords).toContain('VANGUARD INVADER');
  expect(own[1].models[0].keywords).toContain('VANGUARD INVADER');
  expect(own[2].models[0].keywords).not.toContain('VANGUARD INVADER');
  const s=seed(own,[profile('Контрольный часовой',['INFANTRY'])],[0,0,0,15,36],
    {round,phase:1,layout:reserveBoard,setup:{...reserveForms([0,1,2],[])},
    armyFactions:{1:'Tyranids'},rosterDetachments:{1:['Vanguard Onslaught']},scores:{1:cp(2),2:cp(1)}});
  for(const m of s.models!.slice(0,3))m.position=null;
  s.models!.at(-1)!.position={x:36,y:3};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const use=single?seeded28Card('1-2'):seeded28Card('1-0','1-1');
    if(round===1)await liveBlocked(a,live,reservesAct('1-0-0-0',3,18),/резерв|второго/i);
    else await liveBlocked(a,live,reservesAct('1-0-0-0',56,19),/зоне противника/i);
    await liveBlocked(a,live,seeded28Card('1-0','1-2'),/Vanguard Invader/i);
    await liveBlocked(a,live,seeded28Card('1-0','1-0'),/Vanguard Invader/i);
    await liveBlocked(a,live,seeded28Card('1-3'),/в резерве/i);
    await liveBlocked(a,live,seeded28Card('2-0'),/в резерве/i);
    await liveBlocked(b,live,use,/в резерве/i);
    await a.getByRole('button',{name:'Seeded Broods',exact:true}).click();
    const menu=a.getByRole('dialog',{name:'Seeded Broods',exact:true});
    for(const unit of single?['Pyrovores']:['Lictor','Deathleaper'])
      await menu.getByRole('button',{name:unit,exact:true}).click();
    await menu.getByRole('button',{name:'Применить · 1 CP',exact:true}).click();
    await expect.poll(()=>now().scores?.[1]?.cp).toBe(1);
    expect(now().round).toBe(round);
    const grant=Object.keys(now().rosterStratagemEffects??{}).filter(k=>k.startsWith('Seeded Broods:')).sort();
    expect(grant).toEqual(use.units.map(id=>'Seeded Broods:'+id).sort());
    await liveBlocked(a,live,seeded28Card(single?'1-0':'1-2'),/в резерве/i);
    const primary=single?'1-2-0-0':'1-0-0-0';
    if(round===1){
      await liveBlocked(a,live,reservesAct(primary,56,19),/зоне противника/i);
      await liveBlocked(a,live,reservesAct(single?'1-0-0-0':'1-2-0-0',3,30),/резерв|второго/i);
    }else await liveBlocked(a,live,reservesAct('1-2-0-0',56,25),/зоне противника/i);
    await liveBlocked(a,live,reservesAct(primary,18,19),/6″ от края/i);
    await liveBlocked(a,live,reservesAct(primary,39,3),/больше 8″/i);
    await seeded28Arrive(a,live,primary,round===2?56:3,16);
    if(!single)await liveOK(a,live,reservesAct('1-1-0-0',round===2?56:3,23));
    if(round===2)await liveOK(a,live,reservesAct('1-2-0-0',3,25));
    expect(now().round).toBe(round);
    expect(now().scores?.[1]?.cp).toBe(1);
    await expect(b.getByLabel('Игровое поле').locator('[data-board-model="'+primary+'"]')).toBeVisible();
    for(const p of [a,b]){
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      const final=(await rr.json()).events.at(-1).after;
      expect(final.arrivals[primary.slice(0,3)].method).toBe('reserve');
      expect(final.scores[1].cp).toBe(1);
    }
    console.log('SEEDED28',JSON.stringify({mode,round,selected:use.units,grant,cp:now().scores?.[1]?.cp,arrived:Object.keys(now().arrivals??{})}));
  });
});

for(const variant of ['текущая карточка','старый экспорт','сохранение с двумя правилами'] as const)
test('СТРАТ-16 Seeded Broods · без CP, '+variant,async({browser,baseURL})=>{
  const legacy=variant==='старый экспорт';
  const [lictor,,pyro,tyrant]=await seeded28Profiles(legacy);
  if(variant==='сохранение с двумя правилами')tyrant.models[0].rules!.push('Will of the Hive Mind');
  expect(tyrant.models[0].rules?.some(x=>x.startsWith('Tactical Leader'))).toBe(true);
  const s=seed([tyrant,lictor,pyro],[profile('Часовой',['INFANTRY'])],[0,0,14,36],
    {phase:1,round:1,layout:reserveBoard,setup:reserveForms([0,1],[0]),armyFactions:{1:'Tyranids'},
    rosterDetachments:{1:['Vanguard Onslaught']},scores:{1:cp(0),2:cp(0)}});
  s.models![0].position=null;s.models![1].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const button=a.getByRole('button',{name:'Seeded Broods',exact:true});
    if(legacy&&process.env.QA_OLD_SEEDED==='1'){
      expect(tyrant.models[0].rules).toContain('Will of the Hive Mind');
      await button.click();
      const menu=a.getByRole('dialog',{name:'Seeded Broods',exact:true});
      await menu.getByRole('button',{name:'Winged Hive Tyrant',exact:true}).click();
      await menu.getByRole('button',{name:/Применить · 0 CP · Will of the Hive Mind/}).click();
      const now=()=>live.current().snapshot;
      await expect.poll(()=>now().rosterStratagemEffects?.['Seeded Broods:1-0']).toBeTruthy();
      await liveOK(a,live,reservesAct('1-0-0-0',21,12));
      expect(now().arrivals?.['1-0']?.method).toBe('reserve');
      console.log('SEEDED28-LEGACY',JSON.stringify({offeredFree:true,arrivedR1:true,cp:now().scores?.[1]?.cp}));
      return;
    }
    if(legacy)expect(tyrant.models[0].rules).not.toContain('Will of the Hive Mind');
    await expect(button).toHaveCount(0);
    await liveBlocked(a,live,{...seeded28Card('1-0'),discount:'1-0-0-0'},/в резерве|Скидка/i);
    await liveBlocked(a,live,{...seeded28Card('1-0'),discount:'tacticalLeader:1-0'},/в резерве|Скидка/i);
    await liveBlocked(a,live,reservesAct('1-0-0-0',21,12),/резерв|второго/i);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
    console.log('SEEDED28-COST',JSON.stringify({variant,free:false}));
  });
});

test('СТРАТ-16 Seeded Broods · Tactical Leader сохраняет скидку на Rapid Ingress',async({browser,baseURL})=>{
  const [lictor,,,tyrant]=await seeded28Profiles(true);
  expect(tyrant.models[0].rules?.some(x=>x.startsWith('Tactical Leader'))).toBe(true);
  expect(tyrant.models[0].rules).not.toContain('Will of the Hive Mind');
  const s=seed([tyrant,lictor],[profile('Контрольный часовой',['INFANTRY'])],[0,14,40],{
    round:2,phase:1,active:2,layout:reserveBoard,setup:reserveForms([0],[0]),
    pending:{type:'transition',reaction:1,approvals:[]},armyFactions:{1:'Tyranids'},
    rosterDetachments:{1:['Vanguard Onslaught']},scores:{1:cp(0),2:cp(0)},
  });
  s.models![0].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveBlocked(a,live,seeded28Card('1-0'),/в резерве/i);
    await a.getByRole('button',{name:/Winged Hive Tyrant.*1-0-0-0$/}).first().click();
    const select=a.getByLabel('Rapid Ingress');
    await expect(select.getByRole('option',{name:/0 CP.*Tactical Leader/})).toHaveCount(1);
    await select.selectOption({label:(await select.getByRole('option',{name:/0 CP.*Tactical Leader/}).textContent())!});
    const field=a.getByLabel('Игровое поле'), box=(await field.boundingBox())!;
    await field.click({position:{x:box.width*21/60,y:box.height*12/44}});
    await a.getByRole('button',{name:'Подтвердить выход из резерва',exact:true}).click();
    await expect.poll(()=>now().arrivals?.['1-0']?.method).toBe('reserve');
    expect(now().stratagemDiscountUses?.['1:Tactical Leader']).toBe(2);
    expect(now().scores?.[1]?.cp).toBe(0);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
    console.log('SEEDED28-CORE',JSON.stringify({rule:'Rapid Ingress',round:2,cp:0,discount:'Tactical Leader'}));
  });
});

for(const [unitName,gap,redirect,initialCP] of [
  ['Lictor',6,false,2],['Lictor',6.05,true,2],['Gargoyles',18,false,2],['Gargoyles',18.05,true,2],
  ['Lictor',6,true,2],['Gargoyles',18.05,false,0],
] as const)test('СТРАТ-17 Unseen Lurkers · '+[unitName,gap,redirect?'смена':'исходная',initialCP?'CP':'без CP'].join(' · '),async({browser,baseURL})=>{
  const lone=unitName==='Lictor', limit=lone?6:18;
  const [,replacement]=await seeded28Profiles();
  const [brood]=lone?await seeded28Profiles():await enrichGdcRoster([profile('Gargoyles',['TYRANIDS','INFANTRY','VANGUARD INVADER'],{
    count:10,footprint:{shape:'round',diameter:32},weapons:[{...shooter,name:'Fleshborer'}],
  })],true);
  expect(brood.models[0].keywords).toContain('VANGUARD INVADER');
  const guard=['ASTRA MILITARUM','INFANTRY','PLATOON','REGIMENT'];
  const mk=(name:string,count:number,names:string[])=>profile(name,guard,{count,footprint:{shape:'round',diameter:25},
    weapons:names.map(name=>({...shooter,name,range:['Chainsword','Close combat weapon'].includes(name)?null:24}))}).models[0];
  const [cadians]=await enrichGdcRoster([{name:'Cadian Shock Troops',models:[mk('Shock Trooper Sergeant',1,['Laspistol','Chainsword']),
    mk('Shock Trooper',9,['Lasgun','Close combat weapon'])]}],true);
  const weapon=cadians.models[1].weapons!.findIndex(w=>w.name.toLowerCase()==='lasgun');
  expect(cadians.models[1].weapons![weapon].range).toBe(24);
  const s=seed([cadians],[brood,replacement],[...Array(10).fill(16),...Array(lone?1:10).fill(22),22],{phase:2,round:2,
    rosterDetachments:{2:['Vanguard Onslaught']},armyFactions:{1:'Astra Militarum',2:'Tyranids'},scores:{1:cp(0),2:cp(initialCP)}});
  const src=s.models!.find(m=>m.id==='1-0-1-0')!;
  s.models!.slice(0,10).filter(m=>m!==src).forEach((m,i)=>m.position={x:14.8-Math.floor(i/5)*1.25,y:16.6+(i%5)*1.2});
  const t=s.models![10], r=s.models!.at(-1)!;
  const center=16+(src.width+t.width)/50.8+gap;
  t.position={x:center,y:19};
  s.models!.slice(11,-1).forEach((m,i)=>m.position={x:center+1.35+(i%2)*1.35,y:16.3+Math.floor(i/2)*1.35});
  r.position={x:22,y:25};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const card={type:'useRosterStratagem',rule:'Unseen Lurkers',units:['2-0']};
    const shot=(id:string)=>({type:'proposeShot',attacker:src.id,target:id,weapon});
    const control=b.getByRole('button',{name:new RegExp('^Unseen Lurkers · '+unitName+' · 1 CP')});
    await liveBlocked(b,live,card,/Unseen Lurkers/);
    await liveOK(a,live,shot(t.id));
    await liveBlocked(a,live,card,/Unseen Lurkers/);
    await liveBlocked(b,live,{...card,units:['2-1']},/Unseen Lurkers/);
    if(!initialCP){
      await expect(control).toHaveCount(0);
      await liveBlocked(b,live,card,/CP|Unseen Lurkers/);
    }else{
      await control.click();
      await expect.poll(()=>now().scores?.[2]?.cp).toBe(initialCP-1);
      expect(now().lastRangedAttackTurn?.['1-0']).toBeUndefined();
      if(gap>limit){
        expect(now().pending).toBeNull();
        await liveBlocked(a,live,shot(t.id),/Unseen Lurkers/);
      }else{
        expect(now().pending?.type).toBe('shot');
        await liveBlocked(b,live,card,/Unseen Lurkers/);
        if(redirect){
          await a.getByRole('button',{name:'Отменить предложение',exact:true}).click();
          await expect.poll(()=>now().pending).toBeNull();
          expect(now().scores?.[2]?.cp).toBe(initialCP-1);
        }
      }
    }
    const final=redirect?r:t;
    if(redirect)await liveOK(a,live,shot(final.id));
    await confirmAuditShotD(b);
    await expect.poll(()=>!!now().attackRollWindow||!!now().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    expect(now().shooting?.targets?.['1-0']).toEqual([redirect?'2-1':'2-0']);
    expect(now().lastShot!.dicePools![0].hit.rolls.length).toBeGreaterThan(0);
    for(const p of [a,b]){
      await expect(p.getByRole('dialog',{name:'Результат атаки'})).toBeVisible();
      const reply=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(reply.ok()).toBe(true);
      expect((await reply.json()).events.at(-1).after.shooting.targets['1-0']).toEqual([redirect?'2-1':'2-0']);
    }
    console.log('LURKERS-29',JSON.stringify({unitName,gap,redirect,paid:initialCP?1:0,newTarget:redirect?'Deathleaper':unitName,
      dice:now().lastShot!.dicePools![0].hit.rolls.length}));
  });
});

for(const mode of ['15 Shooting','14 Shooting','15 Fight','0 CP','ручной выбор','ручной Fight','карта до ручного','без карты'] as const)
test('СТРАТ-18 Swarming Masses · '+mode,async({browser,baseURL})=>{
  const melee=mode==='15 Fight'||mode==='ручной Fight', count=mode==='14 Shooting'?14:15, purchase=mode!=='0 CP'&&mode!=='без карты';
  const claws={...blade,name:'Chitinous claws and teeth'};
  const [gaunts]=await enrichGdcRoster([{name:'Termagants',models:[{...swarm23Gaunt(20,'Fleshborer'),
    footprint:{shape:'round',diameter:28.5},weapons:[{...shooter,name:'Fleshborer'},claws]}]}],true);
  const [foeTank]=await enrichGdcRoster([profile('Land Raider',['ADEPTUS ASTARTES','VEHICLE','TRANSPORT','FRAME'],{
    footprint:{shape:'hull',width:150,length:90},wounds:16
  })],true);
  const [pyro]= (await seeded28Profiles()).slice(2,3);
  const w=gaunts.models[0].weapons!;
  const weapon=w.findIndex(x=>x.name.toLowerCase()===(melee?'chitinous claws and teeth':'fleshborer'));
  expect(weapon).toBeGreaterThanOrEqual(0);
  expect(w[weapon].attacks).toBe(1);
  expect(gaunts.models[0].keywords).toContain('ENDLESS MULTITUDE');
  const s=seed([gaunts,pyro],[foeTank],[...Array(20).fill(20),12,melee?24.05:29],
    {phase:melee?4:2,round:2,scores:{1:cp(mode==='0 CP'?0:2),2:cp(0)},
      fightMovement:melee?{...fightSteps,phase:'2:1:4'}:undefined,armyFactions:{1:'Tyranids'},rosterDetachments:{1:['Unending Swarm']}});
  s.models!.slice(0,20).forEach((m,i)=>{
    if(i>=count){m.position=null;m.wounds=0;return;}
    m.position={x:20-Math.floor(i/5)*1.26,y:16.45+(i%5)*1.26};
  });
  const anchor=s.models![2], target=s.models!.at(-1)!;
  if(melee)target.position!.x=23.2;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const use={type:'useRosterStratagem',rule:'Swarming Masses',units:['1-0']};
    const btn=a.getByRole('button',{name:'Swarming Masses',exact:true});
    await liveBlocked(b,live,use,/Swarming Masses/);
    await liveBlocked(a,live,{...use,units:['1-1']},/Swarming Masses/);
    if(mode==='ручной выбор'||mode==='ручной Fight'){
      await liveOK(a,live,{type:'declareManualAttack',id:anchor.id,targets:['2-0'],...(melee?{melee:true}:{})});
      expect(read().manualAttack?.unit).toBe('1-0');
      if(process.env.QA_EXPECT_SWARM_LATE==='1'&&!melee){
        await liveOK(a,live,use);
        expect(read().scores?.[1]?.cp).toBe(1);
        expect(read().rosterStratagemEffects?.['Swarming Masses:1-0']).toBe('2:1:2');
        console.log('SWARM-30-LATE',JSON.stringify({allowed:true,paid:1}));
      }else{
        await liveBlocked(a,live,use,/Swarming Masses/);
        expect(read().scores?.[1]?.cp).toBe(2);
      }
      return;
    }
    if(mode==='0 CP'){
      await expect(btn).toHaveCount(0);
      await liveBlocked(a,live,use,/CP|Swarming Masses/);
    }
    if(purchase){
      await btn.click();
      await a.getByRole('dialog',{name:'Swarming Masses',exact:true}).getByRole('button',{name:'Termagants',exact:true}).click();
      await a.getByRole('dialog',{name:'Swarming Masses',exact:true}).getByRole('button',{name:/^Termagants · 1 CP$/}).click();
      await expect.poll(()=>read().scores?.[1]?.cp).toBe(1);
      await liveBlocked(a,live,use,/Swarming Masses/);
    }
    if(mode==='карта до ручного'){
      await liveOK(a,live,{type:'declareManualAttack',id:anchor.id,targets:['2-0']});
      expect(read().manualAttack?.unit).toBe('1-0');
      expect(read().rosterStratagemEffects?.['Swarming Masses:1-0']).toBe('2:1:2');
      return;
    }
    const additionalWeapons=s.models!.slice(0,5).filter(m=>m!==anchor && (!melee||(m.position!.y>17.5&&m.position!.y<21.7)))
      .map(m=>({attacker:m.id,weapon}));
    await liveOK(a,live,{type:'proposeShot',attacker:anchor.id,target:target.id,weapon,
      ...(melee?{mode:'melee'}:{}),additionalWeapons});
    if(!purchase)await liveBlocked(a,live,use,/Swarming Masses|CP/);
    await confirmAuditShotD(b);
    for(let i=0;i<22;i++){
      await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
      if(read().lastShot)break;
      const w=read().attackRollWindow!;
      await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:w.stage==='casualty'?{casualtyTarget:w.casualtyTargets![0]}:'pass'});
    }
    const pools=read().lastShot!.dicePools!;
    const rolls=pools.flatMap(p=>p.hit.rolls), extras=pools.reduce((n,p)=>n+(p.extraHits??0),0);
    expect(rolls).toContain(5); expect(rolls).toContain(6);
    expect(extras).toBe(purchase?rolls.filter(x=>x>=(count>=15?5:6)).length:0);
    expect(read().models?.filter(m=>m.id.startsWith('1-0-')&&m.wounds>0)).toHaveLength(count);
    await liveBlocked(a,live,use,/Swarming Masses|CP/);
    for(const seat of [a,b]){
      await expect(seat.getByRole('dialog',{name:'Результат атаки'})).toBeVisible();
      const rr=await seat.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      expect((await rr.json()).events.at(-1).after.lastShot.dicePools.reduce((n:number,p:{extraHits?:number})=>n+(p.extraHits??0),0)).toBe(extras);
    }
    console.log('SWARM-30',JSON.stringify({mode,count,purchase,rolls,extras}));
  });
});

for(const mode of ['покупка и граница','карта без Advance','обычный Advance','нет CP','чужой ход','другая фаза','уже двигался'] as const)
test('СТРАТ-19 Bounding Advance · '+mode,async({browser,baseURL})=>{
  const [gaunts]=await enrichGdcRoster([{name:'Termagants',models:[{...swarm23Gaunt(10,'Fleshborer'),
    footprint:{shape:'round',diameter:28.5},weapons:[{...shooter,name:'Fleshborer'},{...blade,name:'Chitinous claws and teeth'}]}]}],true);
  const [pyro]=(await seeded28Profiles()).slice(2,3);
  const [foe]=await seeded28Profiles();
  expect(gaunts.models[0].keywords).toContain('ENDLESS MULTITUDE');
  const M=gaunts.models[0].movement!;
  expect(M).toBe(6);
  const score=mode==='нет CP'?0:2;
  const s=seed([gaunts,pyro],[foe],[...Array(10).fill(10),10,50],{
    phase:mode==='другая фаза'?2:1,round:2,active:mode==='чужой ход'?2:1,
    armyFactions:{1:'Tyranids',2:'Tyranids'},scores:{1:cp(score),2:cp(0)},rosterDetachments:{1:['Unending Swarm']}});
  s.models!.slice(0,10).forEach((m,i)=>m.position={x:10+1.35*Math.floor(i/5),y:15+1.35*(i%5)});
  s.models![10].position={x:10,y:28};
  const models=s.models!.slice(0,10), id=models[0].id;
  const move=(distance:number,over=0)=>({type:'reformUnit',id,moves:models.map((m,i)=>({id:m.id,
    position:{x:m.position!.x+distance+(i===4?over:0),y:m.position!.y}}))});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const rule='Bounding Advance', key=rule+':1-0';
    const use={type:'useRosterStratagem',rule,units:['1-0']};
    const card=a.getByRole('button',{name:rule,exact:true});
    const dice=()=>read().diceStats?.[1]?.d6?.count??0;
    const fixed=mode==='покупка и граница';
    if(mode==='чужой ход'||mode==='другая фаза'||!score){
      await expect(card).toHaveCount(0);
      await liveBlocked(a,live,use,/Bounding Advance|CP/);
      expect(read().scores?.[1]?.cp).toBe(score);
      if(score)return;
    }
    if(mode==='уже двигался'){
      await liveOK(a,live,move(1));
      await expect(card).toHaveCount(0);
      await liveBlocked(a,live,use,/Bounding Advance/);
      expect(read().scores?.[1]?.cp).toBe(score);
      return;
    }
    if(fixed||mode==='карта без Advance'){
      await liveBlocked(b,live,use,/Bounding Advance/);
      await liveBlocked(a,live,{...use,units:['1-1']},/Bounding Advance/);
      await card.click();
      const menu=a.getByRole('dialog',{name:rule,exact:true});
      await menu.getByRole('button',{name:'Termagants',exact:true}).click();
      await menu.getByRole('button',{name:'Termagants · 1 CP',exact:true}).click();
      await expect.poll(()=>read().scores?.[1]?.cp).toBe(1);
      expect(read().rosterStratagemEffects?.[key]).toBe('2:1:1');
      await liveBlocked(a,live,use,/Bounding Advance/);
      if(!fixed){
        await liveBlocked(a,live,move(M,0.05),/лимит|дистанц|движен/i);
        await liveOK(a,live,move(M));
        expect(read().advances?.['1-0']).toBeUndefined();
        expect(dice()).toBe(0);
        console.log('BOUND-31',JSON.stringify({mode,models:10,base:M,allowance:0,d6:0,cp:read().scores?.[1]?.cp}));
        return;
      }
    }
    const before=dice();
    await a.locator('[data-board-model="'+id+'"]').click();
    await a.getByRole('button',{name:fixed?'Advance · +6″ · Bounding Advance':'Advance · D6',exact:true}).click();
    await expect.poll(()=>read().advances?.['1-0']?.roll).toBeGreaterThanOrEqual(1);
    const roll=read().advances!['1-0'].roll;
    expect(dice()-before).toBe(fixed?0:1);
    expect(!!read().advances!['1-0'].fixed).toBe(fixed);
    if(fixed){
      expect(roll).toBe(6);
      await liveBlocked(a,live,{type:'rerollAdvance',id},/Переброс Advance/i);
    }else if(score)await liveBlocked(a,live,use,/Bounding Advance/);
    await liveBlocked(a,live,move(M+roll,0.05),/лимит|дистанц|движен/i);
    await liveOK(a,live,move(M+roll));
    for(const m of models){
      expect(read().models!.find(n=>n.id===m.id)!.position!.x-m.position!.x).toBeCloseTo(M+roll,4);
    }
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+id+'"]')).toBeVisible();
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      const after=(await rr.json()).events.at(-1).after;
      expect(after.models.filter((m:{id:string})=>m.id.startsWith('1-0-')).map((m:{position:{x:number}})=>m.position.x))
        .toEqual(models.map(m=>m.position!.x+M+roll));
    }
    if(fixed){
      await advanceAuditPhase(a,b,live);
      expect(read().phase).toBe(2);
      await expect(card).toHaveCount(0);
      await liveBlocked(a,live,use,/Bounding Advance/);
      for(let i=0;i<12;i++){
        const snap=read();
        if(snap.active===1&&snap.round===3&&snap.phase===1)break;
        await advanceAuditPhase(a,b,live);
      }
      expect(read()).toMatchObject({round:3,active:1,phase:1});
      const nextDice=dice();
      await liveOK(a,live,{type:'rollAdvance',id});
      await expect.poll(()=>read().advanceRerollWindow).toBe('1-0');
      expect(read().advances!['1-0'].fixed).toBeUndefined();
      expect(dice()-nextDice).toBe(1);
    }
    console.log('BOUND-31',JSON.stringify({mode,models:10,base:M,allowance:roll,d6:fixed?0:1,nextRoundOrdinary:fixed}));
  });
});

for(const [alive,mode] of [[4,'без карты'],[5,'без карты'],[10,'без CP'],[5,'карта'],[10,'две цели'],[10,'вторая цель'],[20,'две активации']] as const)
test('СТРАТ-20 Preservation Imperative · '+[alive,mode].join(' · '),async({browser,baseURL})=>{
  const [dread]=await enrichGdcRoster([profile('Dreadnought',['ADEPTUS ASTARTES','VEHICLE','WALKER'],{
    footprint:{shape:'round',diameter:60},weapons:[
      ...['Heavy plasma cannon – Standard','Heavy plasma cannon – Supercharge','Missile launcher – Frag','Missile launcher – Krak'].map(name=>({...shooter,name})),
      {...blade,name:'Close combat weapon'}],
  })],true);
  const plasma=dread.models[0].weapons!.findIndex(w=>/heavy plasma cannon.*standard/i.test(w.name));
  const frag=dread.models[0].weapons!.findIndex(w=>/missile launcher.*frag/i.test(w.name));
  expect(dread.models[0].weapons![plasma]).toMatchObject({attacks:3});
  expect(dread.models[0].weapons![frag]).toMatchObject({attacks:4});
  for(const w of [plasma,frag])expect(dread.models[0].weapons![w].keywords.map(x=>x.toLowerCase())).toContain('blast 1');
  const [gaunts,other]=await enrichGdcRoster([alive===20?{name:'Termagants',models:[swarm23Gaunt(20,'Fleshborer')]}:swarm23Unit(false),
    swarm23Unit(false)],true);
  const [pyro]=(await seeded28Profiles()).slice(2,3);
  for(const u of [gaunts,other])expect(u.models[0].keywords).toContain('ENDLESS MULTITUDE');
  const original=alive===20?20:10;
  const cpStart=mode==='без CP'?0:2, dual=mode==='две цели'||mode==='вторая цель', repeated=mode==='две активации';
  const buy=dual||repeated||mode==='карта';
  const s=seed([dread,dread],[gaunts,other,pyro],[15,15,...Array(original+10).fill(26),35],
    {phase:2,round:2,scores:{1:cp(0),2:cp(cpStart)},armyFactions:{1:'Adeptus Astartes',2:'Tyranids'},rosterDetachments:{2:['Unending Swarm']}});
  s.models![0].position={x:15,y:17};s.models![1].position={x:15,y:24};
  s.models!.slice(2,2+original).forEach((m,i)=>{
    if(i>=alive){m.position=null;m.wounds=0;return;}
    m.position={x:25+1.35*Math.floor(i/5),y:13+1.35*(i%5)};
  });
  s.models!.slice(2+original,12+original).forEach((m,i)=>m.position={x:26+1.35*Math.floor(i/5),y:24+1.35*(i%5)});
  s.models!.at(-1)!.position={x:33,y:29};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const rule='Preservation Imperative', id='2-0';
    const use={type:'useRosterStratagem',rule,units:[id]};
    const numbered=(n:number)=>b.getByRole('button',{name:rule+' · Termagants №'+n+' · 1 CP',exact:true});
    const original=b.getByRole('button',{name:rule+' · Termagants · 1 CP',exact:true});
    const target=(unit:string)=>read().models!.find(m=>m.id.startsWith(unit+'-')&&m.position&&m.wounds>0)!.id;
    const attack=(source:string,weapon=plasma)=>({type:'proposeShot',attacker:source,target:target(id),weapon});
    const assertCounts=async(seq:number,expected:number[])=>{
      await confirmAuditShotD(b);
      await finishAllocationsU(a,b,live,seq);
      expect(read().lastShot!.dicePools!.map(p=>p.attackCounts[0])).toEqual(expected);
      for(const p of [a,b]){
        await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
        const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
        expect(rr.ok()).toBe(true);
        expect((await rr.json()).events.at(-1).after.lastShot.dicePools.map((p:{attackCounts:number[]})=>p.attackCounts[0])).toEqual(expected);
      }
      await clearAttackResults(a,b);
      for(let i=0;i<8&&read().proximityMove;i++){
        const move=read().proximityMove!;
        await liveOK(move.owner===1?a:b,live,{type:'skipProximityMove',unit:move.options[0].unit});
      }
      expect(read().proximityMove).toBeUndefined();
    };
    await liveBlocked(b,live,use,/Preservation Imperative/);
    const src='1-0-0-0';
    await liveOK(a,live,{...attack(src),...(dual?{additionalWeapons:[{attacker:src,target:target('2-1'),weapon:frag}]}:{})});
    await liveBlocked(a,live,use,/Preservation Imperative/);
    await liveBlocked(b,live,{...use,units:['2-2']},/Preservation Imperative/);
    if(!dual)await liveBlocked(b,live,{...use,units:['2-1']},/Preservation Imperative/);
    if(buy){
      if(dual&&process.env.QA_OLD_PRESERVATION_LABELS==='1'){
        await expect(original).toHaveCount(2);
        expect(await original.allTextContents()).toEqual([rule+' · Termagants · 1 CP',rule+' · Termagants · 1 CP']);
        console.log('PRESERVE32-AMBIGUITY',JSON.stringify({count:2,label:rule+' · Termagants · 1 CP'}));
        return;
      }
      await expect(original).toHaveCount(0);
      if(dual)for(const n of [1,2]){
        await expect(numbered(n)).toHaveCount(1);
        for(const p of [a,b])await expect(p.getByLabel('Участники атаки')).toContainText('Termagants №'+n+' · моделей: 10');
      }
      await numbered(mode==='вторая цель'?2:1).click();
      await expect.poll(()=>read().scores?.[2]?.cp).toBe(1);
      expect(read().rosterStratagemEffects?.[rule+(mode==='вторая цель'?':2-1':':2-0')]).toBe('2:1:2');
      await liveBlocked(b,live,use,/Preservation Imperative/);
    }else if(!cpStart){
      await expect(numbered(1)).toHaveCount(0);
      await liveBlocked(b,live,use,/CP|Preservation Imperative/);
    }
    const first=dual?(mode==='вторая цель'?[5,4]:[3,6]):[3+(buy?0:Math.floor(alive/5))];
    await assertCounts(1,first);
    if(!buy)await liveBlocked(b,live,use,/Preservation Imperative/);
    if(repeated){
      expect(read().models!.filter(m=>m.id.startsWith('2-0-')&&m.wounds>0).length).toBeGreaterThanOrEqual(17);
      await liveOK(a,live,attack('1-1-0-0'));
      await liveBlocked(b,live,use,/Preservation Imperative/);
      await assertCounts(2,[3]);
      for(let i=0;i<12;i++){
        if(read().phase===2&&read().round===3&&read().active===1)break;
        if(read().phase===2&&read().active===2){
          await a.getByRole('button',{name:'Пропустить · Smokescreen',exact:true}).click();
          await expect.poll(()=>read().smokescreenClosed).toBe('2:2:2');
        }
        await advanceAuditPhase(a,b,live);
      }
      expect(read()).toMatchObject({phase:2,round:3,active:1});
      const size=read().models!.filter(m=>m.id.startsWith('2-0-')&&m.wounds>0).length;
      await liveOK(a,live,attack('1-0-0-0'));
      await assertCounts(3,[3+Math.floor(size/5)]);
      console.log('PRESERVE32-EXPIRY',JSON.stringify({remaining:size,afterExpiry:3+Math.floor(size/5)}));
    }
    console.log('PRESERVE32',JSON.stringify({alive,mode,bought:buy,first}));
  });
});

for(const mode of ['Shooting выбор','Shooting без CP','Shooting вторая активация','Fight свой ход','Fight ход противника'] as const)
test('СТРАТ-21 Teeming Masses · '+mode,async({browser,baseURL})=>{
  const fight=mode.startsWith('Fight'), mine=mode.endsWith('свой ход');
  const guard=['ASTRA MILITARUM','INFANTRY','PLATOON','REGIMENT'];
  const soldier=(name:string,count:number,names:string[])=>profile(name,guard,{count,footprint:{shape:'round',diameter:25},
    weapons:names.map(name=>({...shooter,name,range:['Chainsword','Close combat weapon'].includes(name)?null:24}))}).models[0];
  const [cad]=await enrichGdcRoster([{name:'Cadian Shock Troops',models:[soldier('Shock Trooper Sergeant',1,['Laspistol','Chainsword']),
    soldier('Shock Trooper',9,['Lasgun','Close combat weapon'])]}],true);
  const weapon=cad.models[1].weapons!.findIndex(w=>w.name.toLowerCase()===(fight?'close combat weapon':'lasgun'));
  expect(cad.models[1].weapons![weapon].hit).toBe(4);
  const gaunt=swarm23Unit();
  gaunt.models[0].weapons!.push({...blade,name:'Chitinous claws and teeth'});
  const [g,other]=await enrichGdcRoster([gaunt,swarm23Unit()],true);
  const [pyro]=(await seeded28Profiles()).slice(2,3);
  expect(g.models[0].keywords).toContain('ENDLESS MULTITUDE');
  const cpStart=mode==='Shooting без CP'?0:2, dual=mode==='Shooting выбор', second=mode==='Shooting вторая активация';
  const s=seed([cad,cad],[g,other,pyro],[...Array(20).fill(15),...Array(20).fill(26),35],{
    phase:fight?4:2,round:2,active:mine?2:1,
    ...(fight?{fightMovement:{...fightSteps,phase:'2:'+(mine?'2':'1')+':4'}}:{}),
    ...(fight&&!mine?{charges:{'1-0':{phase:'2:1:3',dice:[3,3],moved:true,successful:true,target:'2-0'}}}:{}),
    scores:{1:cp(0),2:cp(cpStart)},armyFactions:{1:'Astra Militarum',2:'Tyranids'},rosterDetachments:{2:['Unending Swarm']}});
  s.models!.slice(0,10).forEach((m,i)=>m.position={x:(fight?20:15)-1.25*Math.floor(i/5),y:17.75+1.25*(i%5)});
  s.models!.slice(10,20).forEach((m,i)=>m.position={x:15-1.25*Math.floor(i/5),y:25+1.25*(i%5)});
  s.models!.slice(20,30).forEach((m,i)=>m.position={x:(fight?21.8:26)+1.35*Math.floor(i/5),y:16.4+1.35*(i%5)});
  s.models!.slice(30,40).forEach((m,i)=>m.position={x:26+1.35*Math.floor(i/5),y:25+1.35*(i%5)});
  s.models!.at(-1)!.position={x:33,y:30};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const rule='Teeming Masses',use={type:'useRosterStratagem',rule,units:['2-0']};
    const target=(id:string)=>read().models!.find(m=>m.id.startsWith(id+'-')&&m.position&&m.wounds>0)!.id;
    if(mine){
      const claws=g.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='chitinous claws and teeth');
      expect(claws).toBeGreaterThanOrEqual(0);
      await liveOK(b,live,{...auditShotW(claws,'1-0-1-0','2-0-0-2'),mode:'melee'});
      await confirmAuditShotD(a);
      await finishAllocationsU(a,b,live);
      expect(read().fighting?.used).toContain('2-0');
      await clearAttackResults(a,b);
    }
    const src=['1-0-1-0','1-0-1-1'].find(id=>read().models!.some(m=>m.id===id&&m.position&&m.wounds>0))!, tar=target('2-0');
    const shot={...auditShotW(weapon,tar,src),...(fight?{mode:'melee'}:{}),
      ...(dual?{additionalWeapons:[{attacker:'1-0-1-1',target:target('2-1'),weapon}]}:{})};
    const button=(n:number)=>b.getByRole('button',{name:rule+' · Termagants №'+n+' · 1 CP',exact:true});
    await liveBlocked(b,live,use,/Teeming Masses/);
    await liveOK(a,live,shot);
    await liveBlocked(a,live,use,/Teeming Masses/);
    await liveBlocked(b,live,{...use,units:['2-2']},/Teeming Masses/);
    if(!dual)await liveBlocked(b,live,{...use,units:['2-1']},/Teeming Masses/);
    if(cpStart){
      if(dual)await expect(button(2)).toBeVisible();
      await button(1).click();
      await expect.poll(()=>read().scores?.[2]?.cp).toBe(1);
      await liveBlocked(b,live,{...use,units:[dual?'2-1':'2-0']},/Teeming Masses/);
    }else{
      await expect(button(1)).toHaveCount(0);
      await liveBlocked(b,live,use,/Teeming Masses|CP/);
    }
    const result=async(seq:number,thresholds:number[])=>{
      await confirmAuditShotD(b);
      await finishAllocationsU(a,b,live,seq);
      const pools=read().lastShot!.dicePools!;
      expect(pools.map(p=>p.hit.threshold)).toEqual(thresholds);
      for(const p of pools){
        expect(p.hit.rolls.length).toBeGreaterThan(0);
        expect(p.hit.successes).toEqual(p.hit.rolls.map(d=>d>=p.hit.threshold!));
      }
      for(const p of [a,b]){
        await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
        const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
        expect(rr.ok()).toBeTruthy();
        expect((await rr.json()).events.at(-1).after.lastShot.dicePools.map((d:{hit:{threshold:number}})=>d.hit.threshold)).toEqual(thresholds);
      }
      await clearAttackResults(a,b);
      for(let i=0;i<8&&read().proximityMove;i++){
        const move=read().proximityMove!;
        await liveOK(move.owner===1?a:b,live,{type:'skipProximityMove',unit:move.options[0].unit});
      }
      expect(read().proximityMove).toBeUndefined();
    };
    const first=dual?[5,4]:[cpStart?5:4];
    await result(mine?2:1,first);
    if(second){
      await liveOK(a,live,auditShotW(weapon,target('2-0'),'1-1-1-0'));
      await liveBlocked(b,live,use,/Teeming Masses/);
      await result(2,[5]);
      for(let i=0;i<12;i++){
        if(read().phase===2&&read().active===1&&read().round===3)break;
        await advanceAuditPhase(a,b,live);
      }
      expect(read()).toMatchObject({phase:2,active:1,round:3});
      await liveOK(a,live,auditShotW(weapon,target('2-0'),src));
      await result(3,[4]);
    }
    console.log('TEEM33',JSON.stringify({mode,first,second:second?5:undefined,next:second?4:undefined}));
  });
});

for(const mode of ['восстановление и выход','мало CP','просрочено другим залпом','повтор после второго уничтожения'] as const)
test('СТРАТ-22 Unending Waves · '+mode,async({browser,baseURL})=>{
  test.skip(process.env.QA_DICE_MODE!=='gsc-ambush','Изолированные кубы для подтверждения гибели последней модели');
  test.setTimeout(65000);
  const guard=['ASTRA MILITARUM','INFANTRY','PLATOON','REGIMENT'];
  const soldier=(name:string,count:number,arms:string[])=>profile(name,guard,{count,weapons:arms.map(name=>({...shooter,name}))}).models[0];
  const [cad]=await enrichGdcRoster([{name:'Cadian Shock Troops',models:[soldier('Shock Trooper Sergeant',1,['Laspistol','Chainsword']),
    soldier('Shock Trooper',9,['Lasgun','Close combat weapon'])]}],true);
  const gun=cad.models[1].weapons!.findIndex(w=>w.name.toLowerCase()==='lasgun');
  expect(cad.models[1].weapons![gun].hit).toBe(4);
  const [gaunts,other]=await enrichGdcRoster([swarm23Unit(true),swarm23Unit()],true);
  expect(gaunts.models.map(m=>m.count)).toEqual([9,1]);
  expect(gaunts.models.every(m=>m.keywords.includes('ENDLESS MULTITUDE'))).toBe(true);
  const low=mode==='мало CP', arrive=mode==='восстановление и выход', stale=mode==='просрочено другим залпом';
  const startCP=low?1:4;
  const s=seed([gaunts,other],[cad,cad],[...Array(20).fill(20),...Array(20).fill(26)],{
    phase:2,round:2,active:2,armyFactions:{1:'Tyranids',2:'Astra Militarum'},
    rosterDetachments:{1:['Unending Swarm']},scores:{1:cp(startCP),2:cp(0)},layout:reserveBoard,setup:reserveForms([]),
  });
  const members=(n:Snapshot,id:string)=>n.models!.filter(m=>m.id.startsWith(id+'-'));
  for(const [id,x,y] of [['1-0',20,16],['1-1',20,25],['2-0',26,16],['2-1',26,25]] as const)
    members(s,id).forEach((m,i)=>{
      m.position={x:x+1.35*Math.floor(i/5),y:y+1.35*(i%5)};
      if(id.startsWith('1-')&&!(arrive&&id==='1-1')&&i!==(id==='1-0'?9:0)){m.wounds=0;m.position=null;}
    });
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot, use=(unit:string)=>({type:'useUnendingWaves',unit});
    const prompt=a.getByRole('dialog',{name:'Unending Waves',exact:true});
    const select=prompt.getByRole('button',{name:'Termagants · 2 CP',exact:true});
    const last=(id:string)=>members(now(),id).find(m=>m.wounds>0)!.id;
    await expect(prompt).toHaveCount(0);
    await liveBlocked(a,live,use('1-0'),/Unending Waves/);
    const kill=async(which:0|1,seq:number)=>{
      const victim=last('1-'+which);
      await liveOK(b,live,auditShotW(gun,victim,'2-'+which+'-1-0'));
      if(seq===2)await liveOK(a,live,{type:'approve'});
      else await confirmAuditShotD(a);
      await expect.poll(()=>!!now().attackRollWindow||!!now().lastShot).toBe(true);
      await finishAllocationsU(a,b,live,seq);
      expect(members(now(),'1-'+which).every(m=>m.wounds===0)).toBe(true);
      await clearAttackResults(a,b);
    };
    await kill(0,1);
    await liveBlocked(a,live,use('1-1'),/Unending Waves/);
    await liveBlocked(b,live,use('1-0'),/Unending Waves/);
    if(low){await expect(prompt).toHaveCount(0); await liveBlocked(a,live,use('1-0'),/Unending Waves/);}
    else if(stale){
      await expect(select).toBeVisible();
      const collapse=prompt.getByRole('button',{name:'Свернуть',exact:true});
      if(await collapse.isVisible())await collapse.click();
      await kill(1,2);
      await liveBlocked(a,live,use('1-0'),/Unending Waves/);
    }else{
      await select.click();
      await expect.poll(()=>now().scores?.[1]?.cp).toBe(2);
      const newMembers=members(now(),'1-2');
      expect(newMembers).toHaveLength(10);
      expect(newMembers.every(m=>m.wounds===1&&m.position===null)).toBe(true);
      expect(now().armies?.[1]?.[2].models).toEqual(now().armies?.[1]?.[0].models);
      expect(now().armies?.[1]?.[2].models[1].weapons?.some(w=>w.name.toLowerCase()==='strangleweb')).toBe(true);
      expect(now().setup?.formations?.[1]?.reserves).toContain(2);
      expect(members(now(),'1-0').every(m=>m.wounds===0)).toBe(true);
      for(const p of [a,b]){
        const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
        expect(replay.ok()).toBe(true);
        const event=(await replay.json()).events.at(-1);
        expect(event.after.setup.formations[1].reserves).toContain(2);
        expect(event.after.scores[1].cp).toBe(2);
      }
      if(arrive){
        for(let i=0;i<10&&!(now().phase===1&&now().active===1);i++)await advanceAuditPhase(a,b,live);
        expect(now()).toMatchObject({active:1,phase:1,round:3});
        const coords=(x:number,y:number)=>({type:'arriveUnit',id:newMembers[0].id,
          placements:newMembers.map((m,i)=>({id:m.id,position:{x:x+1.35*Math.floor(i/5),y:y+1.35*(i%5)}}))});
        await liveBlocked(a,live,coords(18,29),/6″ от края/i);
        await liveOK(a,live,coords(2,28));
        expect(now().arrivals?.['1-2']?.method).toBe('reserve');
        expect(members(now(),'1-2').filter(m=>m.position)).toHaveLength(10);
        await expect(b.locator('[data-board-model="'+newMembers.at(-1)!.id+'"]')).toBeVisible();
      }else{
        await kill(1,2);
        expect(now().scores?.[1]?.cp).toBe(2);
        await expect(prompt).toHaveCount(0);
        await liveBlocked(a,live,use('1-1'),/Unending Waves/);
      }
    }
    console.log('WAVE34',JSON.stringify({mode,cp:now().scores?.[1]?.cp,round:now().round,army:now().armies?.[1]?.length,
      casualty:now().manualStratagemCasualties?.models.map(m=>m.id),arrival:now().arrivals?.['1-2']?.method??null}));
  });
});

for(const mode of ['равный OC в конце','перехват в конце','пустая закреплена','пустая без карты','нет CP','соперник уже держит'] as const)
test('СТРАТ-23 Tyrannoformed · '+mode,async({browser,baseURL})=>{
  const empty=mode.startsWith('пустая'), low=mode==='нет CP', hostile=mode==='соперник уже держит';
  const tie=mode==='равный OC в конце', paid=!low&&!hostile&&mode!=='пустая без карты';
  const raw=profile('Psychophage',['TYRANIDS','MONSTER','HARVESTER'],{footprint:{shape:'oval',width:120,length:92}});
  const [psych,lictor]=await enrichGdcRoster([raw,profile('Lictor',['TYRANIDS','INFANTRY'],{footprint:{shape:'round',diameter:50}})],true);
  expect(psych.models[0]).toMatchObject({oc:3,movement:12,wounds:10});
  expect(psych.models[0].keywords).toContain('HARVESTER');
  expect(lictor.models[0].oc).toBe(1);
  const objective={name:'Маяк 35',marker:{x:30,y:19}};
  const sub={...plain,objectives:[objective,{name:'Пустой дальний',marker:{x:43,y:32}}]};
  const s=seed([psych,lictor],[psych,lictor],[26.7,43,hostile?33.9:40,31],{
    phase:0,round:2,active:empty?1:2,scores:{1:cp(low?0:2),2:cp(0)},layout:sub,
    armyFactions:{1:'Tyranids',2:'Tyranids'},rosterDetachments:{1:['Assimilation Swarm']},
  });
  s.models![1].position!.y=32;
  s.models![2].position!.y=17;
  s.models![3].position!.y=empty?31:22;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot, actual=()=>objectiveControlForState(now(),false)[0];
    const oc=(x:number,y:number)=>expect(actual().oc).toEqual({1:x,2:y});
    const use=(unit='1-0',index=0)=>({type:'useTyrannoformed',unit,objective:index});
    const card=a.getByRole('button',{name:'Tyrannoformed · 1 CP',exact:true});
    const move=(id:string,x:number,y:number)=>({type:'reformUnit',id,moves:[{id,position:{x,y}}]});
    oc(3,empty?0:hostile?4:1);
    if(hostile||low){
      await expect(card).toHaveCount(0);
      await liveBlocked(a,live,use(),/Tyrannoformed/);
      return;
    }
    await liveBlocked(a,live,use('1-1',1),/Tyrannoformed/);
    await liveBlocked(a,live,use('1-0',1),/Tyrannoformed/);
    await liveBlocked(b,live,use(),/Tyrannoformed/);
    if(paid){
      await card.click();
      await a.getByRole('dialog',{name:'Tyrannoformed',exact:true}).getByRole('button',{name:'Psychophage · Маяк 35 · 1 CP',exact:true}).click();
      await expect.poll(()=>now().scores?.[1]?.cp).toBe(1);
      expect(now().objectiveState?.[0]).toMatchObject({controller:1,secured:1});
      await liveBlocked(a,live,use(),/Tyrannoformed/);
    }
    await advanceAuditPhase(a,b,live);
    expect(now().phase).toBe(1);
    await liveBlocked(a,live,use(),/Tyrannoformed/);
    if(empty){
      await liveOK(a,live,move('1-0-0-0',21,18));
      oc(0,0);
    }else{
      await liveOK(b,live,move('2-0-0-0',32.9,16.7));
      oc(3,4);
      expect(now().objectiveState?.[0]).toMatchObject({controller:1,secured:1});
      for(const p of [a,b])await expect(p.getByRole('img',{name:/^Маяк 35 .*Закреплена: Игрок 1/})).toBeVisible();
      if(tie){await liveOK(b,live,move('2-1-0-0',32,28));oc(3,3);}
    }
    await advanceAuditPhase(a,b,live);
    expect(now().phase).toBe(2);
    const owner=empty?(paid?1:null):tie?1:2;
    expect(now().objectiveState?.[0].controller).toBe(owner);
    expect(now().objectiveState?.[0].secured).toBe(paid&&(empty||tie)?1:undefined);
    expect(now().objectiveState?.[1].secured).toBeUndefined();
    for(const p of [a,b]){
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      expect((await rr.json()).events.at(-1).after.objectiveState[0].controller).toBe(owner);
    }
    console.log('TYR35',JSON.stringify({mode,paid,oc:actual().oc,owner,secured:now().objectiveState?.[0].secured??null}));
  });
});

test('СТРАТ-23 Tyrannoformed · Harvester с OC 0 при поддержке',async({browser,baseURL})=>{
  const [ripper,lictor]=await enrichGdcRoster([
    profile('Ripper Swarms',['TYRANIDS','SWARM','HARVESTER'],{footprint:{shape:'round',diameter:40}}),
    profile('Lictor',['TYRANIDS','INFANTRY'],{footprint:{shape:'round',diameter:50}})
  ],true);
  const s=seed([ripper,lictor],[lictor],[27,32,47],{
    ...assimilation09,round:2,phase:0,scores:{1:cp(1),2:cp(0)},
    layout:{...plain,objectives:[{name:'Маяк поддержки',marker:{x:30,y:19}}]},
  });
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const current=objectiveControlForState(now(),false)[0];
    expect(current.oc).toEqual({1:1,2:0});
    expect(current.contributing).toEqual(['1-1-0-0']);
    expect(now().models![0].oc).toBe(0);
    await a.getByRole('button',{name:'Tyrannoformed · 1 CP',exact:true}).click();
    await a.getByRole('dialog',{name:'Tyrannoformed',exact:true}).getByRole('button',{name:'Ripper Swarms · Маяк поддержки · 1 CP',exact:true}).click();
    await expect.poll(()=>now().scores?.[1]?.cp).toBe(0);
    expect(now().objectiveState?.[0]).toMatchObject({controller:1,secured:1});
    await expect(b.getByRole('img',{name:/^Маяк поддержки .*Закреплена: Игрок 1/})).toBeVisible();
    console.log('TYR35',JSON.stringify({mode:'OC 0',contributing:current.contributing,owner:now().objectiveState?.[0].controller}));
  });
});

for(const mode of ['видимый лидер','скрытый лидер','нет CP','уже атаковал','чужой ход'] as const)
test('СТРАТ-24 Assassin Beasts · '+mode,async({browser,baseURL})=>{
  test.skip(process.env.QA_DICE_MODE!=='gsc-ambush','Изолированный результат попаданий, ранений и спасбросков');
  const [gen,psy]=await enrichGdcRoster([profile('Genestealers',['TYRANIDS','INFANTRY','VANGUARD INVADER'],{count:5,wounds:2,toughness:4,save:5,oc:1,footprint:{shape:'round',diameter:32},
    weapons:[{...blade,name:'Genestealer claws and talons',attacks:4,hit:2,strength:6,ap:-2}]}),profile('Psychophage',['TYRANIDS','MONSTER','HARVESTER'])],true);
  const sisters=['ADEPTA SORORITAS','INFANTRY'];
  const soldier=(name:string,count:number,names:string[])=>profile(name,sisters,{count,wounds:1,toughness:3,save:3,oc:2,footprint:{shape:'round',diameter:32},
    weapons:names.map(name=>({...blade,name}))}).models[0];
  const [bss,canon]=await enrichGdcRoster([{name:'Battle Sisters Squad',models:[soldier('Sister Superior',1,['Bolt pistol','Boltgun','Close combat weapon']),
    soldier('Battle Sister',9,['Bolt pistol','Boltgun','Close combat weapon'])]},{
    ...profile('Canoness',[...sisters,'CHARACTER'],{wounds:4,toughness:3,save:3,oc:1,footprint:{shape:'round',diameter:32},rules:['Leader','Invulnerable save 4+'],weapons:[{...blade,name:'Bolt pistol'},{...blade,name:'Hallowed chainsword'}]}),attachedTo:0,
  }],true);
  const w=gen.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='genestealer claws and talons');
  expect(gen.models[0].weapons![w]).toMatchObject({hit:2,attacks:4,strength:6,ap:-2});
  expect(gen.models[0].weapons![w].keywords).not.toContain('Precision');
  const hidden=mode==='скрытый лидер', late=mode==='уже атаковал', enemy=mode==='чужой ход', buy=!late&&mode!=='нет CP';
  const phase='2:'+(enemy?'2':'1')+':4';
  const s=seed([gen,psy],[bss,{...canon,attachedTo:0}],[...Array(5).fill(20),12,...Array(10).fill(22.6),24.9],{
    phase:4,active:enemy?2:1,round:2,fightMovement:{...fightSteps,phase},
    ...(enemy?{fighting:{phase,eligible:['1-0','2-0'],used:['2-0']}}:{}),
    ...(late?{fighting:{phase,eligible:['1-0','2-0'],used:['1-0']}}:{}),
    scores:{1:cp(mode==='нет CP'?0:enemy?1:2),2:cp(0)},
    rosterDetachments:{1:['Vanguard Onslaught']},armyFactions:{1:'Tyranids',2:'Adepta Sororitas'},
    ...(hidden?{layout:{...plain,terrain:[{name:'Сплошная перегородка',category:'dense',height:6,
      polygon:rect(23.25,16.1,.15,3.8),platforms:[]}]}}:{}),
  });
  s.models!.slice(0,5).forEach((m,i)=>{m.position!.y=17.7+1.35*i;});
  const foes=s.models!.filter(m=>m.owner===2), hero=foes.find(m=>m.name==='Canoness')!;
  for(const [i,m] of foes.filter(m=>m!==hero).entries())m.position={x:22.1+1.35*Math.floor(i/5),y:17.7+1.35*(i%5)};
  hero.position={x:hidden?25.2:24.85,y:hidden?17.1:21.2};
  expect(hero.id).toBeTruthy();
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot, rule='Assassin Beasts', use=(unit='1-0')=>({type:'useRosterStratagem',rule,units:[unit]});
    const btn=a.getByRole('button',{name:rule,exact:true});
    await liveBlocked(b,live,use(),/Assassin Beasts/);
    await liveBlocked(a,live,use('1-1'),/Assassin Beasts/);
    if(buy){
      await btn.click();
      const d=a.getByRole('dialog',{name:rule,exact:true});
      await d.getByRole('button',{name:'Genestealers',exact:true}).click();
      await d.getByRole('button',{name:'Genestealers · 1 CP',exact:true}).click();
      await expect.poll(()=>now().scores?.[1]?.cp).toBe(enemy?0:1);
      await liveBlocked(a,live,use(),/Assassin Beasts/);
    }else{
      await expect(btn).toHaveCount(0);
      await liveBlocked(a,live,use(),/Assassin Beasts|CP/);
      if(late)return;
    }
    const [m1,m2]=now().models!.slice(0,2);
    const target=foes[0].id;
    await liveOK(a,live,{type:'proposeShot',mode:'melee',attacker:m1.id,target,weapon:w,allocatePrecision:true,
      additionalWeapons:[{attacker:m2.id,weapon:w}]});
    await confirmAuditShotD(b);
    await expect.poll(()=>!!now().attackRollWindow||!!now().lastShot).toBe(true);
    if(buy&&!hidden){
      expect(now().attackRollWindow?.precisionTargets).toEqual([hero.id]);
      const before=live.current().version;
      await a.getByRole('button',{name:/^Canoness.*видимая модель/}).click();
      await expect.poll(()=>live.current().version).toBeGreaterThan(before);
    }else expect(now().attackRollWindow?.precisionTargets??[]).not.toContain(hero.id);
    await finishAllocationsU(a,b,live);
    const pool=now().lastShot!.dicePools![0];
    const alive=now().models!.find(m=>m.id===hero.id)!.wounds;
    const expected=buy&&!hidden;
    expect(pool.hit.rolls.length).toBe(8);
    expect(alive).toBe(expected?0:4);
    expect(now().lastShot!.losses.some(m=>m.id===hero.id)).toBe(expected);
    for(const p of [a,b]){
      await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      expect((await rr.json()).events.at(-1).after.models.find((m:{id:string})=>m.id===hero.id).wounds).toBe(alive);
    }
    console.log('ASSASSIN36',JSON.stringify({mode,buy,enemy,canoness:alive,dice:pool.hit.rolls.length,loss:now().lastShot!.losses.map(m=>m.id)}));
  });
});

for(const scenario of ['точно 12″ и повтор','12,05″','0 CP','успешный тест','пропуск','не Synapse','чужой детачмент','за стеной'] as const)
test('ФРАКЦИЯ-37 The Smothering Shadow · '+scenario,async({browser,baseURL})=>{
  test.skip(process.env.QA_DICE_MODE!=='smothering-faces','Изолированные кубы Battle-shock и шесть граней стратагемы');
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {baseDistance}=await import("@techlab/protocol");
  const {visibleToShooter}=await import("../packages/protocol/sight.ts");
  const imported=async(name:string,weapon:string)=>(await prepareRoster({armyData:{card:{name,models:{models:{
    bearer:{name,number:1,weapons:[{name:weapon,number:1}]},
  }}}}}))[0];
  const [source,knight]=await Promise.all([
    scenario==='не Synapse'?imported('Lictor','Lictor claws and talons'):imported('Hive Tyrant','Monstrous bonesword and lash whip'),
    imported('Knight Destrier','Frag bombard'),
  ]);
  expect(source.models[0].keywords?.includes('SYNAPSE')).toBe(scenario!=='не Synapse');
  expect(knight.models[0]).toMatchObject({leadership:6,wounds:18});
  const repeat=scenario==='точно 12″ и повтор', paid=repeat||scenario==='за стеной';
  const points=scenario==='0 CP'?0:2;
  const s=seed([source],repeat?[knight,knight]:[knight],repeat?[16,33,33]:[16,33],{
    phase:0,active:2,round:2,scores:{1:cp(points),2:cp(1)},
    armyFactions:{1:'Tyranids',2:'Imperial Knights'},rosterDetachments:{1:[scenario==='чужой детачмент'?'Invasion Fleet':'Synaptic Nexus']},
    ...(scenario==='за стеной'?{layout:wall17(8)}:{}),
  });
  const [own,first,second]=s.models!;
  for(const [i,m] of s.models!.slice(1).entries()){
    m.wounds=8;
    if(i)m.position!.y=26;
    const gap=scenario==='12,05″'?12.05:12;
    let lo=17,hi=46;
    for(let k=0;k<50;k++){
      m.position!.x=(lo+hi)/2;
      if(baseDistance(own,m)<gap)lo=m.position!.x;else hi=m.position!.x;
    }
    expect(baseDistance(own,m)).toBeCloseTo(gap,6);
  }
  if(scenario==='за стеной')expect(visibleToShooter(s,own,first)).toBe(false);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const hp=(id:string)=>read().models!.find(m=>m.id===id)!.wounds;
    const act=(target='2-0')=>({type:'useSmotheringShadow',unit:'1-0',target});
    const smother=a.getByRole('dialog',{name:'The Smothering Shadow',exact:true});
    const roll=b.getByRole('dialog',{name:'Проверка Battle-shock',exact:true});
    await liveBlocked(a,live,act(),/только что провалил Battle-shock/);
    await liveOK(b,live,{type:'request'});
    const resolve=async(id:string,passed=false,seq=1)=>{
      if(passed)await liveOK(b,live,{type:'rollBattleShock',id,dice:[6,6]});
      else await roll.getByRole('button',{name:'Бросить 2D6',exact:true}).first().click();
      await expect.poll(()=>read().battleShockResults?.at(-1)?.sequence).toBe(seq);
      expect(read().battleShockResults!.at(-1)).toMatchObject({unit:id.slice(0,3),dice:passed?[6,6]:[2,2],passed,leadership:6});
    };
    await resolve(first.id,scenario==='успешный тест');
    if(!paid&&scenario!=='пропуск'){
      await expect(smother).toHaveCount(0);
      await liveBlocked(a,live,act(),/только что провалил Battle-shock/);
      expect(hp(first.id)).toBe(8);
      expect(read().scores?.[1]?.cp).toBe(points);
      console.log('SHADOW37',JSON.stringify({scenario,result:read().battleShockResults?.at(-1),hp:hp(first.id),cp:points}));
      return;
    }
    const button=smother.getByRole('button',{name:'Hive Tyrant → Knight Destrier · 1 CP',exact:true});
    // The opponent's battle-shock result may overlay the optional reaction; close it in both seats.
    for(const seat of [a,b]){
      const result=seat.getByRole('dialog',{name:'Результат Battle-shock',exact:true});
      if(await result.isVisible()){
        const close=result.getByRole('button',{name:/^(Понятно|Закрыть|Продолжить)$/});
        if(await close.isVisible())await close.click();
      }
    }
    await expect(button).toBeVisible();
    await liveBlocked(b,live,act(),/только что провалил Battle-shock/);
    if(scenario==='пропуск'){
      await smother.getByRole('button',{name:'Пропустить',exact:true}).click();
      await expect(smother).toHaveCount(0);
      await liveBlocked(a,live,act(),/только что провалил Battle-shock/);
      expect(hp(first.id)).toBe(8);
      expect(read().scores?.[1]?.cp).toBe(points);
      console.log('SHADOW37',JSON.stringify({scenario,hp:hp(first.id),cp:points}));
      return;
    }
    await button.click();
    await expect.poll(()=>hp(first.id)).toBe(4);
    expect(read().scores?.[1]?.cp).toBe(points-1);
    expect(read().detachmentStratagemUses?.['1:The Smothering Shadow']).toBe('2:2:0');
    const event=live.current().events.slice().reverse().find(e=>/The Smothering Shadow · Hive Tyrant →/.test(e.label))!;
    expect(event.label).toMatch(/6D6: 1, 2, 3, 4, 5, 6 · смертельных ран: 4/);
    await liveBlocked(a,live,act(),/только что провалил Battle-shock/);
    if(repeat){
      await resolve(second.id,false,2);
      expect(read().smotheringShadow?.targets).toContain('2-1');
      await expect(smother).toHaveCount(0);
      await liveBlocked(a,live,act('2-1'),/только что провалил Battle-shock/);
      expect(hp(second.id)).toBe(8);
    }
    for(const seat of [a,b]){
      const rr=await seat.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      const game=(await rr.json()).events;
      expect(game.find((e:{label:string})=>e.label===event.label)?.after.models.find((m:{id:string})=>m.id===first.id).wounds).toBe(4);
      expect(game.at(-1).after.scores[1].cp).toBe(points-1);
    }
    console.log('SHADOW37',JSON.stringify({scenario,rolls:event.label,hp:hp(first.id),cp:read().scores?.[1]?.cp,repeatHP:second&&hp(second.id)}));
  });
});

for (const scenario of ['два Vanguard и возврат','Termagants с края','в пределах ровно 3″','0 CP','свой Fight','чужой детачмент'] as const)
test('ФРАКЦИЯ-38 Invisible Hunter · '+scenario,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {baseDistance}=await import('@techlab/protocol');
  const get=async(name:string,model:string,weapon:string,count=1)=>(await prepareRoster({armyData:{card:{name,models:{models:{
    one:{name:model,number:count,weapons:[{name:weapon,number:count}]},
  }}}}}))[0];
  const [lictor,neuro,term,psycho,foe]=await Promise.all([
    get('Lictor','Lictor','Lictor claws and talons'),
    get('Neurolictor','Neurolictor','Piercing claws and talons'),
    get('Termagants','Termagant','Fleshborer',10),
    get('Psychophage','Psychophage','Psychoclastic torrent'),
    get('Knight Destrier','Knight Destrier','Frag bombard'),
  ]);
  for(const u of [lictor,neuro])expect(u.models[0].keywords).toContain('VANGUARD INVADER');
  expect(term.models.reduce((n,m)=>n+m.count,0)).toBe(10);
  expect(term.models[0].keywords).not.toContain('VANGUARD INVADER');
  expect(psycho.models[0].keywords).toContain('MONSTER');
  const pair=scenario==='два Vanguard и возврат', inside=scenario==='в пределах ровно 3″';
  const active=scenario==='свой Fight'?1:2, points=scenario==='0 CP'?0:2;
  const initial=seed([lictor,neuro,term,psycho],[foe],[20,25,...Array(10).fill(10),34,40],{
    firstPlayer:1,active,round:2,phase:4,
    rosterDetachments:{1:[scenario==='чужой детачмент'?'Invasion Fleet':'Vanguard Onslaught']},
    armyFactions:{1:'Tyranids',2:'Imperial Knights'},layout:reserveBoard,setup:reserveForms([]),
    fightMovement:{...fightSteps,phase:'2:'+active+':4',consolidate:{passes:[1,2],moved:[]}},
    scores:{1:cp(points),2:cp(1)},
  });
  const [l,n]=initial.models!;
  expect(l.maxWounds).toBeGreaterThan(1);
  l.wounds=l.maxWounds-1;
  n.position={x:25,y:10};
  initial.models!.filter(m=>m.id.startsWith('1-2-')).forEach((m,i)=>m.position={x:10+1.4*Math.floor(i/5),y:27+1.4*(i%5)});
  initial.models!.find(m=>m.id.startsWith('1-3-'))!.position={x:34,y:34};
  const enemies=initial.models!.filter(m=>m.owner===2);
  enemies.forEach((m,i)=>m.position={x:40+1.4*Math.floor(i/5),y:19+1.4*(i%5)});
  const targetGap=inside?3:3.05;
  let low=21,high=40;
  for(let i=0;i<45;i++){
    l.position!.x=(low+high)/2;
    if(baseDistance(l,enemies[0])>targetGap)low=l.position!.x;else high=l.position!.x;
  }
  expect(Math.min(...enemies.map(m=>baseDistance(l,m)))).toBeCloseTo(targetGap,6);
  await room(browser,baseURL!,initial,async(a,b,live)=>{
    const use=(...units:string[])=>({type:'useInvisibleHunter',units});
    const now=()=>live.current().snapshot;
    const err=/недопустим|выберите допустимые|Invisible Hunter/i;
    const card=a.getByRole('button',{name:'Invisible Hunter · 1 CP',exact:true});
    await expect(card).toHaveCount(0);
    await liveBlocked(a,live,use('1-0'),err);
    for(let i=0;i<3&&!pendingEndTurn(now())&&now().phase===4;i++)await advanceAuditPhase(a,b,live);
    if(active===1||!points||scenario==='чужой детачмент'){
      await expect(card).toHaveCount(0);
      await liveBlocked(a,live,use('1-0'),err);
      expect(now().detachmentStratagemUses?.['1:Invisible Hunter']).toBeUndefined();
      return;
    }
    expect(now().pending).toMatchObject({endTurn:true});
    await liveBlocked(b,live,use('1-0'),err);
    await liveBlocked(a,live,use('1-3'),err);
    await liveBlocked(a,live,use('1-1','1-2'),err);
    if(inside){
      await liveBlocked(a,live,use('1-0'),err);
      expect(now().scores?.[1]?.cp).toBe(2);
      expect(now().models!.find(m=>m.id===l.id)?.position).not.toBeNull();
      return;
    }
    const picks=pair?['1-0','1-1']:['1-2'];
    const picked=now().models!.filter(m=>picks.some(u=>m.id.startsWith(u+'-')));
    await a.getByRole('button',{name:'К выбору отрядов на карте',exact:true}).click();
    await card.click();
    for(const u of picks) await a.locator('[data-board-model="'+picked.find(m=>m.id.startsWith(u+'-'))!.id+'"]').click();
    const reserve=a.getByRole('button',{name:'В стратегический резерв · 1 CP',exact:true});
    await reserve.click();
    await expect.poll(()=>now().scores?.[1]?.cp).toBe(1);
    expect(now().setup?.formations?.[1]?.reserves).toEqual(pair?[0,1]:[2]);
    expect(now().setup?.formations?.[1]?.deepStrike??[]).toEqual([]);
    for(const m of picked){
      expect(now().models!.find(p=>p.id===m.id)).toMatchObject({wounds:m.wounds,position:null});
      await expect(b.locator('[data-board-model="'+m.id+'"]')).toHaveCount(0);
    }
    await liveBlocked(a,live,use(pair?'1-2':'1-1'),err);
    for(const p of [a,b]){
      const resp=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(resp.ok()).toBe(true);
      const event=(await resp.json()).events.findLast((e:{label:string})=>e.label.includes('Invisible Hunter'));
      expect(event.after.setup.formations[1].reserves).toEqual(pair?[0,1]:[2]);
    }
    for(let i=0;i<12&&!(now().phase===1&&now().active===1);i++) await advanceAuditPhase(a,b,live);
    expect(now()).toMatchObject({phase:1,active:1,round:3});
    for(const [index,u] of picks.entries()){
      const bodies=picked.filter(m=>m.id.startsWith(u+'-'));
      const placement=(x:number)=>({type:'arriveUnit',id:bodies[0].id,placements:bodies.map((m,i)=>({
        id:m.id,position:{x:x+1.4*Math.floor(i/5),y:12+index*9+1.4*(i%5)},
      }))});
      await liveBlocked(a,live,placement(16),/6″ от края/i);
      await liveOK(a,live,placement(2));
      expect(now().arrivals?.[u]?.method).toBe('reserve');
      await expect(b.locator('[data-board-model="'+bodies.at(-1)!.id+'"]')).toBeVisible();
      expect(now().models!.find(m=>m.id===bodies[0].id)?.wounds).toBe(bodies[0].wounds);
    }
    console.log('INVISIBLE38',JSON.stringify({scenario,cp:now().scores?.[1]?.cp,round:now().round,picks,models:picked.length,firstGap:targetGap}));
  });
});

for(const scenario of ['Normal пара','Advance пехота','Fall Back пара','8,05″','1 CP','неверный детачмент','пропуск','занят боем'] as const)
test('ФРАКЦИЯ-39 Hypersensory Scillia · '+scenario,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {baseDistance}=await import('@techlab/protocol');
  const get=async(name:string,model:string,weapon:string,count=1)=>(await prepareRoster({armyData:{card:{name,models:{models:{
    one:{name:model,number:count,weapons:[{name:weapon,number:count}]},
  }}}}}))[0];
  const [l,n,t,p,k]=await Promise.all([
    get('Lictor','Lictor','Lictor claws and talons'),get('Neurolictor','Neurolictor','Piercing claws and talons'),
    get('Termagants','Termagant','Fleshborer',10),get('Psychophage','Psychophage','Psychoclastic torrent'),
    get('Carnifexes','Carnifex','Carnifex scything talons'),
  ]);
  const normal=scenario==='Normal пара', far=scenario==='8,05″', adv=scenario==='Advance пехота',
    fb=scenario==='Fall Back пара', noCP=scenario==='1 CP', disallowed=scenario==='неверный детачмент', eng=scenario==='занят боем';
  const pair=normal||fb, points=noCP?1:4;
  const roster1=far||noCP||disallowed?[l]:eng?[l,n]:[l,n,t,p];
  const roster2=normal||eng?[k,k]:[k];
  const s=seed(roster1,roster2,Array(roster1.reduce((sum,u)=>sum+u.models.reduce((v,m)=>v+m.count,0),0)+roster2.length).fill(20),{
    firstPlayer:2,active:2,round:2,phase:1,
    rosterDetachments:{1:[disallowed?'Invasion Fleet':'Vanguard Onslaught']},
    armyFactions:{1:'Tyranids',2:'Tyranids'},layout:reserveBoard,setup:reserveForms([]),
    scores:{1:cp(points),2:cp(0)},
  });
  const one=(id:string)=>s.models!.find(m=>m.id.startsWith(id+'-'))!;
  const lict=one('1-0'),neuro=one('1-1'),psycho=one('1-3'),enemy=one('2-0'),other=one('2-1');
  expect(lict.keywords).toContain('VANGUARD INVADER');
  expect(enemy.keywords).toContain('MONSTER');
  const desiredGap=far?8.05:8;
  const atDistance=(subject:typeof enemy,ref:typeof enemy,min:number,max:number,range:number)=>{
    for(let i=0;i<45;i++){
      subject.position!.x=(min+max)/2;
      if(baseDistance(subject,ref)>range)max=subject.position!.x;else min=subject.position!.x;
    }
    return (min+max)/2;
  };
  lict.position={x:15,y:16};
  enemy.position={x:31,y:16};
  const endX=atDistance(enemy,lict,17,37,desiredGap);
  enemy.position.x=endX;
  expect(baseDistance(lict,enemy)).toBeCloseTo(desiredGap,6);
  enemy.position.x=endX+(fb?6:4);
  if(neuro)neuro.position={x:endX+1,y:24};
  s.models!.filter(m=>m.id.startsWith('1-2-')).forEach((m,i)=>m.position={x:endX-5+1.4*(i%5),y:25+1.4*Math.floor(i/5)});
  if(psycho){
    psycho.position={x:40,y:16};
    if(fb)psycho.position.x=atDistance(psycho,enemy,enemy.position.x+1,50,1);
    else psycho.position={x:40,y:24};
  }
  if(other){
    if(eng){
      other.position={x:20,y:16};
      other.position.x=atDistance(other,lict,15.1,23,1);
    } else other.position={x:endX+10,y:34};
  }
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const win=()=>now().proximityMove;
    const use=(...units:string[])=>({type:'useHypersensoryScillia',units});
    const prompt=a.getByRole('dialog',{name:'Hypersensory Scillia',exact:true});
    const cost=a.getByRole('button',{name:'Применить · 2 CP',exact:true});
    const find=(id:string)=>now().models!.find(m=>m.id===id)!;
    const command={type:'moveUnit',id:enemy.id,position:{x:endX,y:16}};
    await liveBlocked(a,live,use('1-0'),/Hypersensory Scillia/);
    if(adv){
      await liveOK(b,live,{type:'rollAdvance',id:enemy.id});
      expect(now().advances?.['2-0']?.roll).toBeGreaterThanOrEqual(1);
      await liveBlocked(a,live,use('1-2'),/Hypersensory Scillia/);
    }
    if(fb){
      await liveOK(b,live,{type:'declareFallBack',id:enemy.id,mode:'ordered'});
      expect(now().fallBacks?.['2-0']?.moved).toBe(false);
      await liveBlocked(a,live,use('1-0'),/Hypersensory Scillia/);
      await liveOK(b,live,{type:'finishFallBack',unit:'2-0',moves:[{id:enemy.id,position:command.position}]});
      expect(now().fallBacks?.['2-0']?.moved).toBe(true);
    }else await liveOK(b,live,command);
    expect(baseDistance(find(lict.id),find(enemy.id))).toBeCloseTo(desiredGap,6);
    if(far||noCP||disallowed){
      await expect(prompt).toHaveCount(0);
      await liveBlocked(a,live,use('1-0'),/Hypersensory Scillia/);
      expect(now().scores?.[1]?.cp).toBe(points);
      return;
    }
    await expect(prompt).toBeVisible();
    await expect(b.getByRole('dialog',{name:'Hypersensory Scillia',exact:true})).toHaveCount(0);
    expect(win()).toMatchObject({owner:1,trigger:'2-0',hypersensoryPaid:false});
    if(eng){
      const offered=win()?.options.map(o=>o.unit);
      expect(offered).toContain('1-1');
      expect(offered).not.toContain('1-0');
      await liveBlocked(a,live,use('1-0'),/Hypersensory Scillia/);
    }else{
      expect(win()?.options.map(o=>o.unit)).toEqual(['1-0','1-1','1-2']);
      await liveBlocked(a,live,use('1-0','1-2'),/Hypersensory Scillia/);
      await liveBlocked(a,live,use('1-3'),/Hypersensory Scillia/);
      await liveBlocked(b,live,use('1-0'),/Hypersensory Scillia|реакци/i);
      await liveBlocked(a,live,{type:'acceptProximityMove',unit:'1-0'},/оплатите 2 CP/);
    }
    if(eng||scenario==='пропуск'){
      await prompt.getByRole('button',{name:'Пропустить',exact:true}).click();
      await expect.poll(()=>win()?.hypersensoryPaid).toBeUndefined();
      expect(now().scores?.[1]?.cp).toBe(points);
      return;
    }
    for(const name of pair?['Lictor','Neurolictor']:['Termagants']) await prompt.getByRole('button',{name,exact:true}).click();
    await cost.click();
    await expect.poll(()=>win()?.hypersensoryPaid).toBe(true);
    expect(now().scores?.[1]?.cp).toBe(2);
    const units=pair?['1-0','1-1']:['1-2'];
    expect(win()?.options.map(o=>o.unit)).toEqual(units);
    await liveBlocked(a,live,use(units[0]),/Hypersensory Scillia/);
    for(const [index,unit] of units.entries()){
      const members=now().models!.filter(m=>m.id.startsWith(unit+'-'));
      const move=(distance:number)=>({type:'finishProximityMove',unit,moves:members.map(m=>({id:m.id,position:{
        x:m.position!.x+(index===1?distance:-distance),y:m.position!.y
      }}))});
      await liveOK(a,live,{type:'acceptProximityMove',unit});
      expect(win()?.options.find(o=>o.unit===unit)?.limit).toBe(6);
      await liveBlocked(a,live,move(6.05),/6|лимит|дальн|дистанц/i);
      await liveOK(a,live,move(6));
      for(const m of members)expect(Math.abs(find(m.id).position!.x-m.position!.x)).toBeCloseTo(6,7);
      await expect(b.locator('[data-board-model="'+members[0].id+'"]')).toBeVisible();
    }
    expect(win()?.options.some(o=>o.rule==='Hypersensory Scillia')??false).toBe(false);
    while(win()?.options[0]?.rule==='Skulking Horrors'){
      await liveOK(a,live,{type:'skipProximityMove',unit:win()!.options[0].unit});
    }
    expect(win()).toBeUndefined();
    if(normal){
      await liveOK(b,live,{type:'moveUnit',id:other.id,position:{x:endX+2,y:34}});
      expect(win()?.options.some(o=>o.rule==='Hypersensory Scillia')??false).toBe(false);
      await liveBlocked(a,live,use('1-2'),/Hypersensory Scillia/);
      expect(now().scores?.[1]?.cp).toBe(2);
    }
    for(const p of [a,b]){
      const resp=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(resp.ok()).toBe(true);
      const records=(await resp.json()).events.filter((event:{label:string})=>event.label.startsWith('Hypersensory Scillia'));
      expect(records.some((event:{label:string})=>event.label.includes('2 CP'))).toBe(true);
      expect(records.filter((event:{label:string})=>event.label.includes('движение реакции'))).toHaveLength(units.length);
    }
    console.log('SCILLIA39',JSON.stringify({scenario,cp:now().scores?.[1]?.cp,units,enemyKind:adv?'Advance':fb?'Fall Back':'Normal',firstGap:desiredGap}));
  });
});

for(const mode of ['скрытый','открытый','стрелявший','чужой ход','0 CP','не тот детачмент','до Fight','после Fight'] as const)
test('ФРАКЦИЯ-40 Counterpredation · '+mode,async({browser,baseURL})=>{
  test.skip(process.env.QA_DICE_MODE!=='counterpredation-four','Контроль одинаковых натуральных 4');
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const imported=async(name:string,weapons:string[])=>(await prepareRoster({armyData:{card:{
    name,models:{models:{bearer:{name,number:1,weapons:weapons.map(name=>({name,number:1}))}}},
  }}}))[0];
  const [lictor,warboss,psy]=await Promise.all([
    imported('Lictor',['Lictor claws and talons']),
    imported('Warboss in Mega Armour',['Big Shoota','’Uge Choppa']),
    imported('Psychophage',['Talons and betentacled maw','Psychoclastic torrent']),
  ]);
  const weapon=lictor.models[0].weapons!.findIndex(w=>w.name==='Lictor claws and talons');
  expect(lictor.models[0].weapons![weapon]).toMatchObject({attacks:6,hit:2,strength:7,ap:-2,damage:2});
  expect(warboss.models[0]).toMatchObject({toughness:7,save:2,wounds:7});
  expect(warboss.models[0].keywords).toContain('INFANTRY');
  const enemy=mode==='чужой ход', late=mode==='после Fight', early=mode==='до Fight';
  const paid=['скрытый','открытый','стрелявший','чужой ход'].includes(mode);
  const cpStart=mode==='0 CP'?0:2;
  const phase='2:'+(enemy?'2':'1')+':4';
  const terrain=mode!=='открытый';
  const hidden=terrain&&mode!=='стрелявший';
  const s=seed([lictor,psy],[warboss],[20,12,22.25],{
    phase:early?3:4,round:2,active:enemy?2:1,
    fightMovement:{...fightSteps,phase},scores:{1:cp(cpStart),2:cp(0)},
    rosterDetachments:{1:[mode==='не тот детачмент'?'Invasion Fleet':'Ambush Predators']},
    armyFactions:{1:'Tyranids',2:'Orks'},
    ...(late||enemy?{fighting:{phase,eligible:['1-0','2-0'],used:[late?'1-0':'2-0']}}:{}),
    ...(terrain?{layout:{...plain,terrainAreas:[rect(22,14,8,12)],terrain:[lightFeature]}}:{}),
    ...(mode==='стрелявший'?{lastRangedAttackTurn:{'2-0':4}}:{}),
  });
  const [predator,,foe]=s.models!;
  expect(foe.id).toBe('2-0-0-0');
  expect(isHidden(s,foe)).toBe(hidden);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const rule='Counterpredation';
    const use=(...units:string[])=>({type:'useRosterStratagem',rule,units});
    const btn=a.getByRole('button',{name:rule,exact:true});
    await liveBlocked(b,live,use('1-0'),/Counterpredation/);
    if(paid){
      if(enemy){
        const skip=a.getByRole('button',{name:'Пропустить · Counteroffensive',exact:true});
        await expect(skip).toBeVisible();
        await skip.click();
        await expect(skip).toHaveCount(0);
        expect(read().scores?.[1]?.cp).toBe(2);
      }
      await btn.click();
      const d=a.getByRole('dialog',{name:rule,exact:true});
      await expect(d.getByRole('button',{name:'Psychophage',exact:true})).toHaveCount(0);
      await liveBlocked(a,live,use('1-1'),/Counterpredation/);
      await liveBlocked(a,live,use('1-0','1-1'),/Counterpredation/);
      await d.getByRole('button',{name:'Lictor',exact:true}).click();
      await d.getByRole('button',{name:'Lictor · 1 CP',exact:true}).click();
      await expect.poll(()=>read().scores?.[1]?.cp).toBe(1);
      expect(read().fightActivation).toMatchObject({phase,unit:'1-0'});
      expect(read().rosterStratagemEffects?.[rule+':1-0']).toBe(phase);
      await liveBlocked(a,live,use('1-0'),/Counterpredation/);
    }else{
      await expect(btn).toHaveCount(0);
      await liveBlocked(a,live,use('1-0'),/Counterpredation/);
      expect(read().scores?.[1]?.cp).toBe(cpStart);
      if(late||early)return;
    }
    await liveOK(a,live,{type:'proposeShot',mode:'melee',attacker:predator.id,target:foe.id,weapon});
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const pool=read().lastShot!.dicePools![0];
    const hp=read().models!.find(m=>m.id===foe.id)!.wounds;
    const boosted=paid&&hidden;
    expect(pool.hit.rolls).toEqual(Array(6).fill(4));
    expect(pool.wound.threshold).toBe(boosted?3:4);
    expect(pool.wound.rolls).toEqual(Array(6).fill(4));
    expect(pool.saves.length).toBeGreaterThan(0);
    expect(pool.saves.every(save=>save.threshold===(boosted?5:4)&&save.ap===(boosted?-3:-2)&&save.final===4&&save.saved!==boosted)).toBe(true);
    expect(hp).toBe(boosted?0:7);
    for(const p of [a,b]){
      await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      const resp=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(resp.ok()).toBe(true);
      const events=(await resp.json()).events;
      expect(events.filter((e:{label:string})=>e.label.startsWith(rule+' ·')&&e.label.includes('1 CP'))).toHaveLength(paid?1:0);
      const result=events.at(-1).after;
      expect(result.lastShot.dicePools[0]).toEqual(pool);
      expect(result.models.find((m:{id:string})=>m.id===foe.id).wounds).toBe(hp);
    }
    console.log('COUNTER40',JSON.stringify({mode,paid,hidden,hp,wound:pool.wound,save:pool.saves[0]}));
  });
});

for(const mode of ['Lictor 1″','Lictor 2″','Lictor 2,05″','Lictor 3″','Deathleaper','Neurolictor','0 CP','own Fight','wrong detachment','Deep Strike Lictor','Deep Strike Deathleaper','Deep Strike Neurolictor'] as const)
test('СТРАТ-41 Scanner Gheist · '+mode,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {baseDistance,hasDeepStrike,inMeleeRange}=await import('@techlab/protocol');
  const get=async(name:string,model:string,weapon:string,count=1)=>(await prepareRoster({armyData:{card:{name,models:{models:{
    one:{name:model,number:count,weapons:[{name:weapon,number:count}]},
  }}}}}))[0];
  const [lictor,neuro,death,leapers,foe]=await Promise.all([
    get('Lictor','Lictor','Lictor claws and talons'),
    get('Neurolictor','Neurolictor','Piercing claws and talons'),
    get('Deathleaper','Deathleaper','Lictor claws and talons'),
    get('Von Ryan’s Leapers','Von Ryan’s Leapers','Leaper’s talons',3),
    get('Knight Destrier','Knight Destrier','Frag bombard'),
  ]);
  const x=mode==='Lictor 1″'?1:mode==='Lictor 2″'?2:mode==='Lictor 3″'?3:2.05;
  const engaged=x<=2, own=mode==='own Fight', active=own?1:2;
  const points=mode==='0 CP'?0:2, validDetachment=mode!=='wrong detachment';
  const control=own||!points||!validDetachment;
  const deep=mode.startsWith('Deep Strike ');
  const source=mode.endsWith('Deathleaper')?2:mode.endsWith('Neurolictor')?1:0;
  const detachment=validDetachment?'Ambush Predators':'Invasion Fleet';
  expect(leapers.models.reduce((sum,m)=>sum+m.count,0)).toBe(3);
  if(validDetachment) for (const u of [lictor,neuro,death]) expect(hasDeepStrike(u,[detachment])).toBe(true);
  const s=seed([lictor,neuro,death,leapers],[foe],[20,25,25,10,11.5,13,40],{
    firstPlayer:1,active,round:2,phase:4,rosterDetachments:{1:[detachment]},
    armyFactions:{1:'Tyranids',2:'Imperial Knights'},layout:reserveBoard,setup:reserveForms([]),
    fightMovement:{...fightSteps,phase:'2:'+active+':4',consolidate:{passes:[1,2],moved:[]}},
    ...(engaged?{fighting:{phase:'2:'+active+':4',used:['1-0','2-0']}}:{}),
    scores:{1:cp(points),2:cp(1)},
    ...(control?{pending:{type:'transition',approvals:[],reaction:null,endTurn:true}}:{}),
  });
  const [l,n,d]=s.models!;
  const pick=s.models![source];
  const enemy=s.models!.find(m=>m.owner===2)!;
  ['1-3-0-0','1-3-0-1','1-3-0-2'].forEach((id,i)=>{
    const m=s.models!.find(x=>x.id===id);
    if(m)m.position={x:10+2.4*i,y:29};
  });
  n.position={x:25,y:10}; d.position={x:25,y:32}; pick.wounds=pick.maxWounds-1;
  let low=21,high=40;
  for(let i=0;i<48;i++){
    l.position!.x=(low+high)/2;
    if(baseDistance(l,enemy)>x)low=l.position!.x;else high=l.position!.x;
  }
  expect(baseDistance(l,enemy)).toBeCloseTo(x,7);
  expect(inMeleeRange(l,[enemy])).toBe(engaged);
  const key='1-'+source, name='Scanner Gheist';
  const use=(...units:string[])=>({type:'useScannerGheist',units});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const err=/Scanner Gheist.*выберите допустимые/;
    const card=a.getByRole('button',{name:name+' · 1 CP',exact:true});
    await expect(card).toHaveCount(0);
    await liveBlocked(a,live,use(key),err);
    if(control){
      expect(now().pending).toMatchObject({type:'transition',endTurn:true});
      expect(now().detachmentStratagemUses?.['1:'+name]).toBeUndefined();
      expect(now().scores?.[1]?.cp).toBe(points);
      return;
    }
    for(let i=0;i<3&&!pendingEndTurn(now())&&now().phase===4;i++)await advanceAuditPhase(a,b,live);
    expect(now().pending).toMatchObject({type:'transition',endTurn:true});
    await liveBlocked(b,live,use(key),err);
    await liveBlocked(a,live,use('1-3'),err);
    await liveBlocked(a,live,use('1-1','1-2'),/Не удалось обработать действие/);
    if(engaged){
      await liveBlocked(a,live,use(key),err);
      expect(now().scores?.[1]?.cp).toBe(points);
      expect(now().models!.find(m=>m.id===pick.id)?.position).not.toBeNull();
      // An unengaged eligible model in the same room still has access.
      await a.getByRole('button',{name:'К выбору отрядов на карте',exact:true}).click();
      await expect(card).toBeVisible();
      console.log('SCANNER41',JSON.stringify({mode,key,gap:x,engaged,blocked:true,cp:points}));
      return;
    }
    await a.getByRole('button',{name:'К выбору отрядов на карте',exact:true}).click();
    await card.click();
    await a.locator('[data-board-model="'+pick.id+'"]').click();
    await a.getByRole('button',{name:'В стратегический резерв · 1 CP',exact:true}).click();
    await expect.poll(()=>now().scores?.[1]?.cp).toBe(points-1);
    expect(now().setup?.formations?.[1]?.reserves).toEqual([source]);
    expect(now().setup?.formations?.[1]?.deepStrike??[]).toEqual([]);
    expect(now().models!.find(m=>m.id===pick.id)).toMatchObject({wounds:pick.wounds,position:null});
    for(const p of [a,b])await expect(p.locator('[data-board-model="'+pick.id+'"]')).toHaveCount(0);
    await liveBlocked(a,live,use(source===1?'1-2':'1-1'),err);
    for(let i=0;i<12&&!(now().phase===1&&now().active===1);i++)await advanceAuditPhase(a,b,live);
    expect(now()).toMatchObject({phase:1,active:1,round:3});
    await liveBlocked(a,live,use(source===1?'1-2':'1-1'),err);
    const placement=(x:number,ds=false)=>({type:'arriveUnit',id:pick.id,placements:[{id:pick.id,position:{x,y:ds?19:13}}],
      ...(ds?{closeDeepStrike:'Standard Deep Strike'}:{})});
    await liveBlocked(a,live,placement(16),/6″ от края/i);
    if(deep){
      const reserved=a.getByRole('button',{name:pick.unit+' · '+pick.name+' · '+pick.id,exact:true});
      await reserved.click();
      const methods=a.locator('.arrival-toolbar select').filter({has:a.locator('option[value="Standard Deep Strike"]')});
      await expect(methods.locator('option')).toHaveText(['Strategic Reserves','Deep Strike · свыше 8″']);
      await methods.selectOption('Standard Deep Strike');
      let lo=16,hi=40;
      for(let i=0;i<48;i++){
        const mid=(lo+hi)/2;
        if(baseDistance({...pick,position:{x:mid,y:19}},enemy)>8)lo=mid;else hi=mid;
      }
      const at=(lo+hi)/2;
      expect(baseDistance({...pick,position:{x:at,y:19}},enemy)).toBeCloseTo(8,8);
      await liveBlocked(a,live,placement(at,true),/8″/);
      expect(baseDistance({...pick,position:{x:at-.05,y:19}},enemy)).toBeCloseTo(8.05,7);
      await liveOK(a,live,placement(at-.05,true));
      expect(now().arrivals?.[key]).toMatchObject({method:'reserve',deepStrike:true,closeDeepStrike:'Standard Deep Strike'});
    }else{
      await liveOK(a,live,placement(2));
      expect(now().arrivals?.[key]?.method).toBe('reserve');
    }
    expect(now().models!.find(m=>m.id===pick.id)?.wounds).toBe(pick.wounds);
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+pick.id+'"]')).toBeVisible();
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      const events=(await rr.json()).events;
      const event=events.findLast((e:{label:string})=>e.label.includes(name));
      expect(event.after.setup.formations[1].reserves).toEqual([source]);
      expect(event.after.scores[1].cp).toBe(points-1);
      expect(events.at(-1).after.arrivals[key]).toMatchObject({method:'reserve',deepStrike:deep});
      expect(events.at(-1).after.models.find((m:{id:string})=>m.id===pick.id).wounds).toBe(pick.wounds);
    }
    console.log('SCANNER41',JSON.stringify({mode,key,gap:x,engaged:false,hp:pick.wounds,round:now().round,method:now().arrivals?.[key]?.method,deep}));
  });
});

for(const mode of ['at 21','past 21','caster past 12','caster wall','shooter wall','0 CP','other detachment','late'] as const)
test('ФРАКЦИЯ-42 · СТРАТ-30 Hypersensory Adaptations · '+mode,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {baseDistance,sightGeometry,visibleToShooter,hiddenBeyondDetection}=await import('@techlab/protocol');
  const get=async(name:string,model:string,weapon:string)=>(await prepareRoster({armyData:{card:{name,models:{models:{
    bearer:{name:model,number:1,weapons:[{name:weapon,number:1}]},
  }}}}}))[0];
  const [lictor,exocrine,ripper]=await Promise.all([
    get('Lictor','Lictor','Lictor claws and talons'),
    get('Exocrine','Exocrine','Bio-plasmic cannon'),
    get('Ripper Swarms','Ripper Swarm','Chitinous claws and teeth'),
  ]);
  const weapon=exocrine.models[0].weapons!.findIndex(w=>/bio.plasmic cannon/i.test(w.name));
  expect(exocrine.models[0].weapons![weapon]?.range).toBeGreaterThan(21.05);
  const label='Hypersensory Adaptations';
  const light={...lightFeature,polygon:rect(34,31,2,1)};
  const wall=mode==='caster wall'?{name:'Глухая стена источника',category:'dense' as const,height:12,polygon:rect(23,18,1,8),platforms:[]}
    :mode==='shooter wall'?{name:'Глухая стена стрелка',category:'dense' as const,height:12,polygon:rect(15,17,1,10),platforms:[]}:undefined;
  const points=mode==='0 CP'?0:2;
  const s=seed([lictor,exocrine],[ripper,ripper],[20,8,32,32],{phase:2,phaseOpening:'1:1:2',
    armyFactions:{1:'Tyranids',2:'Tyranids'},rosterDetachments:{1:[mode==='other detachment'?'Invasion Fleet':'Ambush Predators']},
    scores:{1:cp(points),2:cp(1)},layout:{...plain,terrainAreas:[rect(29,17,8,17)],terrain:[light,...(wall?[wall]:[])]}});
  expect(s.models).toHaveLength(4);
  const [caster,shooter,marked,other]=s.models!;
  for(const m of [caster,shooter,marked])m.position!.y=21;
  other.position!.y=mode==='late'?36:30;
  const setGap=(m:typeof caster,gap:number)=>{
    let lo=1,hi=marked.position!.x;
    for(let i=0;i<45;i++){m.position!.x=(lo+hi)/2;if(baseDistance(m,marked)>gap)lo=m.position!.x;else hi=m.position!.x;}
    expect(baseDistance(m,marked)).toBeCloseTo(gap,6);
  };
  setGap(caster,mode==='caster past 12'?12.05:12);
  setGap(shooter,mode==='past 21'?21.05:21);
  expect(isHidden(s,marked)).toBe(true);
  expect(isHidden(s,other)).toBe(mode!=='late');
  const geometry=(state:Snapshot,m:typeof caster)=>sightGeometry(state.layout,state.models??[],m,m.id);
  expect(visibleToShooter(s,caster,marked,geometry(s,caster))).toBe(mode!=='caster wall');
  expect(hiddenBeyondDetection(s,shooter,marked,geometry(s,shooter))).toBe(true);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const act={type:'useHypersensoryAdaptations',unit:'1-0',target:'2-0'};
    const shoot=(id:string)=>({...auditShot(id,shooter.id),weapon});
    const resolveShot=async(id:string)=>{
      await liveOK(a,live,shoot(id));
      await confirmAuditShotD(b);
      await finishAllocationsU(a,b,live);
    };
    const reason=/Hypersensory Adaptations/;
    const button=a.getByRole('button',{name:label+' · 1 CP',exact:true}).first();
    await liveBlocked(a,live,shoot(marked.id),/видим|обнаружен/i);
    if(mode==='late'){
      await resolveShot(other.id);
      await clearAttackResults(a,b);
      expect(read().phaseOpening).toBeUndefined();
    }
    if(['caster past 12','caster wall','0 CP','other detachment','late'].includes(mode)){
      await expect(button).toHaveCount(0);
      await liveBlocked(a,live,act,reason);
      expect(read().scores?.[1]?.cp).toBe(points);
      return;
    }
    await liveBlocked(b,live,act,reason);
    await liveBlocked(a,live,{...act,unit:'1-1'},reason);
    await liveBlocked(a,live,{...act,target:'2-1'},reason);
    await button.click();
    await a.getByRole('dialog',{name:label,exact:true}).getByRole('button',{name:'Ripper Swarms · 1 CP',exact:true}).click();
    const effect='Stratagem Detection:1:2-0';
    await expect.poll(()=>read().rosterStratagemEffects?.[effect]).toBe('1:1:2');
    expect(read().scores?.[1]?.cp).toBe(1);
    expect(read().rosterStratagemEffects?.['Stratagem Detection:1:2-1']).toBeUndefined();
    await liveBlocked(a,live,act,reason);
    await liveBlocked(a,live,shoot(other.id),/видим|обнаружен/i);
    if(mode==='at 21') {
      await resolveShot(marked.id);
      expect(read().lastShot?.dicePools?.[0]?.weapon).toMatch(/Bio.plasmic cannon/i);
      for(const seat of [a,b])await expect(seat.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
    }else await liveBlocked(a,live,shoot(marked.id),/видим|обнаружен/i);
    for(const seat of [a,b]){
      const res=await seat.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(res.ok()).toBe(true);
      const after=(await res.json()).events.at(-1).after;
      expect(after.rosterStratagemEffects[effect]).toBe('1:1:2');
      expect(after.lastShot?.sequence).toBe(mode==='at 21'?1:undefined);
    }
    console.log('ADAPTATIONS42',JSON.stringify({mode,caster:baseDistance(caster,marked),shooter:baseDistance(shooter,marked),
      paid:points-read().scores![1]!.cp,reported:read().lastShot?.dicePools?.[0]?.weapon}));
  });
});

for(const mode of ['shoot paid','shoot no card','fight paid','fight no card','wrong detachment','0 CP','non-Warrior target'] as const)
test('ФРАКЦИЯ-43 · СТРАТ-31 Alien Physiology · '+mode,async({browser,baseURL})=>{
  test.skip(process.env.QA_DICE_MODE!=='counterpredation-four','Только отдельный стенд с натуральными 4');
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {inMeleeRange}=await import('@techlab/protocol');
  const row=(name:string,number:number,...names:string[])=>({name,number,weapons:names.map(name=>({name,number:1}))});
  const get=async(name:string,models:Record<string,ReturnType<typeof row>>)=>(await prepareRoster({armyData:{card:{name,models:{models}}}}))[0];
  const claw='Tyranid Warrior claws and talons';
  const [ranged,melee,lictor,ripper]=await Promise.all([
    get('Tyranid Warriors with Ranged Bio-weapons',{prime:row('Tyranid Prime',1,'Devourer',claw),equal:row('Tyranid Warrior',1,'Deathspitter',claw),high:row('Tyranid Warrior',1,'Venom cannon',claw)}),
    get('Tyranid Warriors with Melee Bio-weapons',{prime:row('Tyranid Prime',1,claw),warriors:row('Tyranid Warrior',2,claw)}),
    get('Lictor',{one:row('Lictor',1,'Lictor claws and talons')}),
    get('Ripper Swarms',{one:row('Ripper Swarm',1,'Chitinous claws and teeth')}),
  ]);
  const fight=mode.startsWith('fight'), paid=mode.endsWith('paid'), points=mode==='0 CP'?0:2, invalid=mode==='non-Warrior target';
  const s=seed(fight?[lictor]:[ranged],[melee,ripper],fight?[20,23,25.4,27.8,38]:[16,16,16,28,30.2,32.4,26],{
    phase:fight?4:2,...(fight?{fightMovement:fightSteps}:{}),armyFactions:{1:'Tyranids',2:'Tyranids'},
    rosterDetachments:{2:[mode==='wrong detachment'?'Invasion Fleet':'Warrior Bioform Onslaught']},scores:{1:cp(0),2:cp(points)},
  });
  const ours=s.models!.filter(m=>m.owner===1), theirs=s.models!.filter(m=>m.owner===2);
  expect(ours).toHaveLength(fight?1:3);expect(theirs).toHaveLength(4);
  if(fight)expect(inMeleeRange(ours[0],theirs)).toBe(true);
  else {ours[0].position!.y=17;ours[1].position!.y=19.5;ours[2].position!.y=22;theirs[3].position!.y=24;}
  const target=invalid?theirs[3]:theirs[0];
  const deck=fight?[['Lictor claws and talons',7]] as const:
    [['Devourer',4],['Deathspitter',5],['Venom cannon',9]] as const;
  const declarations=deck.map(([name,strength],i)=>{
    const model=(fight?lictor:ranged).models[i];
    const weapon=model.weapons!.findIndex(w=>w.name===name);
    expect(model.weapons![weapon]?.strength).toBe(strength);
    return {attacker:ours[i].id,target:target.id,weapon};
  });
  const reason=/Alien Physiology/;
  const use=(unit:string)=>({type:'useRosterStratagem',rule:'Alien Physiology',units:[unit]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    await liveBlocked(b,live,use('2-0'),reason);
    await liveOK(a,live,{type:'proposeShot',...(fight?{mode:'melee'}:{}),...declarations[0],...(!invalid&&declarations.length>1?{additionalWeapons:declarations.slice(1)}:{})});
    await liveBlocked(a,live,use('2-0'),reason);
    await liveBlocked(b,live,use('2-1'),reason);
    if(paid){
      await liveOK(b,live,use('2-0'));
      expect(read().scores?.[2]?.cp).toBe(1);
      await liveBlocked(b,live,use('2-0'),reason);
    }else if(invalid||points===0||mode==='wrong detachment')await liveBlocked(b,live,use('2-0'),reason);
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const pools=read().lastShot!.dicePools!;
    const expected=invalid?[2]:fight?[paid?4:3]:[5,4,paid?4:3];
    const byWeapon=(pool:(typeof pools)[number])=>deck.findIndex(([n])=>n===pool.weapon);
    const sorted=[...pools].sort((x,y)=>byWeapon(x)-byWeapon(y));
    console.log('PHYSIOLOGY43',JSON.stringify({mode,cp:read().scores?.[2]?.cp,pools:sorted.map(p=>[p.weapon,p.wound.threshold,p.wound.rolls,p.saves.map(s=>s.threshold)])}));
    expect(sorted.map(p=>p.wound.threshold)).toEqual(expected);
    for(const [i,p] of sorted.entries()){
      expect(p.wound.rolls.length).toBeGreaterThan(0);
      expect(p.wound.rolls.every(d=>d===4)).toBeTruthy();
      expect(p.wound.successes).toEqual(p.wound.rolls.map(d=>d>=expected[i]));
    }
    if(!invalid&&mode!=='wrong detachment'){
      const strong=sorted.at(-1)!;
      expect(strong.saves.length).toBeGreaterThan(0);
      expect(strong.saves.every(x=>x.threshold===5)).toBe(true);
    }
    expect(read().scores?.[2]?.cp).toBe(points-Number(paid));
    await liveBlocked(b,live,use('2-0'),reason);
    for(const seat of [a,b]){
      await expect(seat.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      const reply=await seat.request.get('/api/rooms/'+live.current().code+'/replay');expect(reply.ok()).toBe(true);
      const after=(await reply.json()).events.at(-1).after;
      expect(after.scores[2].cp).toBe(points-Number(paid));
      expect(after.lastShot.dicePools.map((x:(typeof pools)[number])=>x.wound.threshold)).toEqual(pools.map(x=>x.wound.threshold));
    }
  });
});

for(const mode of ['cover paid','cover unpaid','open unpaid','stealth paid','wrong detachment','zero CP','wrong phase'] as const)
test('ФРАКЦИЯ-44 · СТРАТ-32 Parasitic Payload · '+mode,async({browser,baseURL})=>{
  test.skip(process.env.QA_DICE_MODE!=='counterpredation-four','Отдельный стенд с натуральными 4');
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {terrainCoverForAttack,isHidden,hiddenBeyondDetection,sightGeometry}=await import('@techlab/protocol');
  const w=(name:string,number:number,...names:string[])=>({name,number,weapons:names.map(name=>({name,number:1}))});
  const get=async(name:string,models:Record<string,ReturnType<typeof w>>)=>(await prepareRoster({armyData:{card:{name,models:{models}}}}))[0];
  const claw='Tyranid Warrior claws and talons';
  const [warriors,cad,lictor]=await Promise.all([
    get('Tyranid Warriors with Ranged Bio-weapons',{prime:w('Tyranid Prime',1,'Devourer',claw),one:w('Tyranid Warrior',1,'Deathspitter',claw),two:w('Tyranid Warrior',1,'Venom cannon',claw)}),
    get('Cadian Shock Troops',{sergeant:w('Shock Trooper Sergeant',1,'Laspistol','Chainsword'),squad:w('Shock Trooper',9,'Lasgun','Close combat weapon')}),
    get('Lictor',{one:w('Lictor',1,'Lictor claws and talons')}),
  ]);
  const paid=mode==='cover paid'||mode==='stealth paid', stealth=mode==='stealth paid', cover=mode!=='open unpaid'&&!stealth;
  const points=mode==='zero CP'?0:2, valid=mode!=='wrong detachment'&&mode!=='zero CP'&&mode!=='wrong phase';
  const layout=cover?{...plain,terrainAreas:[rect(21,14,8,19)],terrain:[{...lightFeature,polygon:rect(24,30,2,1)}]}:plain;
  const s=seed([warriors,warriors],stealth?[lictor]:[cad],[14,14,14,15,15,15,...Array(stealth?1:10).fill(24)],{
    phase:mode==='wrong phase'?1:2,armyFactions:{1:'Tyranids',2:stealth?'Tyranids':'Astra Militarum'},
    rosterDetachments:{1:[mode==='wrong detachment'?'Invasion Fleet':'Warrior Bioform Onslaught']},scores:{1:cp(points),2:cp(1)},layout,
  });
  const friendly=s.models!.filter(m=>m.owner===1), foes=s.models!.filter(m=>m.owner===2);
  expect(friendly).toHaveLength(6);expect(foes).toHaveLength(stealth?1:10);
  friendly.forEach((m,i)=>m.position!.y=i<3?17+i*2.4:24+(i-3)*2.4);
  foes.forEach((m,i)=>m.position={x:24+Math.floor(i/5)*1.2,y:stealth?19:17+1.2*(i%5)});
  expect(isHidden(s,foes[0])).toBe(cover);
  for(const model of friendly.slice(0,2)){
    expect(terrainCoverForAttack(s,model,foes)).toBe(cover);
    expect(hiddenBeyondDetection(s,model,foes[0],sightGeometry(s.layout,s.models!,model,model.id))).toBe(false);
  }
  const poolNames=['Devourer','Deathspitter'];
  const indexes=poolNames.map((name,i)=>{
    const weapons=warriors.models[i].weapons!;
    const index=weapons.findIndex(q=>q.name===name);
    expect(weapons[index]?.hit).toBe(4);
    return index;
  });
  const name='Parasitic Payload', use=(unit='1-0')=>({type:'useRosterStratagem',rule:name,units:[unit]});
  const select={type:'selectShootingUnit',id:friendly[0].id};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const button=a.getByRole('button',{name:name+' · 1 CP',exact:true});
    await expect(button).toHaveCount(0);
    await liveBlocked(a,live,use(),/Parasitic Payload/);
    await liveBlocked(b,live,select,/выбрать.*стрельб/i);
    if(!valid){
      await liveBlocked(a,live,select,/выбрать.*стрельб/i);
      expect(read().scores?.[1]?.cp).toBe(points);
      return;
    }
    await liveOK(a,live,select);
    expect(read().shootingSelection?.unit).toBe('1-0');
    await liveBlocked(a,live,use('1-1'),/Parasitic Payload/);
    await liveBlocked(b,live,use(),/Parasitic Payload/);
    if(paid){
      await liveOK(a,live,use());
      await liveBlocked(a,live,use(),/Parasitic Payload/);
    }
    const actions=indexes.map((weapon,i)=>({attacker:friendly[i].id,target:foes[0].id,weapon}));
    await liveOK(a,live,{type:'proposeShot',...actions[0],additionalWeapons:actions.slice(1)});
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const pools=read().lastShot!.dicePools!;
    const threshold=(cover&&!paid)||stealth?5:4;
    expect(pools.map(p=>p.weapon).sort()).toEqual(poolNames.slice().sort());
    expect(pools.every(p=>p.hit.threshold===threshold&&p.hit.rolls.length>0&&p.hit.rolls.every(d=>d===4)
      &&p.hit.successes?.every(x=>x===(threshold===4)))).toBe(true);
    expect(read().scores?.[1]?.cp).toBe(points-Number(paid));
    await liveBlocked(a,live,use(),/Parasitic Payload/);
    for(const seat of [a,b]){
      await expect(seat.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      const r=await seat.request.get('/api/rooms/'+live.current().code+'/replay');expect(r.ok()).toBe(true);
      const end=(await r.json()).events.at(-1).after;
      expect(end.lastShot.dicePools.map((p:(typeof pools)[number])=>p.hit.threshold)).toEqual([threshold,threshold]);
      expect(end.scores[1].cp).toBe(points-Number(paid));
    }
    if(mode==='cover paid'){
      await clearAttackResults(a,b);
      const target=read().models!.find(m=>m.owner===2&&m.wounds>0)!;
      await expectShotE(a,b,live,{type:'proposeShot',attacker:friendly[3].id,target:target.id,weapon:indexes[0]});
      expect(read().lastShot!.dicePools![0].hit.threshold).toBe(5);
    }
    console.log('PAYLOAD44',JSON.stringify({mode,threshold,cp:read().scores?.[1]?.cp}));
  });
});

for(const mode of ['paid and enemy retakes','paid and owner leaves','unpaid','tie','Battle-shock','0 CP','wrong detachment'] as const)
test('ФРАКЦИЯ-45 · СТРАТ-33 Synaptic Micronodes · '+mode,async({browser,baseURL})=>{
  test.setTimeout(90000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const row=(name:string,number:number,weapon:string)=>({name,number,weapons:[{name:weapon,number:1}]});
  const get=async(name:string,models:Record<string,ReturnType<typeof row>>)=>(await prepareRoster({armyData:{card:{name,models:{models}}}}))[0];
  const claw='Tyranid Warrior claws and talons';
  const [warriors,lictor]=await Promise.all([
    get('Tyranid Warriors with Melee Bio-weapons',{prime:row('Tyranid Prime',1,claw),squad:row('Tyranid Warrior',2,claw)}),
    get('Lictor',{one:row('Lictor',1,'Lictor claws and talons')}),
  ]);
  expect(warriors.models.map(p=>p.oc)).toEqual([2,2]);
  const points=mode==='0 CP'?0:2, paid=mode.startsWith('paid'), tied=mode==='tie';
  const layout={...plain,objectives:[{name:'Альфа',marker:{x:28,y:19}},{name:'Бета',marker:{x:28,y:20.3}},
    {name:'Гамма',marker:{x:45,y:19}}]};
  const s=seed([warriors,lictor],[warriors],[20,20,20,45,...Array(3).fill(tied?31:36)],{
    round:2,phase:1,layout,armyFactions:{1:'Tyranids',2:'Tyranids'},
    rosterDetachments:{1:[mode==='wrong detachment'?'Invasion Fleet':'Warrior Bioform Onslaught']},
    scores:{1:cp(points),2:cp(2)},objectiveState:layout.objectives.map(()=>({controller:null})),
  });
  expect(s.models).toHaveLength(7);
  s.models!.forEach((m,i)=>{
    m.position!.y=i===3?19:17.0+2.05*(i%4);
    if(i<3&&mode==='Battle-shock')m.battleShocked=true;
  });
  const name='Synaptic Micronodes', use=(unit='1-0',objective=0)=>({type:'useSynapticMicronodes',unit,objective});
  const err=/Synaptic Micronodes/;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot, ctrl=()=>objectiveControlForState(read());
    const move=async(p:Page,owner:1|2,x:number)=>{
      const models=read().models!.filter(m=>m.id.startsWith(owner+'-0-'));
      await liveOK(p,live,{type:'reformUnit',id:models[0].id,moves:models.map(m=>({id:m.id,position:{x,y:m.position!.y}}))});
      expect(read().models!.filter(m=>m.id.startsWith(owner+'-0-')).every(m=>m.position!.x===x)).toBe(true);
    };
    const witness=async(owner:1|2,secured?:1|2)=>{
      expect(read().objectiveState?.[0]?.controller).toBe(owner);
      expect(read().objectiveState?.[0]?.secured).toBe(secured);
      expect(read().objectiveState?.[1]?.secured).toBeUndefined();
      for(const p of [a,b]){
        const marker=p.getByRole('img',{name:/^Альфа ·/});
        if(secured)await expect(marker).toHaveAttribute('aria-label',new RegExp('Закреплена: Игрок '+secured+'$'));
        else await expect(marker).not.toHaveAttribute('aria-label',/Закреплена:/);
        const r=await p.request.get('/api/rooms/'+live.current().code+'/replay');expect(r.ok()).toBe(true);
        const end=(await r.json()).events.at(-1).after;
        expect(end.objectiveState[0].controller).toBe(owner);
        expect(end.objectiveState[0].secured).toBe(secured);
      }
    };
    expect(ctrl()[0].oc[1]).toBe(0);
    await move(a,1,25);
    expect(ctrl()[0].oc).toEqual({1:mode==='Battle-shock'?0:6,2:tied?6:0});
    await liveBlocked(a,live,use(),err);
    await liveOK(a,live,{type:'request'});
    await liveBlocked(b,live,use(),err);
    await liveBlocked(a,live,use('1-1',2),err);
    await liveBlocked(a,live,use('1-0',2),err);
    if(paid){
      const collapse=a.getByRole('button',{name:'К выбору отрядов на карте',exact:true});
      await expect(collapse).toBeVisible();
      await collapse.click();
      await a.getByRole('button',{name:name+' · 1 CP',exact:true}).first().click();
      const chooser=a.getByRole('dialog',{name,exact:true});
      await expect(chooser.getByRole('button',{name:/Бета · 1 CP/})).toBeVisible();
      await chooser.getByRole('button',{name:/Альфа · 1 CP/}).click();
      await expect.poll(()=>read().scores?.[1]?.cp).toBe(1);
      await witness(1,1);
      await liveBlocked(a,live,use('1-0',1),err);
    }else if(mode!=='unpaid')await liveBlocked(a,live,use(),err);
    expect(read().scores?.[1]?.cp).toBe(points-Number(paid));
    await advanceAuditPhase(a,b,live);
    expect(read().phase).toBe(2);
    await liveBlocked(a,live,use(),err);
    if(!paid){expect(read().objectiveState?.[0]?.secured).toBeUndefined();return;}
    await witness(1,1);
    const retaken=mode==='paid and enemy retakes';
    for(let i=0;i<17;i++){
      if(read().phase===1&&(retaken?read().active===2:read().round===3&&read().active===1))break;
      await advanceAuditPhase(a,b,live);
    }
    expect(read()).toMatchObject({phase:1,active:retaken?2:1});
    if(retaken){
      await move(b,2,31);
      expect(ctrl()[0].oc).toEqual({1:6,2:6});
      await advanceAuditPhase(a,b,live);
      await witness(1,1);
    }else{
      await move(a,1,20);
      expect(ctrl()[0].oc).toEqual({1:0,2:0});
      await advanceAuditPhase(a,b,live);
      await witness(1,1);
      for(let i=0;i<16;i++){
        if(read().phase===1&&read().active===2)break;
        await advanceAuditPhase(a,b,live);
      }
      expect(read()).toMatchObject({phase:1,active:2});
      await move(b,2,31);
      expect(ctrl()[0].oc).toEqual({1:0,2:6});
      await advanceAuditPhase(a,b,live);
      await witness(2);
    }
    console.log('MICRONODES45',JSON.stringify({mode,oc:ctrl()[0].oc,mark:read().objectiveState?.[0]}));
  });
});

for(const mode of ['12','12.05','24','24.05','detection 18','detection 18.05','caster wall','wrong detachment','wrong phase'] as const)
test('ФРАКЦИЯ-46 Signal Flares · '+mode,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {baseDistance,boardModelProfile,hiddenBeyondDetection,sightGeometry,visibleToShooter}=await import('@techlab/protocol');
  const get=async(name:string,model:string,weapon:string,number=1)=>(await prepareRoster({armyData:{card:{name,models:{models:{
    entry:{name:model,number,weapons:[{name:weapon,number}]}
  }}}}}))[0];
  const [scout,gun,termagants]=await Promise.all([
    get('Scout Sentinels','Scout Sentinel','Lascannon'),get('Armoured Sentinels','Armoured Sentinel','Lascannon'),
    get('Termagants','Termagant','Fleshborer',10),
  ]);
  expect(scout.models[0]).toMatchObject({movement:10,wounds:7,footprint:{shape:'round',diameter:80}});
  expect(gun.models[0].weapons?.[0]).toMatchObject({name:'Lascannon',range:48});
  expect(termagants.models[0]).toMatchObject({count:10,wounds:1});
  const conceal=mode.startsWith('detection');
  const phase=mode==='wrong phase'?1:2;
  const terrain=mode==='caster wall'?[{name:'Глухая стена',category:'dense' as const,height:12,polygon:rect(25,18,.6,7),platforms:[]}]:conceal?[{...lightFeature,polygon:rect(33,26,2,1)}]:[];
  const layout={...plain,terrain,terrainAreas:conceal?[rect(30,17,8,16)]:[]};
  const s=seed([scout,gun],[termagants,termagants],[],{phase,phaseOpening:'1:1:'+phase,
    armyFactions:{1:'Astra Militarum',2:'Tyranids'},rosterDetachments:{1:[mode==='wrong detachment'?'Armoured Infantry':'Designation Force']},
    layout,scores:{1:cp(0),2:cp(0)}});
  const [source,shooter,...enemy]=s.models!;
  const marked=enemy[0],other=enemy[10];
  marked.position={x:34,y:21};other.position={x:34,y:30};
  // Two genuine ten-model squads. Only one model in each remains after prior losses.
  for(const m of enemy)if(m!==marked&&m!==other){m.wounds=0;m.position=null;}
  const place=(m:typeof source,y:number,gap:number)=>{
    m.position={x:20,y};
    let lo=1,hi=marked.position!.x;
    for(let i=0;i<45;i++){m.position.x=(lo+hi)/2;if(baseDistance(m,marked)>gap)lo=m.position.x;else hi=m.position.x;}
    m.position.x=hi;
    expect(baseDistance(m,marked)).toBeCloseTo(gap,6);
  };
  const gap=Number.isFinite(Number(mode))?Number(mode):12;
  place(source,21,gap);
  place(shooter,16,mode==='detection 18.05'?18.05:18);
  const geom=(state:Snapshot,m:typeof source)=>sightGeometry(state.layout,state.models??[],m,m.id);
  expect(isHidden(s,marked)).toBe(conceal);
  expect(visibleToShooter(s,source,marked,geom(s,source))).toBe(mode!=='caster wall');
  expect(boardModelProfile(s,source)?.rules?.includes('Signal Flares')).toBe(mode!=='wrong detachment');
  expect(boardModelProfile(s,shooter)?.rules).not.toContain('Signal Flares');
  if(conceal)expect(hiddenBeyondDetection(s,shooter,marked,geom(s,shooter))).toBe(true);
  const permitted=!['24.05','caster wall','wrong detachment','wrong phase'].includes(mode);
  const reason=/Signal Flares/;
  const act={type:'markForTimedEffect',id:source.id,rule:'Signal Flares',target:'2-0',visible:true};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const shot=(m:typeof marked)=>auditShot(m.id,shooter.id);
    const option=a.getByRole('button',{name:'Signal Flares · Termagants',exact:true});
    await a.locator('[data-board-model="'+source.id+'"]').click();
    if(process.env.QA_FLARES_OLD==='1'&&['12.05','24'].includes(mode)){
      await expect(option).toHaveCount(0);
      const answer=await gameCommand(a,live.current().code,act);
      expect(answer).toMatchObject({type:'error',error:expect.stringMatching(reason)});
      expect(now().timedEnemyMarks?.['1-0:Signal Flares']).toBeUndefined();
      console.log('OLD_FLARES46',JSON.stringify({mode,range:baseDistance(source,marked),answer:answer.error}));
      return;
    }
    if(!permitted){
      // For negative geometry isolate the specified squad; the other squad may legitimately be offered.
      await liveBlocked(a,live,act,reason);
      expect(now().timedEnemyMarks?.['1-0:Signal Flares']).toBeUndefined();
      expect(now().scores?.[1]?.cp).toBe(0);
      return;
    }
    await liveBlocked(b,live,act,reason);
    await liveBlocked(a,live,{...act,id:shooter.id},reason);
    if(conceal){
      // Resolve the Sentinel's separate start-of-Shooting prompt without granting any bonus.
      await liveOK(a,live,{type:'markForTimedEffect',id:source.id,rule:'Daring Recon'});
      expect(now().timedEnemyMarks?.['1-0:Daring Recon']?.target).toBeUndefined();
      await liveBlocked(a,live,shot(marked),/видим|обнаружен/i);
    }
    await expect(option.first()).toBeVisible({timeout:1800});
    await option.first().click();
    const key='1-0:Signal Flares';
    await expect.poll(()=>now().timedEnemyMarks?.[key]?.target).toBe('2-0');
    expect(now().scores?.[1]?.cp).toBe(0);
    await liveBlocked(a,live,act,reason);
    if(conceal){
      await liveBlocked(a,live,shot(other),/видим|обнаружен/i);
      if(mode==='detection 18'){
        await liveOK(a,live,shot(marked));
        await confirmAuditShotD(b);
        await finishAllocationsU(a,b,live);
        expect(now().lastShot?.dicePools?.[0]?.weapon).toBe('Lascannon');
        for(const p of [a,b])await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      }else await liveBlocked(a,live,shot(marked),/видим|обнаружен/i);
    }
    for(const p of [a,b]){
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      const after=(await replay.json()).events.at(-1).after;
      expect(after.timedEnemyMarks[key]).toMatchObject({owner:1,target:'2-0',phase:'1:1:2',rule:'Signal Flares'});
      expect(after.scores[1].cp).toBe(0);
      expect(after.lastShot?.sequence).toBe(mode==='detection 18'?1:undefined);
    }
    console.log('FLARES46',JSON.stringify({mode,range:baseDistance(source,marked),shot:now().lastShot?.sequence??null,cp:now().scores?.[1]?.cp}));
  });
});

for(const mode of ['at 18','past 18','wall','wrong phase','wrong detachment','cover bonus','cross Scout','cross Commissar',
  'Commissar','Tempestus','both Flares','Infantry Smoke'] as const)
test('ФРАКЦИЯ-47 Enemy Position Identified · '+mode,async({browser,baseURL})=>{
  test.setTimeout(90000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {baseDistance,terrainCoverForAttack,timedEnemyMarkOptions,visibleToShooter}=await import('@techlab/protocol');
  const row=(name:string,number:number,weapon:string)=>({name,number,weapons:[{name:weapon,number}]});
  const get=async(name:string,models:Record<string,ReturnType<typeof row>>)=>(await prepareRoster({armyData:{card:{name,models:{models}}}}))[0];
  const one=(name:string,model:string,weapon:string,count=1)=>get(name,{entry:row(model,count,weapon)});
  const [scout,gun,term,horma]=await Promise.all([
    one('Scout Sentinels','Scout Sentinel','Lascannon'),one('Armoured Sentinels','Armoured Sentinel','Lascannon'),
    one('Termagants','Termagant','Fleshborer',10),one('Hormagaunts','Hormagaunt','Hormagaunt talons',10),
  ]);
  expect(gun.models[0].weapons?.[0]).toMatchObject({name:'Lascannon',hit:4});
  const cross=mode==='cross Scout'||mode==='cross Commissar';
  const sourceB=cross?await one('Commissar','Commissar','Bolt pistol'):scout;
  const sourceA=mode==='Commissar'?await one('Commissar','Commissar','Bolt pistol'):
    mode==='Tempestus'?await get('Militarum Tempestus Command Squad',{
      leader:row('Tempestor Prime',1,'Hot-shot laspistol'),companions:row('Tempestus Scion',4,'Hot-shot lasgun'),
    }):mode==='Infantry Smoke'?await get('Cadian Recon Squad',{
      leader:row('Recon Sergeant',1,'Lasgun'),squad:row('Recon Trooper',9,'Lasgun'),
    }):scout;
  const det=cross?['Designation Force','Abhuman Auxiliaries']:
    [mode==='Commissar'?'Abhuman Auxiliaries':mode==='Tempestus'?'Bridgehead Strike':
      mode==='wrong detachment'?'Armoured Infantry':'Designation Force'];
  const cover=mode==='cover bonus';
  const terrain=cover?[{...lightFeature,polygon:rect(34,26,2,1)}]:mode==='wall'?
    [{name:'Глухая стена',category:'dense' as const,height:12,polygon:rect(24,18,.6,7),platforms:[]}]:[];
  const phase=mode==='wrong phase'?1:2;
  const s=seed([sourceA,sourceB,gun,gun],[term,horma],[],{
    phase,phaseOpening:'1:1:'+phase,armyFactions:{1:'Astra Militarum',2:'Tyranids'},
    rosterDetachments:{1:det},layout:{...plain,terrain,terrainAreas:cover?[rect(30,17,8,17)]:[]},
    scores:{1:cp(0),2:cp(0)},
  });
  const unit=(key:string)=>s.models!.filter(m=>m.id.startsWith(key+'-'));
  const [src,otherSrc,shooter,otherGun,near,far]=['1-0','1-1','1-2','1-3','2-0','2-1'].map(key=>unit(key)[0]);
  near.position={x:34,y:21};far.position={x:34,y:30};
  for(const m of [...unit('2-0').slice(1),...unit('2-1').slice(1)]){m.wounds=0;m.position=null;}
  const place=(m:typeof src,y:number,target:typeof near,gap:number)=>{
    m.position={x:20,y};let lo=1,hi=target.position!.x;
    for(let i=0;i<45;i++){m.position.x=(lo+hi)/2;if(baseDistance(m,target)>gap)lo=m.position.x;else hi=m.position.x;}
    m.position.x=hi;expect(baseDistance(m,target)).toBeCloseTo(gap,6);
  };
  const gap=mode==='past 18'?18.05:cover?10:18;
  place(src,21,near,gap);
  if(mode==='Tempestus'||mode==='Infantry Smoke'){
    const p=src.position!;
    if(mode==='Infantry Smoke'){
      expect(unit('1-0')).toHaveLength(10);
      expect(src.keywords).toEqual(expect.arrayContaining(['INFANTRY','SMOKE','ASTRA MILITARUM']));
    }
    unit('1-0').slice(1).forEach((m,i)=>m.position={x:p.x-1.2*(1+Math.floor(i/3)),y:p.y+1.2*((i%3)-1)});
  }
  place(otherSrc,30,far,10);
  unit('1-1').slice(1).forEach((m,i)=>m.position={x:otherSrc.position!.x-1.14*(i+1),y:30});
  place(shooter,17,near,8);place(otherGun,34,far,8);
  expect(visibleToShooter(s,src,near)).toBe(mode!=='wall');
  if(cover){
    expect(isHidden(s,near)).toBe(true);
    expect(visibleToShooter(s,shooter,near)).toBe(true);
    expect(visibleToShooter(s,otherGun,far)).toBe(true);
    expect(terrainCoverForAttack(s,shooter,[near])).toBe(true);
    expect(terrainCoverForAttack(s,otherGun,[far])).toBe(true);
  }
  const name='Enemy Position Identified',reason=/Enemy Position Identified/;
  const act=(m=src,target=near)=>({type:'markForTimedEffect',id:m.id,rule:name,
    target:target.id.split('-').slice(0,2).join('-'),visible:true});
  const opt=(p:Page,target=near)=>p.getByRole('button',{name:name+' · '+target.unit,exact:true});
  const chooseModel=async(p:Page,m:typeof src)=>p.locator('[data-board-model="'+m.id+'"]').click();
  const key='1:'+name;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const resolve=async(m:typeof src)=>{
      if(timedEnemyMarkOptions(now(),1,m.id).some(o=>o.rule.rule==='Daring Recon'))
        await liveOK(a,live,{type:'markForTimedEffect',id:m.id,rule:'Daring Recon'});
    };
    if(phase===2){await resolve(src);await resolve(otherSrc);}
    await chooseModel(a,src);
    if(process.env.QA_EPI_OLD==='1'||['past 18','wall','wrong phase','wrong detachment'].includes(mode)){
      await expect(opt(a)).toHaveCount(0);
      await liveBlocked(a,live,act(),reason);
      expect(now().timedEnemyMarks?.[key]).toBeUndefined();
      console.log('EPI47 blocked',JSON.stringify({mode,baseline:process.env.QA_EPI_OLD==='1',gap:baseDistance(src,near)}));
      if(cover){
        await liveOK(a,live,auditShot(near.id,shooter.id));
        await confirmAuditShotD(b);await finishAllocationsU(a,b,live);
        const got=now().lastShot?.dicePools?.[0].hit;
        expect(got).toMatchObject({threshold:5});
        if(process.env.QA_DICE_MODE==='counterpredation-four')expect(got?.successes).toEqual(got?.rolls.map(()=>false));
      }
      return;
    }
    const [user,target,following,followingTarget]=mode==='cross Commissar'?[otherSrc,far,src,near]:[src,near,otherSrc,far];
    await liveBlocked(b,live,act(user,target),reason);
    await liveBlocked(a,live,act(shooter,target),reason);
    if(mode==='cross Commissar')await chooseModel(a,user);
    await expect(opt(a,target)).toBeVisible();
    await opt(a,target).click();
    await expect.poll(()=>now().timedEnemyMarks?.[key]?.target).toBe(act(user,target).target);
    await liveBlocked(a,live,act(user,target),reason);
    await chooseModel(a,following);
    await expect(opt(a,followingTarget)).toHaveCount(0);
    await liveBlocked(a,live,act(following,followingTarget),reason);
    expect(now().scores?.[1]?.cp).toBe(0);
    if(mode==='both Flares'){
      for(const [watcher,victim] of [[src,near],[otherSrc,far]] as const){
        await chooseModel(a,watcher);
        await expect(a.getByRole('button',{name:'Signal Flares · '+victim.unit,exact:true})).toBeVisible();
        await a.getByRole('button',{name:'Signal Flares · '+victim.unit,exact:true}).click();
        await expect.poll(()=>now().timedEnemyMarks?.[watcher.id.split('-').slice(0,2).join('-')+':Signal Flares']?.target)
          .toBe(act(watcher,victim).target);
      }
    }
    if(cover){
      for(const [gun,target,threshold] of [[shooter,near,4],[otherGun,far,5]] as const){
        const sequence=(now().lastShot?.sequence??0)+1;
        await liveOK(a,live,auditShot(target.id,gun.id));
        await confirmAuditShotD(b);await finishAllocationsU(a,b,live,sequence);
        const pool=now().lastShot!.dicePools![0];
        expect(pool.weapon).toBe('Lascannon');
        expect(pool.target).toBe(target.unit);
        expect(pool.hit.threshold).toBe(threshold);
        if(process.env.QA_DICE_MODE==='counterpredation-four'){
          expect(pool.hit.rolls.length).toBeGreaterThan(0);
          expect(pool.hit.rolls.every(d=>d===4)).toBe(true);
          expect(pool.hit.successes).toEqual(pool.hit.rolls.map(()=>threshold===4));
        }
        for(const page of [a,b]){
          await expect(page.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
          const resp=await page.request.get('/api/rooms/'+live.current().code+'/replay');expect(resp.ok()).toBe(true);
          const after=(await resp.json()).events.at(-1).after;
          expect(after.lastShot.sequence).toBe(sequence);
          expect(after.lastShot.dicePools[0].hit.threshold).toBe(threshold);
        }
        await clearAttackResults(a,b);
      }
    }
    for(const p of [a,b]){
      const response=await p.request.get('/api/rooms/'+live.current().code+'/replay');expect(response.ok()).toBe(true);
      const after=(await response.json()).events.at(-1).after;
      expect(after.timedEnemyMarks[key]).toMatchObject({owner:1,rule:name,phase:'1:1:2',target:act(user,target).target});
      expect(after.scores[1].cp).toBe(0);
    }
    console.log('EPI47',JSON.stringify({mode,source:user.name,det,target:target.unit,gap:baseDistance(user,target),cp:now().scores?.[1]?.cp}));
  });
});

test('ФРАКЦИЯ-47 Enemy Position Identified · обе армии и новая фаза',async({browser,baseURL})=>{
  test.setTimeout(90000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {smokescreenOptions,timedEnemyMarkEffects}=await import('@techlab/protocol');
  const scout=(await prepareRoster({armyData:{card:{name:'Scout Sentinels',models:{models:{
    one:{name:'Scout Sentinel',number:1,weapons:[{name:'Lascannon',number:1}]}
  }}}}}))[0];
  const s=seed([scout],[scout],[22,35],{
    phase:2,phaseOpening:'1:1:2',armyFactions:{1:'Astra Militarum',2:'Astra Militarum'},
    rosterDetachments:{1:['Designation Force'],2:['Designation Force']},scores:{1:cp(0),2:cp(0)},
  });
  const name='Enemy Position Identified';
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const phases=async()=>{
      for(let i=0;i<5;i++){
        const defence=now().active===1?2:1;
        if(now().models?.some(m=>smokescreenOptions(now(),defence,m.id)))
          await liveOK(defence===1?a:b,live,{type:'resolveSmokescreen'});
        await advanceAuditPhase(a,b,live);
      }
      expect(now().phase).toBe(2);
    };
    const use=async(seat:Seat)=>{
      const page=seat===1?a:b,target=seat===1?'2-0':'1-0',id=seat+'-0-0-0';
      expect(now().active).toBe(seat);
      await liveOK(page,live,{type:'markForTimedEffect',id,rule:'Daring Recon'});
      const mark={type:'markForTimedEffect',id,rule:name,target,visible:true};
      const model=now().models!.find(m=>m.id===id)!;
      expect(timedEnemyMarkEffects(now(),model,target+'-0-0',false).has('denyCover')).toBe(false);
      await liveOK(page,live,mark);
      expect(timedEnemyMarkEffects(now(),model,target+'-0-0',false).has('denyCover')).toBe(true);
      await liveBlocked(page,live,mark,/Enemy Position Identified/);
      expect(now().timedEnemyMarks?.[seat+':'+name]).toMatchObject({owner:seat,target,phase:[now().round,seat,2].join(':')});
    };
    await use(1);await phases();await use(2);await phases();await use(1);
    expect(now().round).toBe(2);
    for(const p of [a,b]){
      const r=await p.request.get('/api/rooms/'+live.current().code+'/replay');expect(r.ok()).toBe(true);
      const after=(await r.json()).events.at(-1).after;
      expect(after.timedEnemyMarks['1:'+name]).toMatchObject({owner:1,phase:'2:1:2',target:'2-0'});
      expect(after.timedEnemyMarks['2:'+name]).toMatchObject({owner:2,phase:'1:2:2',target:'1-0'});
    }
  });
});

for(const [mode,gap] of [['exact',8],['fraction',8.05],['nine',9],['control',9.2],['finder',8.5],['manual-ui',8.5],['skip-life',8.5],['two-life',8.5],['no-unit-life',8.5],['ground-life',8.5],['far-ground-life',8.5]] as const)
test((mode.endsWith('-life')?'ФРАКЦИЯ-49 Cult Ambush · срок жизни · ':'ФРАКЦИЯ-48 Cult Ambush · создание маркера · ')+mode,async({browser,baseURL})=>{
  test.skip(process.env.QA_DICE_MODE!=='gsc-ambush','Изолированные кубы для подтверждённой гибели отряда');
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {baseDistance,cultAmbushMarkerToken}=await import('@techlab/protocol');
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const catalog=async(name:string,models:Record<string,ReturnType<typeof row>>)=>(await prepareRoster({armyData:{card:{name,models:{models}}}}))[0];
  const [target,valiant,warglaive]=await Promise.all([
    catalog('Acolyte Hybrids with Autopistols',{
      leader:row('Acolyte Leader',1,'Autopistol','Cult claws and knife'),
      rank:row('Acolyte Hybrid',4,'Autopistol','Cult claws and knife'),
    }),
    catalog('Knight Valiant',{a:row('Knight Valiant',1,'Conflagration cannon')}),
    catalog('Armiger Warglaive',{a:row('Armiger Warglaive',1,'Thermal spear')}),
  ]);
  const gun=valiant.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='conflagration cannon');
  expect(gun).toBeGreaterThanOrEqual(0);
  expect(valiant.models[0].weapons![gun]).toMatchObject({range:18,keywords:expect.arrayContaining(['Torrent'])});
  expect(target.models.every(m=>m.rules?.includes('Cult Ambush'))).toBe(true);
  const s=seed([target],[valiant,warglaive],[20,20,20,20,20,14,40],{
    phase:2,round:1,active:2,firstPlayer:2,armyFactions:{1:'Genestealer Cults',2:'Imperial Knights'},
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{
      1:{pointLimit:1000,reserves:[],passengers:[]},2:{pointLimit:1000,reserves:[],passengers:[]},
    }},layout:plain,scores:{1:cp(0),2:cp(0)},
  });
  for(const [i,m] of s.models!.slice(0,5).entries())m.position={x:22+Math.floor(i/3)*1.5,y:13+(i%3)*1.5};
  const [shooter,observer]=s.models!.filter(m=>m.owner===2);
  shooter.position={x:14,y:14};
  const marker={x:30,y:22}, token=cultAmbushMarkerToken(1,marker);
  expect([observer.shape,observer.name]).toEqual(['round','Armiger Warglaive']);
  observer.position={x:marker.x+gap+(observer.diameter+token.diameter)/50.8,y:marker.y};
  expect(baseDistance(token,observer)).toBeCloseTo(gap,7);
  expect(baseDistance(token,shooter)).toBeGreaterThan(10);
  if(mode==='two-life')s.cultAmbush={points:{1:6},units:{},offers:[],markers:{'legacy':{owner:1,position:{x:32,y:34},movementTurn:4}}};
  const old=process.env.QA_CULT_RADIUS_BASELINE==='1';
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveOK(b,live,auditShotW(gun,'1-0-0-0',shooter.id));
    await confirmAuditShotD(a);
    await finishAllocationsU(a,b,live);
    expect(now().models!.filter(m=>m.id.startsWith('1-0-')).every(m=>m.wounds===0)).toBe(true);
    expect(now().lastShot?.dicePools?.[0].weapon).toBe('Conflagration cannon');
    expect(now().cultAmbush?.offers.find(e=>e.unit==='1-0')).toMatchObject({cost:2,owner:1});
    await expect(a.getByText('2 / 6 Resurgence',{exact:true})).toBeVisible();
    await expect(b.getByText('Соперник решает, применять ли Cult Ambush',{exact:true})).toBeVisible();
    await clearAttackResults(a,b);
    const manual=(position?:typeof marker)=>({type:'resolveCultAmbush',unit:'1-0',use:true,...(position?{marker:position}:{})});
    const place=a.getByRole('button',{name:'Поставить маркер Cult Ambush',exact:true});
    await expect(place).toBeEnabled();
    await expect(a.getByRole('button',{name:'Вернуть в резерв без маркера',exact:true})).toBeDisabled();
    await liveBlocked(a,live,manual(),/поставьте маркер|размест|допустим|свободн|есть позици/i);
    await liveBlocked(b,live,manual(marker),/Cult Ambush|решение/i);
    if(mode==='exact'||old&&(mode==='fraction'||mode==='nine'||mode==='manual-ui')){
      await liveBlocked(a,live,manual(marker),old?/дальше 9″/:/дальше 8″/);
      expect(now().cultAmbush?.points[1]).toBe(6);
      expect(Object.keys(now().cultAmbush?.markers??{})).toHaveLength(0);
      expect(Object.keys(now().cultAmbush?.units??{})).toHaveLength(0);
      expect(now().cultAmbush?.offers).toHaveLength(1);
      await liveOK(a,live,manual({x:marker.x-2,y:marker.y}));
    }else if(mode==='finder'){
      await place.click();
      await a.getByRole('button',{name:'Поставить в найденной позиции',exact:true}).click();
    }else if(mode==='manual-ui'){
      await place.click();
      const field=a.getByLabel('Игровое поле'),box=(await field.boundingBox())!;
      await field.click({position:{x:box.width*marker.x/60,y:box.height*marker.y/44}});
    }else{
      await liveOK(a,live,manual(marker));
    }
    await expect.poll(()=>now().cultAmbush?.offers.length).toBe(0);
    const records=Object.entries(now().cultAmbush!.markers);
    expect(records).toHaveLength(mode==='two-life'?2:1);
    const [key,{position}]=records.find(([k])=>k!=='legacy')!,actualGap=baseDistance(cultAmbushMarkerToken(1,position),observer);
    if(mode==='finder'&&old){
      expect(position).not.toEqual(marker);
      expect(actualGap).toBeGreaterThan(9);
    }else if(mode==='manual-ui'&&!old){
      expect(position.x).toBeCloseTo(marker.x,1);
      expect(position.y).toBeCloseTo(marker.y,1);
      expect(actualGap).toBeGreaterThan(8);
      expect(actualGap).toBeLessThan(9);
    }else if(mode!=='exact'&&!(old&&(mode==='fraction'||mode==='nine'||mode==='manual-ui'))){
      expect(position).toEqual(marker);
      expect(actualGap).toBeCloseTo(gap,7);
    }
    expect(now().cultAmbush?.points[1]).toBe(4);
    const [fresh]=Object.keys(now().cultAmbush!.units);
    const clones=now().models!.filter(m=>m.id.startsWith(fresh+'-'));
    expect(clones).toHaveLength(5);
    expect(clones.every(m=>!m.position&&m.wounds===m.maxWounds)).toBe(true);
    await liveBlocked(a,live,manual(marker),/Cult Ambush|решение/i);
    for(const p of [a,b]){
      const visible=p.getByLabel('Игровое поле').getByLabel('Маркер Cult Ambush',{exact:true});
      await expect(visible.first()).toBeVisible();
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBeTruthy();
      const after=(await replay.json()).events.at(-1).after;
      expect(after.cultAmbush.markers[key].position).toEqual(position);
      expect(after.cultAmbush.points[1]).toBe(4);
    }
    if(mode.endsWith('-life')){
      const baseline=process.env.QA_CULT_LIFE_BASELINE==='1';
      const end=(active:number,round:number)=>now().active===active&&now().round===round&&now().phase===1;
      const until=async(predicate:()=>boolean)=>{for(let i=0;i<14&&!predicate();i++)await advanceAuditPhase(a,b,live);expect(predicate()).toBe(true);};
      if(mode==='no-unit-life'){
        await until(()=>end(1,1));
        await liveOK(a,live,{type:'arriveUnit',id:clones[0].id,placements:clones.map((m,i)=>({
          id:m.id,position:{x:3+(i%2)*1.4,y:32+Math.floor(i/2)*1.4}
        }))});
        expect(now().arrivals?.[fresh]?.method).toBe('reserve');
      }
      await until(()=>end(2,2));
      const oldRecord=now().cultAmbush!.markers[key];
      expect(oldRecord).toMatchObject({position,movementTurn:4});
      const gapBefore=baseDistance(cultAmbushMarkerToken(1,position),now().models!.find(m=>m.id===observer.id)!);
      if(mode==='ground-life'||mode==='far-ground-life'){
        expect(gapBefore).toBeCloseTo(8.5,6);
        const x=observer.position!.x;
        const offset=mode==='ground-life'?.5:.45;
        await liveOK(b,live,{type:'reformUnit',id:observer.id,moves:[{id:observer.id,position:{x:x-offset,y:observer.position!.y}}]});
        if(mode==='ground-life')expect(now().cultAmbush?.markers[key]).toBeUndefined();
        else expect(now().cultAmbush?.markers[key]).toEqual(oldRecord);
      }
      await liveOK(b,live,{type:'request'});
      for(const [seat,p] of [[1,a],[2,b]] as const){
        const pending=now().pending;
        if(pending?.type==='transition'&&!pending.reaction&&!pending.approvals.includes(seat))await liveOK(p,live,{type:'approve'});
      }
      const skip={type:'skipCultAmbushIngress',marker:key};
      const markerCount=(p:Page)=>p.getByLabel('Игровое поле').getByLabel('Маркер Cult Ambush',{exact:true});
      if(mode==='ground-life'||mode==='no-unit-life'&&!baseline){
        expect(now().cultAmbush?.ingress).toBeUndefined();
        await liveBlocked(a,live,skip,/Cult Ambush/);
      }else{
        expect(now().cultAmbush?.ingress).toBe(1);
        if(mode==='no-unit-life')await expect(a.getByRole('button',{name:/Маркер 1 · выбрать/})).toBeDisabled();
        await liveBlocked(b,live,skip,/Cult Ambush/);
        if(mode==='two-life')await liveOK(a,live,skip);
        else await a.getByRole('button',{name:'Пропустить маркер 1',exact:true}).click();
        await expect.poll(()=>now().cultAmbush?.markers[key]?.declined??!now().cultAmbush?.markers[key]).toBe(true);
        if(mode==='two-life'){
          expect(now().cultAmbush?.ingress).toBe(1);
          const place=now().cultAmbush!.markers.legacy.position;
          const offsets=[[64/50.8+.02,0],[-1.3,0],[0,-1.4],[0,1.4],[-1.35,-1.35]];
          const ingress={type:'arriveUnit',id:clones[0].id,placements:clones.map((m,i)=>({
            id:m.id,position:{x:place.x+offsets[i][0],y:place.y+offsets[i][1]}
          }))};
          await liveBlocked(a,live,{...ingress,cultMarker:key},/Cult Ambush/);
          await liveOK(a,live,{...ingress,cultMarker:'legacy'});
          expect(now().cultAmbush?.markers.legacy).toBeUndefined();
          expect(now().models!.filter(m=>m.id.startsWith(fresh+'-')).every(m=>m.position)).toBe(true);
        }
      }
      const remains=mode!=='ground-life'&&!baseline;
      expect(!!now().cultAmbush?.markers[key]).toBe(remains);
      if(remains)expect(now().cultAmbush!.markers[key]).toMatchObject(oldRecord);
      await liveBlocked(a,live,skip,/Cult Ambush/);
      if(now().phase===1)await advanceAuditPhase(a,b,live);
      expect(now().phase).toBe(2);
      for(const p of [a,b]){
        await expect(markerCount(p)).toHaveCount(remains?1:0);
        const res=await p.request.get('/api/rooms/'+live.current().code+'/replay');
        expect(res.ok()).toBeTruthy();
        const after=(await res.json()).events.at(-1).after;
        expect(!!after.cultAmbush.markers[key]).toBe(remains);
        expect(after.cultAmbush.points[1]).toBe(4);
      }
      console.log('CULT_LIFE49',JSON.stringify({mode,baseline,remains,phase:now().phase}));
      return;
    }
    console.log('CULT_RADIUS48',JSON.stringify({mode,baseline:old,gap,position,actualGap,cost:2,remaining:4}));
  });
});

for(const mode of ['five','ten specialist first','ten specialist last','explicit','mark at 18','mark past 18'] as const)
test('ФРАКЦИЯ-51 Ratlings · '+mode,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {baseDistance}=await import('@techlab/protocol');
  const ordinary={name:'Ratling Sniper',number:mode==='five'?5:9,weapons:[
    {name:'Sniper rifle',number:mode==='five'?5:9},{name:'Close combat weapon',number:mode==='five'?5:9}]};
  const special={name:'Ratling Sniper',number:1,weapons:[{name:'Tankstopper rifle',number:1},{name:'Close combat weapon',number:1}],
    ...(mode==='explicit'?{base:{shape:'round',w:30,h:30}}:{})};
  const first=mode==='ten specialist first';
  const members=mode==='five'?{ordinary}:first?{special,ordinary}:{ordinary,special};
  const payload={detachments:['Abhuman Auxiliaries'],armyData:{c:{name:'Ratlings',points:mode==='five'?60:100,models:{models:members}}}};
  const size=(m:Roster[number]['models'][number])=>m.footprint?.shape==='round'?m.footprint.diameter:null;
  const desired=mode==='five'?[25]:first?[28.5,25]:[25,mode==='explicit'?30:28.5];
  let roster:Roster=[];
  await room(browser,baseURL!,initial,async(a,b,live)=>{
    const response=a.waitForResponse(r=>r.url().endsWith('/roster-file'));
    await a.getByLabel('Открыть JSON ростера').setInputFiles({name:'ratlings.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
    const reply=await response; expect(reply.ok()).toBeTruthy();
    ({roster}=await reply.json());
    console.log('RATLINGS51',mode,JSON.stringify(roster[0].models.map(m=>[m.count,size(m),m.weapons?.map(w=>w.name)])));
    if(process.env.QA_RATLINGS_OLD==='1'){
      expect(roster[0].models.map(size)).toEqual(mode==='five'?[null]:mode==='explicit'?[null,30]:[null,null]);
      return;
    }
    expect(roster[0].models.map(size)).toEqual(desired);
    expect(roster[0].models.reduce((n,m)=>n+m.count,0)).toBe(mode==='five'?5:10);
    if(mode!=='five')expect(roster[0].models.find(m=>m.weapons?.some(w=>w.name.toLowerCase()==='tankstopper rifle'))?.count).toBe(1);
    const sizes=a.getByLabel('Диаметр, мм',{exact:true});
    for(let i=0;i<desired.length;i++)await expect(sizes.nth(i)).toHaveValue(String(desired[i]));
    const invalid=await a.locator('.roster-form :invalid').evaluateAll(els=>els.map(e=>[e.tagName,e.parentElement?.textContent,(e as HTMLInputElement).validationMessage]));
    expect(invalid).toEqual([]);
    await a.getByRole('button',{name:'Подтвердить ростер',exact:true}).click();
    await expect.poll(async()=>live.current().snapshot.armies?.[1]?.[0]?.models.map(size) ??
      (await a.getByRole('alert').allTextContents()).join(' / ')).toEqual(desired);
    await b.reload();
    await expect(b.getByText('На связи',{exact:true})).toBeVisible();
    const replay=await b.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(replay.ok()).toBeTruthy();
    expect((await replay.json()).events.at(-1).after.armies[1][0].models.map(size)).toEqual(desired);
  });
  if(process.env.QA_RATLINGS_OLD==='1'||!mode.startsWith('mark'))return;
  const [term]=await prepareRoster({armyData:{c:{name:'Termagants',models:{models:{m:{name:'Termagant',number:10,weapons:[{name:'Fleshborer',number:10}]}}}}}});
  const s=seed(roster,[term],[],{phase:2,phaseOpening:'1:1:2',armyFactions:{1:'Astra Militarum',2:'Tyranids'},
    rosterDetachments:{1:['Abhuman Auxiliaries']},scores:{1:cp(0),2:cp(0)}});
  const rats=s.models!.filter(m=>m.owner===1), targets=s.models!.filter(m=>m.owner===2);
  const source=rats.find(m=>m.width===28.5)!;
  expect(rats.map(m=>m.width).sort()).toEqual([...Array(9).fill(25),28.5]);
  const target=targets[0], limit=mode==='mark at 18'?18:18.05;
  target.position={x:34,y:18};targets.slice(1).forEach(m=>{m.wounds=0;m.position=null;});
  const sx=34-limit-(source.width+target.width)/50.8;
  source.position={x:sx,y:18};
  rats.filter(m=>m!==source).forEach((m,i)=>{m.position={x:sx-1.3*(1+Math.floor(i/3)),y:18+1.3*((i%3)-1)};});
  expect(baseDistance(source,target)).toBeCloseTo(limit,6);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const sel='[data-board-model="'+source.id+'"]';
    for(const p of [a,b])await expect(p.locator(sel)).toBeVisible();
    await a.locator(sel).click();
    const rule='Enemy Position Identified',key='1:'+rule;
    const button=a.getByRole('button',{name:rule+' · '+target.unit,exact:true});
    if(limit===18){
      await button.click();
      await expect.poll(()=>live.current().snapshot.timedEnemyMarks?.[key]?.target).toBe('2-0');
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
    }else{
      await expect(button).toHaveCount(0);
      await liveBlocked(a,live,{type:'markForTimedEffect',id:source.id,rule,target:'2-0',visible:true},/Enemy Position Identified/);
    }
    for(const p of [a,b]){
      const res=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(res.ok()).toBe(true);
      const events=(await res.json()).events;
      if(limit===18)expect(events.at(-1).after.timedEnemyMarks[key].target).toBe('2-0');
    }
  });
});

test('ФРАКЦИЯ-52 Ratlings · браузерный выбор замороженного Listhammer',async({browser,baseURL})=>{
  test.skip(!process.env.QA_RATLINGS_INPUT,'Server must use the frozen fixture, never the live endpoint');
  const mode=process.env.QA_RATLINGS_INPUT;
  const rejected=mode==='ambiguous'||process.env.QA_RATLINGS_IMPORT_OLD==='1';
  const context=await browser.newContext({baseURL});
  try {
    const page=await context.newPage();
    await page.goto('/');
    await page.getByText('Играть против локального Codex',{exact:true}).click();
    const seen=page.waitForResponse(r=>r.url().endsWith('/api/create')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Случайный ростер с Listhammer',exact:true}).click();
    const response=await seen;
    expect(response.status()).toBe(rejected?503:200);
    const data=await response.json();
    if(rejected){
      await expect(page.getByRole('dialog',{name:'Ошибка игры'}).getByRole('alert')).toContainText('не нашлось списка');
      expect(data.code).toBeUndefined();
      return;
    }
    expect(data.rosterSource).toEqual({id:'ratlings-frozen-browser-52',faction:'Astra Militarum'});
    await expect(page.getByText('Соперник: локальный Codex',{exact:true})).toBeVisible();
    await expect(page.getByText(/Ростер соперника · Astra Militarum/)).toBeVisible();
    const live=await connect(context.request,baseURL!,data.code);
    try {
      const unit=()=>live.current().snapshot.armies?.[2]?.find(u=>u.name==='Ratlings');
      await expect.poll(()=>unit()?.models.length).toBe(2);
      expect(unit()?.ratlingBattlemutt).toBe(true);
      expect(unit()?.models.map(m=>[m.count,m.footprint?.shape==='round'?m.footprint.diameter:null])).toEqual([[9,25],[1,28.5]]);
      expect(unit()?.models[1].weapons?.some(w=>w.name==='Tankstopper rifle')).toBe(true);
      const replay=await context.request.get('/api/rooms/'+data.code+'/replay');
      expect(replay.ok()).toBe(true);
      const timeline=await replay.json();
      expect(timeline.events.at(-1).after.armies[2].find((u:{name:string})=>u.name==='Ratlings').ratlingBattlemutt).toBe(true);
      console.log('RATLINGS52',JSON.stringify({mode,models:10,tankstoppers:1,battlemutt:true}));
    }finally{live.close();}
  }finally{await context.close();}
});

const design53=['Designation Force','Recon Element'];
const dark53=['Darkflight Pursuit','Ironstorm Spearhead'];
const cadian53={armyData:{u:{name:'Cadian Castellan',points:55,models:{models:{
  m:{name:'Cadian Castellan',number:1,weapons:[{name:'Laspistol',number:1},{name:'Chainsword',number:1}]}
}}}}};
for(const mode of ['Astra Recon allowed','Astra Abhuman conflict','Dark Angels Ironstorm conflict'] as const)
test('ФРАКЦИЯ-53 выбор детачментов · '+mode,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const guard=!mode.startsWith('Dark');
  const allowed=mode==='Astra Recon allowed'&&process.env.QA_DESIGNATION_OLD!=='1';
  const picks=mode==='Astra Recon allowed'?design53:guard?['Abhuman Auxiliaries','Grizzled Company']:dark53;
  const own=guard?await prepareRoster(cadian53):await prepareRoster({armyData:{u:{name:'Azrael',models:{models:{
    m:{name:'Azrael',number:1,weapons:[{name:"Lion’s Wrath",number:1},{name:'The Sword of Secrets',number:1}]}
  }}}}});
  const foe=await prepareRoster({armyData:{u:{name:'Termagants',models:{models:{
    m:{name:'Termagant',number:10,weapons:[{name:'Fleshborer',number:10}]}
  }}}}});
  const start=seed(own,foe,[],{layout:undefined,firstPlayer:undefined,armyFactions:{1:guard?'Astra Militarum':'Dark Angels',2:'Tyranids'},
    rosterDetachments:{1:[],2:['Invasion Fleet']},armyDispositions:{1:['Reconnaissance'],2:['Take and Hold']},models:[]});
  await room(browser,baseURL!,start,async(p,q,live)=>{
    const picker=p.locator('.detachment-picker');
    for(const name of picks) await picker.getByRole('checkbox',{name,exact:true}).check();
    await picker.getByRole('button',{name:'Сохранить детачменты'}).click();
    if(!allowed){
      const tag=mode==='Astra Recon allowed'?'Recon':guard?'Abhuman':'Ironstorm';
      await expect(p.getByRole('dialog',{name:'Ошибка игры'}).getByRole('alert').filter({hasText:'Повторяются уникальные теги детачментов: '+tag})).toBeVisible();
      expect(live.current().snapshot.rosterDetachments?.[1]).toEqual([]);
      console.log('DETACH53',JSON.stringify({mode,picks,tag,rejected:true}));
      return;
    }
    await expect.poll(()=>live.current().snapshot.rosterDetachments?.[1]).toEqual(picks);
    await expect(p.getByRole('button',{name:'Детачменты · '+picks.join(', '),exact:true})).toBeVisible();
    await q.reload();
    const r=await q.request.get('/api/rooms/'+live.current().code+'/detachments');
    expect((await r.json())[1]).toMatchObject({selected:picks,ready:true,conflicts:[]});
    const replay=await q.request.get('/api/rooms/'+live.current().code+'/replay');
    expect((await replay.json()).events.at(-1).after.rosterDetachments[1]).toEqual(picks);
    console.log('DETACH53',JSON.stringify({mode,picks,accepted:true,replay:true}));
  });
});

test('ФРАКЦИЯ-53 выбранный ростер Codex · только комната',async({browser,baseURL})=>{
  const context=await browser.newContext({baseURL});
  context.setDefaultTimeout(6500);
  try{
    const p=await context.newPage(); await p.goto('/');
    await p.getByText('Играть против локального Codex',{exact:true}).click();
    await p.getByRole('button',{name:'Выбрать ростер соперника',exact:true}).click();
    await p.getByLabel('Файл ростера соперника').setInputFiles({name:'castellan.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(cadian53))});
    await p.getByLabel('Детачменты (через запятую)').fill(design53.join(', '));
    await p.getByRole('combobox',{name:'Force Disposition',exact:true}).selectOption('Reconnaissance');
    const created=p.waitForResponse(r=>r.url().endsWith('/api/create')&&r.request().method()==='POST');
    await p.getByRole('button',{name:'Создать партию с этим ростером',exact:true}).click();
    const r=await created; const data=await r.json();
    const old=process.env.QA_DESIGNATION_OLD==='1';
    expect(r.status(),JSON.stringify(data)).toBe(old?422:200);
    if(old){expect(data.error).toContain('Не удалось подтвердить детачменты');expect(data.code).toBeUndefined();return;}
    await expect(p.getByText('Соперник: локальный Codex',{exact:true})).toBeVisible();
    const live=await connect(context.request,baseURL!,data.code);
    try{
      expect(live.current().snapshot.rosterDetachments?.[2]).toEqual(design53);
      expect(live.current().snapshot.armyDispositions?.[2]).toEqual(['Reconnaissance']);
      expect(live.current().snapshot.armies?.[2]?.[0]?.name).toBe('Cadian Castellan');
    }finally{live.close();}
  }finally{await context.close();}
});
