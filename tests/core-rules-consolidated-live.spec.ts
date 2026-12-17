import { readFileSync } from "node:fs";
import pg from 'pg';
import { expect, test, type Page, type Browser } from '@playwright/test';
import { cultAmbushIngressMarkers, baseDistance, canWarCry, inMeleeRange, objectiveControlForState, terrainCoverForAttack, sightGeometry, initial, missionPack, chargeLimit, type Roster, type Snapshot, type Seat } from '@techlab/protocol';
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
  state.layout={...plain,terrainAreas:[area],objectives:[{name:'Контрольная точка',marker:{x:22,y:20},areas:[area]}]};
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
  const state=seed([profile('Первый',['INFANTRY'])],[profile('Второй',['INFANTRY'])],[20,42],{phase:0,round:1});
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
    await liveOK(a,live,{type:'placeModel',id:'1-0-0-0',position:{x:25,y:19}});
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
    for(const p of [b,a])await review(p).getByRole('button',{name:'Завершить ход',exact:true}).click();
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
    await expect.poll(()=>!!live.current().snapshot.attackRollWindow||!!live.current().snapshot.lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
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
      expect(hit.successes).toBeDefined();
      if(hit.successes!.some(Boolean))return;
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
      await expect.poll(()=>{const {pending}=live.current().snapshot;return pending?.type==='shot' && !pending.sigilRetarget;}).toBe(true);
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
  for(let i=0;i<18&&!live.current().snapshot.lastShot;i++){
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
    expect(hit.successes).toEqual(hit.rolls.map(d=>d>=hit.threshold!));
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
  const s=seed([profile('Контрольный атакующий',['INFANTRY'],{weapons:[{...light19,attacks:24,strength:12,ap:-6}]})],[monster],[20,25],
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

test('ОКНА-20 [10.01,10.04] Observer на входе, но не после выстрела; экшен доступен только не стрелявшему',async({browser,baseURL})=>{
  const observer=profile('Pathfinder Team',["T’AU EMPIRE",'INFANTRY'],{rules:['For the Greater Good'],weapons:[shooter]});
  const s=seed([observer,observer,profile('Третий союзник',['INFANTRY'],{weapons:[shooter]})],
    [profile('Цель',['INFANTRY'],{wounds:80})],[12,15,22,29],{phase:1,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const observe={type:'setTauObserver',id:'1-0-0-0',observe:true};
    await liveBlocked(a,live,observe,/в начале своей фазы стрельбы/);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(2);
    expect(live.current().snapshot.phaseOpening).toBe('1:1:2');
    await liveOK(a,live,observe);
    expect(live.current().snapshot.tauGuidance?.observers).toContain('1-0');
    const shoot={type:'proposeShot',attacker:'1-2-0-0',target:'2-0-0-0',weapon:0};
    await liveOK(a,live,shoot);
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(1);
    await liveBlocked(a,live,{...observe,id:'1-1-0-0'},/в начале своей фазы стрельбы/);
    await liveBlocked(a,live,{type:'setUnitAction',id:'1-2-0-0',performing:true},/после стрельбы/i);
    await liveOK(a,live,{type:'setUnitAction',id:'1-1-0-0',performing:true});
    expect(live.current().snapshot.unitActions?.['1-1']).toBeDefined();
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(3);
    await liveBlocked(a,live,{...observe,id:'1-1-0-0'},/в начале своей фазы стрельбы/);
  });
});

for (const distance of [3.01,7.99]) test('ЧАРДЖ-20 [11.02.01] бросок '+distance,async({browser,baseURL})=>{
  test.skip(!process.env.CHARGE_ROLL,'Изолированный контроль кубиков');
  const s=seed([profile('Нападающий',['INFANTRY'])],[profile('Цель',['INFANTRY'])],[20,20+distance],{phase:3,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action={type:'rollCharge',id:'1-0-0-0',targets:['2-0']};
    const move={type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:19+distance,y:19}}]};
    await liveOK(a,live,action);
    const charge=live.current().snapshot.charges!['1-0'];
    const double=process.env.CHARGE_ROLL==='double-one';
    expect(charge.dice.slice().sort()).toEqual(double?[1,1]:[3,4]);
    expect(charge.failed??false).toBe(double);
    if(double){
      await liveBlocked(a,live,move,/чардж|фаза|движен/i);
      expect(live.current().snapshot.models![0].position).toEqual({x:20,y:19});
      await advanceAuditPhase(a,b,live);
      expect(live.current().snapshot.phase).toBe(4);
    } else {
      await liveOK(a,live,move);
      expect(live.current().snapshot.charges!['1-0'].successful).toBe(true);
    }
  });
});

test('ЧАРДЖ-20 [11.02.01] на 7″ нельзя завершить перемещение только к одной из двух целей',async({browser,baseURL})=>{
  test.skip(process.env.CHARGE_ROLL!=='seven','Изолированный контроль кубиков');
  const s=seed([profile('Нападающий',['INFANTRY'])],[profile('Слева',['INFANTRY']),profile('Справа',['INFANTRY'])],
    [20,14,26],{phase:3,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,_b,live)=>{
    await liveOK(a,live,{type:'rollCharge',id:'1-0-0-0',targets:['2-0','2-1']});
    expect(live.current().snapshot.charges!['1-0'].dice.slice().sort()).toEqual([3,4]);
    await liveBlocked(a,live,{type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:15,y:19}}]},/каждой цели чарджа/);
    await liveBlocked(a,live,{type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:25,y:19}}]},/каждой цели чарджа/);
    expect(live.current().snapshot.models![0].position?.x).toBe(20);
    expect(live.current().snapshot.charges!['1-0'].successful).toBeFalsy();
    await liveOK(a,live,{type:'finishCharge',id:'1-0-0-0'});
    expect(live.current().snapshot.charges!['1-0']).toMatchObject({moved:true});
    expect(live.current().snapshot.charges!['1-0'].successful).toBeFalsy();
    expect(live.current().snapshot.models![0].position?.x).toBe(20);
    await advanceAuditPhase(a,_b,live);
    expect(live.current().snapshot.phase).toBe(4);
  });
});

test('СБЛИЖЕНИЕ-20 [12.02,12.03] два отряда активного игрока до ответа и запрет сдвига из контакта',async({browser,baseURL})=>{
  const s=seed([fighter('Красный первый'),fighter('Красный второй')],
    [fighter('Синий первый'),fighter('Синий второй')],[20,33,22.6,35.6],{phase:4,scores:{1:cp(0),2:cp(0)}});
  const move=(id:string,x:number)=>({type:'reformUnit',id,fightMove:'pileIn',moves:[{id,position:{x,y:19}}]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(b,live,move('2-1-0-0',34.5),/очередь|сближ|Pile In|фаз|боевое перемещение/i);
    await liveOK(a,live,move('1-0-0-0',21.6));
    await liveBlocked(b,live,move('2-1-0-0',34.5),/очередь|сближ|Pile In|фаз|боевое перемещение/i);
    await liveOK(a,live,move('1-1-0-0',33.5));
    await liveBlocked(a,live,move('1-1-0-0',34),/уже|сближ|Pile In|фаз|боевое перемещение/i);
    await liveOK(a,live,{type:'passFightMovement',step:'pileIn'});
    await liveBlocked(b,live,move('2-0-0-0',22.65),/контакт/i);
    await liveOK(b,live,move('2-1-0-0',34.5));
    await liveOK(b,live,{type:'passFightMovement',step:'pileIn'});
    expect(live.current().snapshot.fightMovement?.pileIn).toEqual({moved:['1-0','1-1','2-1'],passes:[1,2]});
  });
});

test('СБЛИЖЕНИЕ-20 [12.03] чардживший без контакта: за пределом 5″, больше 3″ и допустимый путь',async({browser,baseURL})=>{
  const s=seed([fighter('Красный без контакта')],[fighter('Ровно 5 дюймов'),fighter('Больше 5 дюймов')],
    [20,26,26.05],{phase:4,charges:{'1-0':{phase:'1:1:3',dice:[3,4],moved:true,successful:true}},scores:{1:cp(0),2:cp(0)}});
  s.models![2].position={x:20,y:25.05};
  const move=(x:number,target='2-0')=>({type:'reformUnit',id:'1-0-0-0',fightMove:'pileIn',pileInTargets:[target],
    moves:[{id:'1-0-0-0',position:{x,y:19}}]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,move(23,'2-1'),/цели|5″|выберите/i);
    await liveBlocked(a,live,move(23.05),/3|лимит|движен/i);
    await liveOK(a,live,move(23));
    expect(live.current().snapshot.models![0].position?.x).toBe(23);
    await liveOK(a,live,{type:'passFightMovement',step:'pileIn'});
    await liveOK(b,live,{type:'passFightMovement',step:'pileIn'});
  });
});

for(const mode of ['два паса','нет оставшихся у соперника','рядом есть цель','после ответа очередь возвращается'] as const)
test('ПАС-20 [12.04.01] '+mode,async({browser,baseURL})=>{
  const near=mode==='рядом есть цель', reply=mode==='после ответа очередь возвращается';
  const foeMoved=mode==='два паса';
  const s=seed([fighter('Потерявший цели'),...(reply?[fighter('Уже дрался')]:[])],
    [fighter('Противник')],reply?[10,38,39.5]:[20,near?26:38],{
    phase:4,fightMovement:{...fightSteps,initialEngagement:['1-0',...(reply?['1-1','2-0']:[])]},
    charges:{'1-0':{phase:'1:1:3',dice:[3,4],moved:true,successful:true},
      ...(foeMoved?{'2-0':{phase:'1:1:3',dice:[3,4] as [number,number],moved:true,successful:true}}:{})},
    fighting:reply?{phase:'1:1:4',used:['2-0','1-1'],eligible:['1-0','1-1','2-0']}:undefined,scores:{1:cp(0),2:cp(0)}});
  if(reply){s.fighting!.used=['1-1'];s.charges!['1-0'].successful=true;}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action={type:'passFight'};
    const pass=(page:Page)=>page.getByRole('button',{name:'Пас в бою',exact:true});
    await expect(pass(b)).toHaveCount(0);
    await liveBlocked(b,live,action,/пас|очередь/i);
    if(near){
      await expect(pass(a)).toHaveCount(0);
      await liveBlocked(a,live,action,/пас|5″/i);
      return;
    }
    await expect(pass(a)).toBeVisible();
    await pass(a).click();
    await expect.poll(()=>live.current().snapshot.fighting?.passes).toEqual([1]);
    expect(live.current().snapshot.fighting?.used).not.toContain('1-0');
    if(foeMoved){
      await expect(pass(b)).toBeVisible();
      await pass(b).click();
      await expect.poll(()=>live.current().snapshot.fighting?.passes).toEqual([1,2]);
    }
    if(reply){
      await liveOK(b,live,{type:'proposeShot',mode:'melee',attacker:'2-0-0-0',target:'1-1-0-0',weapon:0});
      await liveOK(a,live,{type:'approve'});
      expect(live.current().snapshot.fighting?.passes).toBeUndefined();
      for(const p of [a,b]){
        const report=p.getByRole('dialog',{name:'Результат атаки',exact:true});
        await expect(report).toBeVisible();
        await report.getByRole('button',{name:'Закрыть',exact:true}).click();
      }
      await expect(pass(a)).toBeVisible();
      await pass(a).click();
      await expect.poll(()=>live.current().snapshot.fighting?.passes).toEqual([1]);
    }
    const finish=a.getByRole('button',{name:'Завершить шаг',exact:true});
    await expect(finish).toBeVisible();
    await liveOK(a,live,{type:'passFightMovement',step:'consolidate'});
    await liveOK(b,live,{type:'passFightMovement',step:'consolidate'});
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(0);
  });
});

for (const phase of [2,3,4])test('ЗАКРЫТИЕ-20 [10.03,11.03,12.09] Superhuman Focus на закрытии фазы '+phase,async({browser,baseURL})=>{
  const guard=profile('Custodian Guard',['ADEPTUS CUSTODES','INFANTRY'],{rules:['Martial Ka’tah']});
  const s=seed([guard],[fighter('Противник далеко')],[16,38],{phase:phase-1,
    scores:{1:cp(3),2:cp(0)},rosterDetachments:{1:['Emperor’s Chosen']},
    martialKatah:{'1-0':{turn:2,phase:'1:1:1',stance:'Calistus'}}});
  const action={type:'useRosterStratagem',rule:'Superhuman Focus',units:['1-0']};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'request'});
    await liveOK(a,live,{type:'declineClosingRosterStratagem',rule:'Superhuman Focus'});
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(phase);
    expect(live.current().snapshot.phaseOpening).toBe('1:1:'+phase);
    await liveBlocked(a,live,action,/Superhuman Focus|стратегем/i);
    await liveOK(a,live,{type:'request'});
    expect(live.current().snapshot.pending?.type).toBe('transition');
    expect(live.current().snapshot.phase).toBe(phase);
    await liveOK(a,live,action);
    expect(live.current().snapshot.rosterStratagemEffects?.['Superhuman Focus ready:1-0']).toBeDefined();
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(phase===4?0:phase+1);
    await liveBlocked(a,live,action,/Superhuman Focus|стратегем/i);
  });
});

test('ОКНА-20 [11.01] Acrobatic Gladiators при входе в Charge, но не до фазы и не после объявления',async({browser,baseURL})=>{
  const wyches=profile('Wyches',['DRUKHARI','INFANTRY'],{rules:['Acrobatic Gladiators']});
  const s=seed([wyches,wyches,fighter('Нападающий')],[fighter('Цель чарджа')],[12,15,22,26],
    {phase:2,painTokens:{1:3},scores:{1:cp(0),2:cp(0)}});
  const empower=(id:string)=>({type:'empowerWyches',id});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,empower('1-0-0-0'),/в начале своей фазы чарджа/);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phaseOpening).toBe('1:1:3');
    await liveOK(a,live,empower('1-0-0-0'));
    expect(live.current().snapshot.empowered?.['1-0']).toBe('1:1:3');
    expect(live.current().snapshot.painTokens?.[1]).toBe(2);
    await liveOK(a,live,{type:'rollCharge',id:'1-2-0-0',targets:['2-0']});
    await liveBlocked(a,live,empower('1-1-0-0'),/в начале своей фазы чарджа/);
    expect(live.current().snapshot.painTokens?.[1]).toBe(2);
  });
});

for(const late of [false,true])test('ОКНА-20 [12.01] Fangs of the Brood '+(late?'пропуск окна перед Pile In':'при входе в Fight'),async({browser,baseURL})=>{
  const troupe=profile('Troupe',['AELDARI','HARLEQUINS','TROUPE','INFANTRY'],{rules:['Dance of Death'],weapons:[blade]});
  const s=seed([troupe,troupe],[fighter('Противник')],[20,32,34.5],
    {phase:3,scores:{1:cp(3),2:cp(0)},rosterDetachments:{1:['Serpent’s Brood']}});
  const act=(unit:string)=>({type:'useRosterStratagem',rule:'Fangs of the Brood',units:[unit]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,act('1-0'),/Fangs of the Brood|стратегем/i);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phaseOpening).toBe('1:1:4');
    if(late){
      await liveBlocked(a,live,{type:'reformUnit',id:'1-1-0-0',fightMove:'pileIn',
        moves:[{id:'1-1-0-0',position:{x:33.4,y:19}}]},/примените или пропустите/i);
      await liveOK(a,live,{type:'declineOpeningRosterStratagem',rule:'Fangs of the Brood'});
      for(const id of ['1-0-0-0','1-1-0-0'])await liveOK(a,live,{type:'selectFightSupport',id,choice:{mode:'Trickster’s Grace'}});
      await liveOK(a,live,{type:'reformUnit',id:'1-1-0-0',fightMove:'pileIn',
        moves:[{id:'1-1-0-0',position:{x:33.4,y:19}}]});
      expect(live.current().snapshot.phaseOpening).not.toBe('1:1:4');
      await liveBlocked(a,live,act('1-1'),/Fangs of the Brood|стратегем/i);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(3);
    }else{
      await liveOK(a,live,act('1-1'));
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
    }
  });
});

const auditVSetup=(passengers:{unit:number,transport:string}[]=[],reserves:number[]=[])=>({
  sideWinner:1 as const,defender:1 as const,ready:[1 as const,2 as const],
  formations:{1:{reserves,passengers},2:{reserves:[],passengers:[]}}
});
const auditVMedic={name:'Grey Knights Terminator Squad',nartheciumBearer:{profile:0,model:0},models:[
  profile('Medic V',['GREY KNIGHTS','INFANTRY','TERMINATOR'],{wounds:3,narthecium:true,weapons:[{...shooter,name:'Storm bolter'}]}).models[0],
  profile('Restored V',['GREY KNIGHTS','INFANTRY','TERMINATOR'],{wounds:3,rules:['Deadly Demise 1'],
    weapons:[{...shooter,name:'Psycannon V'}]}).models[0],
]};
const auditVRevive={type:'useNarthecium',id:'1-0-0-0',target:'1-0-1-0'};
for(const mode of ['fits','full','reserve'] as const)
test('ВОЗВРАТ-V [01.02.03,01.02.04] Самолечение без измерения: '+mode,async({browser,baseURL})=>{
  const transport=profile('Test transport V',['VEHICLE','TRANSPORT'],
    {transport:{capacity:mode==='full'?1:2,accepts:['INFANTRY']}});
  const s=seed([auditVMedic,transport],[auditResilient],[20,22,23,35],{phase:0,round:2,
    setup:mode==='reserve'?auditVSetup([], [0]):auditVSetup([{unit:0,transport:'1-1-0-0'}])});
  s.models![0].position=null;s.models![1].position=null;s.models![1].wounds=0;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,{...auditVRevive,position:{x:21.5,y:19}},/Narthecium/);
    await liveOK(a,live,auditVRevive);
    const m=live.current().snapshot.models![1];
    expect(m.position).toBeNull();expect(m.wounds).toBe(mode==='full'?0:3);
    expect(live.current().snapshot.deadlyDemise??[]).toHaveLength(0);
    await expect(b.locator('[data-board-model="1-0-1-0"]')).toHaveCount(0);
    await liveBlocked(a,live,auditVRevive,/Narthecium/);
  });
});

for(const engaged of [true,false])test('ВОЗВРАТ-V [01.02.03] Граница контакта с '+(engaged?'уже связанным':'новым')+' отрядом',async({browser,baseURL})=>{
  const s=seed([auditVMedic],[auditResilient],[20,22,engaged?21.75:23.2],{phase:0,round:2});
  s.models![1].wounds=0;s.models![1].position=null;
  const pos={x:21.55,y:20.25};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action={...auditVRevive,position:pos};
    if(!engaged)await liveBlocked(a,live,action,/новым вражеским/);
    await liveOK(a,live,engaged?action:{...action,position:{x:19,y:20.3}});
    const out=live.current().snapshot;
    expect(out.models![1].wounds).toBe(3);
    expect(out.armies?.[1]?.[0].models[1].weapons?.[0].name).toBe('Psycannon V');
    expect(out.models!.filter(m=>m.owner===1&&m.wounds>0)).toHaveLength(2);
    await expect(b.locator('[data-board-model="1-0-1-0"]')).toBeVisible();
    await liveBlocked(a,live,action,/Narthecium/);
  });
});

test('ВОЗВРАТ-V [01.02.03] Нельзя удлинить цепочку через только что возвращённую модель',async({browser,baseURL})=>{
  const s=seed([auditAcolytes],[auditResilient],[20,20,20,20,20,38],{phase:0,round:2,
    layout:{...plain,objectives:[{name:'Цель культа V',marker:{x:20,y:19}}]}});
  s.models![3].position={x:20,y:17.75};s.models![4].position={x:20,y:20.25};
  for(const m of s.models!.slice(0,2)){m.wounds=0;m.position=null;}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'restoreDestroyedModels',rule:'Cult Icon',id:'1-0-2-0',target:'1-0'});
    await liveOK(a,live,{type:'resolveReanimation',unit:'1-0',target:'1-0-0-0',position:{x:22.2,y:19}});
    const second={type:'resolveReanimation',unit:'1-0',target:'1-0-1-0'};
    await liveBlocked(a,live,{...second,position:{x:24.4,y:19}},/начавшими фазу/);
    await liveOK(a,live,{...second,position:{x:18.4,y:19}});
    expect(live.current().snapshot.models!.filter(m=>m.owner===1&&m.wounds>0)).toHaveLength(5);
    expect(live.current().snapshot.reanimation).toBeFalsy();
  });
});

for(const where of ['transport','reserve'] as const)for(const why of ['half','shocked','control'] as const)
test('ВНЕ-ПОЛЯ-V [01.02.04] Battle-shock '+where+' '+why,async({browser,baseURL})=>{
  const s=seed([auditVMedic,carrier],[auditResilient],[20,22,23,40],{phase:0,round:2,
    setup:where==='reserve'?auditVSetup([], [0]):auditVSetup([{unit:0,transport:'1-1-0-0'}])});
  for(const m of s.models!.slice(0,2)){m.position=null;if(why==='shocked')m.battleShocked=true;}
  if(why==='half')s.models![1].wounds=0;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'request'});
    if(why==='control'){
      expect(live.current().snapshot.pending?.type).toBe('transition');
      expect(live.current().snapshot.commandBattleShockStep).toBeFalsy();
    }else{
      const result=a.getByRole('dialog',{name:'Результат Battle-shock',exact:true});
      await expect(result).toContainText('Grey Knights Terminator Squad');
      const roll=live.current().snapshot.battleShockResults?.at(-1);
      expect(roll?.unit).toBe('1-0');
      expect(roll?.dice).toHaveLength(2);
      expect(roll?.passed).toBe((roll?.dice.reduce((a,b)=>a+b,0)??0)>=7);
      expect(Boolean(live.current().snapshot.models![0].battleShocked)).toBe(!roll?.passed);
    }
  });
});

for(const where of ['transport','reserve'] as const)for(const from of [true,false])
test('ВНЕ-ПОЛЯ-V [01.02.04] Стрельба '+(from?'из':'в')+' '+where,async({browser,baseURL})=>{
  const other=profile('On-board V',['INFANTRY'],{weapons:[shooter]});
  const s=seed([auditVMedic,carrier],[other,other],[20,22,23,30,32],{phase:2,round:2,active:from?1:2,
    setup:where==='reserve'?auditVSetup([], [0]):auditVSetup([{unit:0,transport:'1-1-0-0'}])});
  s.models![0].position=null;s.models![1].position=null;
  s.armies![1]![1].models[0].weapons=[shooter];
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const shot={type:'proposeShot',attacker:from?'1-0-0-0':'2-0-0-0',target:from?'2-0-0-0':'1-0-0-0',weapon:0};
    const actor=from?a:b;
    await liveBlocked(actor,live,shot,/модел|поле|атак|цель|дистанц|выставлен/i);
    await liveOK(actor,live,{...shot,...(from?{attacker:'1-1-0-0'}:{target:'1-1-0-0'})});
    expect(live.current().snapshot.pending?.type).toBe('shot');
  });
});

test('СРОК-V [01.02.02] Domination Fire после сброса в резерв и до следующей Command источника',async({browser,baseURL})=>{
  const raven=profile('Raveners',['TYRANIDS','INFANTRY','BURROWER'],{
    rules:['Death From Below','Deep Strike'],weapons:[shooter]});
  const s=seed([raven],[auditResilient],[20,24],{active:2,phase:4,round:1,layout:reserveBoard,
    setup:reserveForms([]),postShotEffects:{'1-0':[{rule:'Domination Fire',owner:2,period:'5'}]}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.pending).toMatchObject({type:'transition',endTurn:true});
    await liveOK(a,live,stored18);
    expect(live.current().snapshot.models![0].position).toBeNull();
    expect(live.current().snapshot.postShotEffects?.['1-0']?.[0].rule).toBe('Domination Fire');
    await advanceAuditPhase(a,b,live);
    expect([live.current().snapshot.round,live.current().snapshot.active,live.current().snapshot.phase]).toEqual([2,1,0]);
    await advanceAuditPhase(a,b,live);
    await liveOK(a,live,reservesAct('1-0-0-0',5));
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
    await advanceAuditPhase(a,b,live);
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0].hit.threshold).toBe(4);
    for(let i=0;i<5&&live.current().snapshot.active===1;i++)await advanceAuditPhase(a,b,live);
    expect([live.current().snapshot.active,live.current().snapshot.phase]).toEqual([2,0]);
    expect(live.current().snapshot.postShotEffects?.['1-0']??[]).toHaveLength(0);
  });
});

test('СРОК-V [01.02.02] Посадка не сбрасывает эффекты; временный истекает в транспорте',async({browser,baseURL})=>{
  const gun=profile('Passengers V',['INFANTRY'],{weapons:[shooter]});
  const s=seed([carrier,gun],[auditResilient],[20,22,32],{phase:1,round:2,
    setup:auditVSetup(),lastMovement:{phase:'2:1:1',units:['1-1']},
    postShotEffects:{'1-1':[
      {rule:'Domination Fire',owner:2,period:'5'},
      {rule:'Animus Curse',owner:2},
      {rule:'Driven from Cover',owner:2,period:'2:1:1'},
    ]}});
  s.models![1].movedOnTurn=5;s.models![1].movementUsed={phase:'2:1:1',distance:1};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'embarkUnit',id:'1-1-0-0',transport:'1-0-0-0'});
    expect(live.current().snapshot.postShotEffects?.['1-1']?.map(e=>e.rule)).toEqual(['Domination Fire','Animus Curse','Driven from Cover']);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.postShotEffects?.['1-1']?.map(e=>e.rule)).toEqual(['Domination Fire','Animus Curse']);
    for(let i=0;i<6&&live.current().snapshot.active===1;i++)await advanceAuditPhase(a,b,live);
    expect([live.current().snapshot.active,live.current().snapshot.phase]).toEqual([2,0]);
    expect(live.current().snapshot.models![1].position).toBeNull();
    expect(live.current().snapshot.postShotEffects?.['1-1']?.map(e=>e.rule)).toEqual(['Animus Curse']);
    for(let i=0;i<8&&!(live.current().snapshot.active===1&&live.current().snapshot.phase===1);i++)await advanceAuditPhase(a,b,live);
    await liveOK(a,live,{type:'arriveUnit',id:'1-1-0-0',mode:'tactical',
      placements:[{id:'1-1-0-0',position:{x:22,y:19}}]});
    await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
    expect(live.current().snapshot.postShotEffects?.['1-1']?.map(e=>e.rule)).toEqual(['Animus Curse']);
  });
});

for(const arrival of ['reserve','transport','already present'] as const)
test('ЯКОРЬ-V [01.02.03] Replenishing Swarms '+arrival,async({browser,baseURL})=>{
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
      if(process.env.ANCHOR_REPRO==='1'){
        await liveOK(a,live,{type:'useReplenishingSwarms',unit:'1-0'});
        await liveOK(a,live,{type:'resolveReanimation',unit:'1-0',target:'1-0-0-2',position:{x:4.65,y:20.4}});
        expect(live.current().snapshot.models![2].wounds).toBe(1);
        throw new Error('Нарушение §01.02.03: возвращённая модель опирается на выставленных в этой же фазе');
      }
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

test('ЯКОРЬ-ЦИКЛ-V [01.02.03] Только со следующей фазы прибывшие модели становятся опорой',async({browser,baseURL})=>{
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

for(const count of [9,10] as const)test('БАЗА-22 [01.02.06] Venom делит '+count+' моделей и требует посадку ровно одной половины',async({browser,baseURL})=>{
  const venom={...profile('Venom',['DRUKHARI','TRANSPORT','VEHICLE'],{
    transport:{capacity:6,accepts:['INFANTRY'],splitUnits:['Kabalite Warriors']}}),points:100};
  const squad={...profile('Kabalite Warriors',['DRUKHARI','INFANTRY'],{count,wounds:1}),points:100};
  const s=seed([venom,squad],[foe],Array(count+2).fill(0),{firstPlayer:undefined,phase:0,
    layout:reserveBoard,missions:{pack:{...vitalPack,stagedSelection:false},queued:[]},setup:{sideWinner:1,defender:1,ready:[]}});
  s.models!.forEach(m=>{m.position=null;});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const split=(i:number,n:number)=>({type:'splitFormationUnit',unit:i,transport:'1-0-0-0',
      models:Array.from({length:n},(_,idx)=>'1-'+i+'-0-'+idx)});
    await liveBlocked(a,live,split(1,3),/равных/);
    await liveOK(a,live,split(1,5));
    const fresh=live.current().snapshot;
    expect(fresh.transportFormationSplits?.['1-0-0-0']).toEqual([1,2]);
    expect(fresh.models!.filter(m=>m.id.startsWith('1-1-'))).toHaveLength(count-5);
    expect(fresh.models!.filter(m=>m.id.startsWith('1-2-'))).toHaveLength(5);
    await liveBlocked(a,live,split(1,2),/разделить/);
    await liveBlocked(a,live,split(2,2),/разделить/);
    const declare=(units:number[])=>({type:'declareFormation',formation:{reserves:[],pointLimit:1000,
      passengers:units.map(unit=>({unit,transport:'1-0-0-0'}))}});
    await liveBlocked(a,live,declare([]),/Одно из отделений/);
    await liveBlocked(a,live,declare([1,2]),/Одно из отделений|вместимость/);
    await liveOK(a,live,declare([2]));
    await liveOK(b,live,declare([]));
    expect(live.current().snapshot.setup?.formations?.[1]?.passengers).toEqual([{unit:2,transport:'1-0-0-0'}]);
  });
});

for(const mode of ['same datasheet','outside','offboard'] as const)test('БАЗА-22 [01.02.05,01.02.04] Iron Chalice '+mode,async({browser,baseURL})=>{
  const knight={...profile('Knight Paladin',['IMPERIAL KNIGHTS','CHARACTER','VEHICLE'],{wounds:20}),points:100};
  const s=seed([{...knight,enhancements:['Bearer of the Iron Chalice']},knight],[foe],[20,mode==='outside'?33.05:30,45],{
    phase:1,round:2,armyFactions:{1:'Imperial Knights'},rosterDetachments:{1:['Valourstrike Lance']},
    setup:auditVSetup([],mode==='offboard'?[1]:[])});
  s.models![0].wounds=8;s.models![1].wounds=10;
  if(mode==='offboard')s.models![1].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const repair={type:'repairModel',id:'1-0-0-0'};
    await liveBlocked(a,live,{...repair,target:'1-1-0-0'},/ремонт|цель|восстановлен/i);
    await liveOK(a,live,{type:'request'});
    await liveBlocked(a,live,{...repair,target:'1-0-0-0'},/ремонт|цель|восстановлен/i);
    if(mode==='same datasheet'){
      await liveOK(a,live,{...repair,target:'1-1-0-0'});
      expect(live.current().snapshot.models![0].wounds).toBe(8);
      expect(live.current().snapshot.models![1].wounds).toBeGreaterThan(10);
    }else await liveBlocked(a,live,{...repair,target:'1-1-0-0'},/ремонт|цель|восстановлен/i);
  });
});

for(const marker of [false,true])test('БАЗА-22 [01.02.09] Остановка на месте Teleport Homer '+marker,async({browser,baseURL})=>{
  const s=seed([rifle,dropper],[foe],[20,0,42],{phase:1,round:2,layout:reserveBoard,
    setup:auditVSetup([], [1]), ...(marker?{teleportHomers:{'1-1':{owner:1,position:{x:24,y:19}}}}:{})});
  s.models![1].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:24,y:19}}]});
    expect(live.current().snapshot.models![0].position?.x).toBe(24);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
    expect(live.current().snapshot.models!.filter(m=>m.wounds>0&&m.position)).toHaveLength(2);
  });
});

for(const split of [false,true])test('БАЗА-22 [01.02.07] Видимая модель делает отряд подходящей целью '+split,async({browser,baseURL})=>{
  const gun=profile('Стрелок W',['INFANTRY'],{weapons:[{...shooter,range:36}]});
  const targets=profile('Цель W',['INFANTRY'],{count:2,wounds:25});
  const s=seed([gun],[targets],[14,27,27],{phase:2,layout:{...plain,terrain:[
    {name:'Стена W',category:'dense',height:8,polygon:rect(23,17,0.5,4),platforms:[]}
  ]}});
  s.models![2].position!.y=split?26:19.5;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(split){
      await liveOK(a,live,auditShotW(0,'2-0-0-0'));
      expect(live.current().snapshot.pending?.type).toBe('shot');
    }else await liveBlocked(a,live,auditShotW(0,'2-0-0-0'),/видим|обнаружен/i);
  });
});

test('БАЗА-22 [01.02.10] Новый отряд Cult Ambush получает полную стартовую численность',async({browser,baseURL})=>{
  const s=seed([auditAcolytes],[auditResilient],[20,20,20,20,20,31],{phase:1,round:2,active:2,
    setup:auditVSetup(),layout:auditZones,cultAmbush:{points:{1:2},offers:[{owner:1,unit:'1-0',cost:2}],markers:{},units:{}}});
  for(const m of s.models!.slice(0,5)){m.wounds=0;m.position=null;}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'resolveCultAmbush',unit:'1-0',use:true,marker:{x:13,y:19}});
    const after=live.current().snapshot;const id=Object.keys(after.cultAmbush!.units)[0];
    expect(id).not.toBe('1-0');
    expect(after.models!.filter(m=>m.id.startsWith('1-0-')).map(m=>m.wounds)).toEqual([0,0,0,0,0]);
    expect(after.models!.filter(m=>m.id.startsWith(id+'-')).map(m=>m.wounds)).toEqual([1,1,1,1,1]);
    expect(after.setup?.formations?.[1]?.reserves).toContain(Number(id.split('-')[1]));
    expect(after.cultAmbush?.points[1]).toBe(0);
  });
});

for(const goals of [1,2])test('БАЗА-22 [01.02.08] Cult Icon: удерживает '+goals+' целей',async({browser,baseURL})=>{
  const objective=[{name:'Цель W1',marker:{x:20,y:19}},{name:'Цель W2',marker:{x:20,y:20.3}}].slice(0,goals);
  const s=seed([auditAcolytes],[auditResilient],[20,20,20,20,20,36],{phase:0,round:2,
    layout:{...plain,objectives:objective},scores:{1:cp(0),2:cp(0)}});
  s.models![3].position={x:20,y:17.75};s.models![4].position={x:20,y:20.25};
  for(const m of s.models!.slice(0,2)){m.wounds=0;m.position=null;}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'restoreDestroyedModels',rule:'Cult Icon',id:'1-0-2-0',target:'1-0'});
    expect(live.current().snapshot.reanimation?.queue[0]?.remaining).toBe(3);
    await liveOK(a,live,{type:'resolveReanimation',unit:'1-0',target:'1-0-0-0',position:{x:21.4,y:18.4}});
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
  });
});

for(const active of [1,2] as const)test('БАЗА-22 [01.01,01.01.01,01.03] Порядок двух ходов при первом игроке 2: '+active,async({browser,baseURL})=>{
  const s=seed([rifle],[foe],[15,45],{firstPlayer:2,active,phase:4,round:2});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(active===1?b:a,live,{type:'request'},/ход|активн/i);
    for(let i=0;i<3&&live.current().snapshot.phase===4;i++)await advanceAuditPhase(a,b,live);
    const out=live.current().snapshot;
    expect([out.round,out.active,out.phase,out.firstPlayer]).toEqual(active===1?[3,2,0,2]:[2,1,0,2]);
  });
});

test('БАЗА-22 [01.05.05] Ролл-офф: ничья перебрасывается обоими',async({browser,baseURL})=>{
  test.setTimeout(120000);
  let tie=false;
  const choice={...vitalPack,stagedSelection:false};
  const state=()=>seed([rifle],[foe],[0,0],{firstPlayer:undefined,active:1,phase:0,layout:reserveBoard,
    missions:{pack:choice,queued:[],players:victoryPlayers()}});
  for(let i=0;i<40&&!tie;i++){
    const s=state();s.models!.forEach(m=>{m.position=null;});
    await room(browser,baseURL!,s,async(a,b,live)=>{
      await liveOK(a,live,{type:'rollSides'});
      const ev=live.current().events.at(-1)?.label??'';
      const pairs=[...ev.matchAll(/([1-6]) : ([1-6])/g)].map(r=>[Number(r[1]),Number(r[2])]);
      expect(pairs.length).toBeGreaterThan(0);
      const [first,second]=pairs.at(-1)!;
      expect(first).not.toBe(second);
      expect(live.current().snapshot.setup?.sideWinner).toBe(first>second?1:2);
      expect(pairs.slice(0,-1).every(([x,y])=>x===y)).toBe(true);
      expect(live.current().snapshot.diceStats?.[1]?.d6?.count).toBe(pairs.length);
      expect(live.current().snapshot.diceStats?.[2]?.d6?.count).toBe(pairs.length);
      if(pairs.length>1)tie=true;
    });
  }
  expect(tie).toBe(true);
});

for(const guardLives of [true,false])test('БАЗА-22 [01.02.03] Yarrick возвращается '+(guardLives?'в свой отряд':'без выжившей охраны'),async({browser,baseURL})=>{
  const guard=profile('Cadian Shock Troops',['ASTRA MILITARUM','INFANTRY'],{count:2,wounds:2,oc:2});
  const officer=profile('Commissar Yarrick',['ASTRA MILITARUM','INFANTRY','CHARACTER'],{
    sourceUnit:'Commissar Yarrick',wounds:5,rules:['Leader','Will of Iron','Counterstrategist']}).models[0];
  const s=seed([{...guard,models:[guard.models[0],officer]}],[auditResilient],[20,21.5,22,42],
    {phase:2,round:2,willOfIron:[{id:'1-0-1-0',phase:'2:1:2',origin:{x:21,y:20.5},roll:3,wounds:3,
      nearest:{x:21,y:20.5}}],armyFactions:{1:'Astra Militarum'}});
  s.models![2].wounds=0;s.models![2].position=null;
  if(!guardLives)for(const m of s.models!.slice(0,2)){m.wounds=0;m.position=null;}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const put={type:'placeWillOfIron',id:'1-0-1-0'};
    await liveBlocked(a,live,{...put,position:{x:30,y:19}},/ближе|строю/);
    await liveOK(a,live,{...put,position:{x:21,y:20.5}});
    expect(live.current().snapshot.models!.find(m=>m.id==='1-0-1-0')).toMatchObject({wounds:3,position:{x:21,y:20.5}});
    await expect(b.locator('[data-board-model="1-0-1-0"]')).toBeVisible();
    if(guardLives)expect(live.current().snapshot.models!.filter(m=>m.id.startsWith('1-0-')&&m.wounds>0)).toHaveLength(3);
  });
});

for(const fly of [false,true])test('БАЗА-22 [01.02.11] '+(fly?'FLY':'Наземный')+' проходит сквозь союзный VEHICLE и вражеский MONSTER',async({browser,baseURL})=>{
  const mover=profile('Mover W',fly?['INFANTRY','FLY']:['INFANTRY'],{movement:10});
  const allied=profile('Ally tank W',['VEHICLE']);
  const enemy=profile('Enemy monster W',['MONSTER']);
  const s=seed([mover,allied],[enemy],[20,22,25],{phase:1,round:2});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const go=(x:number)=>({type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x,y:19}}]});
    if(fly){
      await liveOK(a,live,{type:'takeToTheSkies',id:'1-0-0-0',enabled:true});
      await liveOK(a,live,go(28));
      expect(live.current().snapshot.models![0].position?.x).toBe(28);
      await expect(b.locator('[data-board-model="1-0-0-0"]')).toHaveAttribute('style',/46\.66/);
    }else await liveBlocked(a,live,go(28),/сквозь|противник|пересеч|маршрут/i);
  });
});

for(const targetX of [13,.7,22])test('ЗАМЕНА-22 [01.02.12] Surrogate Hosts '+targetX,async({browser,baseURL})=>{
  const source=profile('Trazyn the Infinite',['NECRONS','INFANTRY','CHARACTER','EPIC HERO'],{
    rules:['Surrogate Hosts'],wounds:6,footprint:{shape:'round',diameter:40}});
  const target=profile('Royal Warden',['NECRONS','INFANTRY','CHARACTER'],{
    rules:['Deadly Demise 1'],wounds:4,footprint:{shape:'round',diameter:32}});
  const ally=profile('Blocker W',['NECRONS','INFANTRY','CHARACTER'],{footprint:{shape:'round',diameter:25.4}});
  const s=seed([source,target,ally],[foe],[8,targetX,targetX===22?23.17:32,50],
    {phase:0,round:2,phaseOpening:'2:1:0',armyFactions:{1:'Necrons'}});
  s.models![0].wounds=2;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const swap={type:'useSurrogateHosts',id:'1-0-0-0',target:'1-1-0-0'};
    await liveBlocked(a,live,{...swap,target:'1-0-0-0'},/Surrogate Hosts/);
    await liveOK(a,live,swap);
    const end=live.current().snapshot;
    const fresh=end.models![0].position!;
    expect(end.models![0].wounds).toBe(6);
    expect(end.models![1].wounds).toBe(0);
    expect(end.deadlyDemise??[]).toHaveLength(0);
    expect(fresh.y).toBeCloseTo(19,4);
    expect(fresh.x).toBeCloseTo(targetX===.7?40/25.4/2:targetX===22?23.17-(40/25.4/2+.5):13,4);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
  });
});

for(const variant of ['boundary','outside','away','area'] as const)test('БАЗА-23 [01.04.03,12.08] Objective Consolidation '+variant,async({browser,baseURL})=>{
  const s=seed([fighter('Боец W')],[foe],[20,44],{phase:4,round:2,
    fightMovement:{...fightSteps,phase:'2:1:4'},fighting:{phase:'2:1:4',used:['1-0'],eligible:['1-0']},
    layout:{...plain,objectives:[{name:'Контроль W',...(variant==='area'?{area:rect(21.5,17.5,2,3)}:{marker:{x:23,y:19}})}]}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const move=(x:number)=>({type:'reformUnit',id:'1-0-0-0',fightMove:'consolidate',consolidationObjective:0,
      moves:[{id:'1-0-0-0',position:{x,y:19}}]});
    const boundary=23-3-20/25.4-.5;
    if(variant==='outside'){await liveBlocked(a,live,move(boundary-.05),/зон|приблиз|точк/i);return;}
    const x=variant==='boundary'?boundary:variant==='away'?19.05:21.3;
    await liveOK(a,live,move(x));
    expect(live.current().snapshot.models![0].position?.x).toBeCloseTo(x,4);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
  });
});

for(const entry of ['embark','disembark'] as const)for(const delta of [0,.05])test('БАЗА-23 [01.04.01] '+entry+' ровно 3″ и смещение '+delta,async({browser,baseURL})=>{
  const embark=entry==='embark';
  const s=seed([carrier,rifle],[foe],[20,embark?24+delta:0,45],{phase:1,round:2,
    setup:auditVSetup(embark?[]:[{unit:1,transport:'1-0-0-0'}])});
  if(embark){
    s.lastMovement={phase:'2:1:1',units:['1-1']};
    s.models![1].movedOnTurn=5;s.models![1].movementUsed={phase:'2:1:1',distance:1};
  }else s.models![1].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const action=embark?{type:'embarkUnit',id:'1-1-0-0',transport:'1-0-0-0'}:
      {...reservesAct('1-1-0-0',23+delta),mode:'tactical'};
    if(delta===0){
      await liveOK(a,live,action);
      await expect(b.locator('[data-board-model="1-1-0-0"]')).toHaveCount(embark?0:1);
    }else await liveBlocked(a,live,action,/3″|близ|дистанц|целиком/i);
  });
});

for(const target of ['2-0','2-1'] as const)test('БАЗА-23 [01.04.02] Владелец выбирает одну из двух равноудалённых целей '+target,async({browser,baseURL})=>{
  const s=seed([rifle],[foe,foe,foe],[20,16,24,24.05],{phase:2,round:2,active:2,
    proximityMove:{owner:1,trigger:'2-2',options:[{unit:'1-0',rule:'Blood Surge',surge:true}]}});
  s.models![3].position!.y=21;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const pick=(surgeTarget:string)=>({type:'acceptProximityMove',unit:'1-0',surgeTarget});
    await liveBlocked(a,live,pick('2-2'),/ближайш/i);
    await liveOK(a,live,pick(target));
    expect(live.current().snapshot.proximityMove?.options[0]?.surgeTarget).toBe(target);
  });
});

test('БАЗА-23 [01.04.03] Synaptic Goading: можно сместиться, оставаясь в зоне той же цели',async({browser,baseURL})=>{
  const swarm=profile('Termagants',['TYRANIDS','INFANTRY','ENDLESS MULTITUDE']);
  const syn=profile('Hive Tyrant',['TYRANIDS','MONSTER','SYNAPSE']);
  const s=seed([swarm,syn],[foe],[20,20,27],{phase:2,round:2,active:2,
    armyFactions:{1:'Tyranids'},rosterDetachments:{1:['Unending Swarm']},scores:{1:cp(2),2:cp(0)},
    proximityMove:{owner:1,trigger:'2-0',options:[{unit:'1-0',rule:'Insurmountable Odds',surge:true}]},
    layout:{...plain,objectives:[{name:'Цель W3',marker:{x:16.5,y:19}}]}});
  s.models![1].position!.y=24;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'useSynapticGoading',unit:'1-0',objective:0});
    await liveOK(a,live,{type:'acceptProximityMove',unit:'1-0',surgeTarget:'2-0'});
    const move=(x:number)=>({type:'finishProximityMove',unit:'1-0',moves:[{id:'1-0-0-0',position:{x,y:19}}]});
    await liveBlocked(a,live,move(20.85),/ближайш|приблиз|зон.*цел/i);
    await liveOK(a,live,move(20.5));
    expect(live.current().snapshot.models![0].position?.x).toBe(20.5);
  });
});

for(const gap of [0,.05])test('БАЗА-23 [01.04.04] Реальный контакт подставок и зазор '+gap,async({browser,baseURL})=>{
  const s=seed([fighter('Боец W')],[fighter('Враг W')],[20,21+gap],{phase:4,round:2,
    fightMovement:{...fightSteps,phase:'2:1:4'},fighting:{phase:'2:1:4',used:['1-0','2-0'],eligible:['1-0','2-0']}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const go=(x:number,y:number)=>({type:'reformUnit',fightMove:'consolidate',id:'1-0-0-0',pileInTargets:['2-0'],
      moves:[{id:'1-0-0-0',position:{x,y}}]});
    if(gap===0)await liveBlocked(a,live,go(20,19.6),/контакте подставок/i);
    else await liveOK(a,live,go(20.05,19));
  });
});

for(const y of [20.27,20.32])test('БАЗА-23 [01.04.06] Линия Gate Warden: край базы '+y,async({browser,baseURL})=>{
  const knight=profile('Knight Paladin',['IMPERIAL KNIGHTS','VEHICLE'],{weapons:[shooter]});
  const s=seed([knight],[auditResilient],[25,39],{phase:2,round:2,armyFactions:{1:'Imperial Knights'},
    rosterDetachments:{1:['Gate Warden Lance']},knightFoundations:{1:[0,1]},
    layout:{...plain,objectives:[{name:'A',marker:{x:20,y:19}},{name:'B',marker:{x:30,y:19}}]},
    postShotEffects:{'1-0':[{rule:'Domination Fire',owner:2,period:'5'}]}});
  s.models![0].position!.y=y;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(y===20.27?3:4);
  });
});

test('БАЗА-23 [01.05.01] Автопопадания Torrent не дают критов, Lethal или Sustained',async({browser,baseURL})=>{
  const gun=profile('Torrent W',['INFANTRY'],{weapons:[{...shooter,hit:null,attacks:24,strength:5,
    keywords:['Torrent','Lethal Hits','Sustained Hits 2']}]});
  const s=seed([gun],[auditResilient],[20,28],{phase:2,round:2});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot?.dicePools?.[0];
    expect(pool?.automaticHits).toBe(24);
    expect(pool?.hit.rolls).toEqual([]);
    expect(pool?.automaticWounds??0).toBe(0);
    expect(pool?.extraHits??0).toBe(0);
    expect(pool?.wound.rolls).toHaveLength(24);
  });
});

test('БАЗА-23 [01.05.02] Command Re-roll чарджа перебрасывает оба D6 один раз',async({browser,baseURL})=>{
  const s=seed([fighter('Заряд W')],[foe],[20,27],{phase:3,round:2,scores:{1:cp(2),2:cp(2)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'rollCharge',id:'1-0-0-0',targets:['2-0']});
    const tally=()=>live.current().snapshot.diceStats?.[1]?.d6?.count??0;
    expect(tally()).toBe(2);
    const action={type:'rerollCharge',id:'1-0-0-0'};
    await liveBlocked(b,live,action,/отряд|переброс/i);
    await liveOK(a,live,action);
    expect(tally()).toBe(4);
    expect(live.current().snapshot.charges?.['1-0']?.dice).toHaveLength(2);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await liveBlocked(a,live,action,/переброс/i);
    expect(tally()).toBe(4);
  });
});

test('БАЗА-23 [01.03.01] Лимит Adaptive Optimisation действует для каждого игрока отдельно',async({browser,baseURL})=>{
  const tyr=profile('Trygon',['TYRANIDS','TRYGON','MONSTER']);
  const s=seed([tyr,tyr],[tyr,tyr],[12,15,40,43],{phase:0,round:2,scores:{1:cp(2),2:cp(2)},
    rosterDetachments:{1:['Subterranean Assault'],2:['Subterranean Assault']},armyFactions:{1:'Tyranids',2:'Tyranids'}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use=(unit:string)=>({type:'useAdaptiveOptimisation',unit});
    await liveOK(a,live,use('1-0'));
    await liveBlocked(a,live,use('1-1'),/Adaptive Optimisation/);
    await liveOK(b,live,use('2-0'));
    await liveBlocked(b,live,use('2-1'),/Adaptive Optimisation/);
    const after=live.current().snapshot;
    expect([after.scores?.[1]?.cp,after.scores?.[2]?.cp]).toEqual([1,1]);
    expect(after.detachmentStratagemUses?.['1:Adaptive Optimisation']).toBe('2:1:0');
    expect(after.detachmentStratagemUses?.['2:Adaptive Optimisation']).toBe('2:1:0');
  });
});

for(const mode of ['double','triple','distinct'] as const)test('КУБИКИ-23 [01.05.06] Cabal Channel the Warp '+mode,async({browser,baseURL})=>{
  const caster=profile('Sorcerer',['THOUSAND SONS','PSYKER','CHARACTER','INFANTRY'],{rules:['Cabal of Sorcerers']});
  const s=seed([caster],[foe],[15,30],{phase:2,round:2,cabalRitual:{owner:1,source:'1-0-0-0',rule:'Doombolt',
    dice:mode==='double'?[3,5]:mode==='triple'?[3,3]:[4,5]}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'resolveCabalTest',channel:true});
    const after=live.current().snapshot;
    expect(live.current().events.at(-1)?.label).toMatch(mode==='double'?/3\+5\+3/:mode==='triple'?/3\+3\+3/:/4\+5\+3/);
    expect(after.models![0].wounds).toBe(mode==='distinct'?8:6);
    expect(after.diceStats?.[1]?.d3?.count??0).toBe(mode==='distinct'?0:1);
  });
});

for(const [ignore,heavy] of [[false,true],[true,true],[false,false],[true,false]] as const)
test('БАЗА-24 [01.05.03,01.05.04,02.02.02] Unshakeable против Prey '+ignore+' / Heavy '+heavy,async({browser,baseURL})=>{
  const w={...shooter,attacks:14,keywords:heavy?['Heavy']:[]};
  const shooter24=profile('Тестовый стрелок EC',['EMPEROR’S CHILDREN','INFANTRY'],{weapons:[w]});
  const raptor=profile('Raptor',['HERETIC ASTARTES','INFANTRY','FLY'],{wounds:80});
  const s=seed([shooter24],[raptor],[20,29],{phase:0,round:2,
    rosterDetachments:{1:['Coterie of the Conceited'],2:['Murdertalon Raiders']},battleShockChanges:{'1-0':{phase:'2:1:0',shocked:false}},scores:{1:cp(1),2:cp(0)}});
  s.models![0].wounds=2;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(ignore) await liveOK(a,live,{type:'useRosterStratagem',rule:'Unshakeable Opponents',units:['1-0']});
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(1);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(2);
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot?.dicePools?.[0];
    const threshold=3-(heavy?1:0)+(ignore?0:1);
    expect(pool?.hit.threshold).toBe(threshold);
    expect(pool?.hit.successes).toEqual(pool?.hit.rolls.map(d=>d>=threshold));
  });
});

for(const value of [5,6])test('БАЗА-24 [01.05.08] Miracle Die '+value+' с Sustained и Lethal Hits',async({browser,baseURL})=>{
  const w={...shooter,attacks:1,ap:-6,keywords:['Sustained Hits 1','Lethal Hits']};
  const s=seed([profile('Battle Sister',['ADEPTA SORORITAS','INFANTRY'],{rules:['Acts of Faith'],weapons:[w]})],
    [profile('Цель',['INFANTRY'],{wounds:80})],[20,29],{phase:2,armyFactions:{1:'Adepta Sororitas'},
      miracleDice:{1:[{id:1,value}]},miracleSerial:1,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),miracle:{kind:'hit',die:1}});
    expect(live.current().snapshot.miracleDice?.[1]).toEqual([{id:1,value}]);
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const result=live.current().snapshot.lastShot!;
    expect(result.miracles).toEqual([{owner:1,kind:'hit',value}]);
    expect(live.current().snapshot.miracleDice?.[1]).toEqual([]);
    const pool=result.dicePools![0];
    expect(pool.hit.rolls).toEqual([value]);
    expect(pool.extraHits??0).toBe(value===6?1:0);
    expect(pool.automaticWounds??0).toBe(value===6?1:0);
    expect(pool.wound.rolls).toHaveLength(1);
  });
});

for(const total of [6,7,8])test('БАЗА-24 [01.06,01.07] смешанный отряд Ld 7/9, результат '+total,async({browser,baseURL})=>{
  const mixed={name:'Смешанный отряд',models:[
    profile('Сильный Ld',['INFANTRY'],{leadership:7}).models[0],
    profile('Слабый Ld',['INFANTRY'],{leadership:9}).models[0],
    profile('Третья модель',['INFANTRY'],{leadership:8}).models[0],
    profile('Четвёртая модель',['INFANTRY'],{leadership:8}).models[0],
    profile('Пятая модель',['INFANTRY'],{leadership:8}).models[0],
  ]};
  const s=seed([mixed],[foe],[20,21.2,22.4,23.6,24.8,40],{phase:0,scores:{1:cp(1),2:cp(0)}});
  s.models!.slice(2,5).forEach(m=>m.wounds=0);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const roll={type:'rollBattleShock',id:'1-0-0-0',dice:[3,total-3]};
    await liveBlocked(b,live,roll,/проверк|отряд/i);
    await liveBlocked(a,live,{...roll,dice:[6,6,6]},/2.*D6/);
    await liveOK(a,live,roll);
    const report=live.current().snapshot.battleShockResults?.at(-1);
    expect(report).toMatchObject({dice:[3,total-3],leadership:7,penalty:0,passed:total>=7,external:true});
    for(const m of live.current().snapshot.models!.slice(0,2)) expect(!!m.battleShocked).toBe(total<7);
    const shown=b.getByRole('dialog',{name:'Результат Battle-shock',exact:true});
    await expect(shown).toContainText(total>=7?'Проверка пройдена':'Проверка провалена');
    await liveBlocked(a,live,roll,/проверк|отряд/i);
  });
});

for(const [total,preShock] of [[6,false],[7,false],[7,true]] as const)
test('БАЗА-24 [01.07,01.07.01] Incubi Tormentors, экшен '+total+' / уже шокирован '+preShock,async({browser,baseURL})=>{
  const holder=profile('Держатель',['INFANTRY'],{leadership:7});
  const incubi=profile('Incubi',['DRUKHARI','INFANTRY'],{rules:['Tormentors']});
  const s=seed([holder],[incubi],[20,21],{phase:4,phaseOpening:'1:1:4',active:1,
    externalForcedMorale:{1:true},unitActions:preShock?{}:{'1-0':3},scores:{1:cp(1),2:cp(0)}});
  s.models![0].battleShocked=preShock;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(b,live,{type:'useMoraleAbility',id:'2-0-0-0',rule:'Tormentors',target:'all'});
    expect(live.current().snapshot.forcedMoraleWindow?.owner).toBe(1);
    const roll={type:'resolveForcedMorale',dice:[3,total-3]};
    await liveBlocked(b,live,roll,/Только владелец/);
    await liveOK(a,live,roll);
    const post=live.current().snapshot;
    expect(post.battleShockResults?.at(-1)).toMatchObject({passed:total>=7,leadership:7,external:true});
    expect(!!post.models![0].battleShocked).toBe(preShock||total<7);
    expect(post.interruptedUnitActions?.['1-0']).toBe(total<7?3:undefined);
  });
});

test('БАЗА-24 [08.03] целый ранее шокированный отряд проходит обязательную проверку и снимает шок',async({browser,baseURL})=>{
  const s=seed([profile('Держатель',['ADEPTA SORORITAS','INFANTRY'],{leadership:7,rules:['Acts of Faith']})],[foe],[20,40],{phase:0,commandBattleShockStep:'1:1:0',
    armyFactions:{1:'Adepta Sororitas'},miracleDice:{1:[{id:1,value:6}]},miracleSerial:1,
    layout:{...plain,objectives:[{name:'Контроль',marker:{x:20,y:19}}]},scores:{1:cp(1),2:cp(0)}});
  s.models![0].battleShocked=true;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await expect(a.getByRole('dialog',{name:'Проверка Battle-shock',exact:true})).toBeVisible();
    await liveOK(a,live,{type:'rollBattleShock',id:'1-0-0-0',dice:[3,4]});
    const post=live.current().snapshot;
    expect(post.models![0].battleShocked).toBe(false);
    expect(post.battleShockResults?.at(-1)).toMatchObject({passed:true,leadership:7});
    await expect(b.getByRole('dialog',{name:'Результат Battle-shock',exact:true})).toContainText('Проверка пройдена');
  });
});

for(const [total,inside] of [[9,true],[6,true],[9,false]] as const)
test('БАЗА-24 [08.03.01] Shadow до обычной проверки, '+(inside?'в шаге ':'перед шагом ')+total,async({browser,baseURL})=>{
  const s=seed([profile('Battle Sister',['ADEPTA SORORITAS','INFANTRY'],{rules:['Acts of Faith'],leadership:7})],
    [profile('Hive Tyrant',['TYRANIDS','MONSTER','SYNAPSE'],{rules:['Shadow in the Warp']})],
    [20,39],{phase:0,commandBattleShockStep:inside?'1:1:0':undefined,
      armyFactions:{1:'Adepta Sororitas',2:'Tyranids'},miracleDice:{1:[{id:1,value:6}]},miracleSerial:1,
      externalForcedMorale:{1:true},scores:{1:cp(1),2:cp(0)}});
  // It was already shocked and below half-strength at start of the step.
  s.models![0].battleShocked=true;s.models![0].wounds=2;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(b,live,{type:'unleashShadowInTheWarp'});
    await liveOK(a,live,{type:'resolveForcedMorale',dice:[3,total-3]});
    const state=live.current().snapshot;
    expect(state.battleShockResults?.at(-1)).toMatchObject({passed:total>=7,rule:'Shadow in the Warp'});
    expect(state.models![0].battleShocked).toBe(!inside||total<7);
    const roll={type:'rollBattleShock',id:'1-0-0-0',dice:[6,6]};
    if(inside) await liveBlocked(a,live,roll,/проверк|отряд/i);
    else {
      await liveOK(a,live,roll);
      expect(live.current().snapshot.models![0].battleShocked).toBe(false);
    }
  });
});

test('БАЗА-24 [01.06.01] Dark Pacts Leadership не накладывает Battle-shock',async({browser,baseURL})=>{
  const csm=profile('Legionary',['HERETIC ASTARTES','INFANTRY'],{leadership:7,wounds:20,rules:['Dark Pacts'],weapons:[shooter]});
  const s=seed([csm],[foe],[15,25],{phase:2,armyFactions:{1:'Heretic Astartes'},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),darkPact:{mode:'lethal'}});
    const post=live.current().snapshot;
    const label=live.current().events.at(-1)?.label??'';
    const dice=label.match(/(\d)\+(\d) = (\d+) · Ld 7\+/);
    expect(dice).not.toBeNull();
    const total=Number(dice![3]);
    expect(total).toBe(Number(dice![1])+Number(dice![2]));
    expect(post.diceStats?.[1]?.d6?.count).toBe(2);
    expect(label.includes('провален')).toBe(total<7);
    expect(post.models![0].wounds).toBeLessThanOrEqual(total<7?19:20);
    expect(!!post.models![0].battleShocked).toBe(false);
    expect(post.battleShockResults??[]).toHaveLength(0);
  });
});

async function expectTableQuarters25(overlay:ReturnType<Page['locator']>){
  await expect(overlay).toBeVisible();
  const rects=await overlay.locator('.secondary-area-primary polygon').evaluateAll(nodes=>nodes.map(node=>{
    const points=node.getAttribute('points')!.split(' ').map(point=>point.split(',').map(Number));
    return [Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),
      Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];
  }));
  const halfGap=0.5/25.4;
  const expected=[[0,0,30-halfGap,22-halfGap],[30+halfGap,0,60,22-halfGap],
    [0,22+halfGap,30-halfGap,44],[30+halfGap,22+halfGap,60,44]];
  expect(rects).toHaveLength(4);
  for(const [i,actual] of rects.entries())for(const [axis,value] of actual.entries())
    expect(value,'quarter '+i+' axis '+axis).toBeCloseTo(expected[i][axis],7);
  await expect(overlay.locator('mask circle')).toHaveAttribute('r','6');
}

test('БАЗА-25 [01.04.05] слой четвертей у обоих игроков: оси толщиной 1 мм',async({browser,baseURL})=>{
  await room(browser,baseURL!,seed([foe],[foe],[17,42]),async(a,b)=>{
    for(const p of [a,b]){
      await p.locator('.board-tools').getByRole('button',{name:'Четверти',exact:true}).click();
      await expectTableQuarters25(p.getByRole('img',{name:'Четверти',exact:true}));
    }
  });
});

const markBrave25=(id='1-0-0-0')=>({type:'useInsaneBravery',id});
for(const shock of [false,true])test('БАЗА-25 [15.04] Insane Bravery · был в шоке '+shock,async({browser,baseURL})=>{
  const sister=profile('Battle Sister',['ADEPTA SORORITAS','INFANTRY'],{rules:['Acts of Faith'],leadership:7});
  const s=seed([sister,sister],[foe],[20,25,39],{phase:0,commandBattleShockStep:'1:1:0',armyFactions:{1:'Adepta Sororitas'},
    miracleDice:{1:[{id:1,value:6}]},miracleSerial:1,scores:{1:cp(3),2:cp(2)}});
  for(const m of s.models!.slice(0,2))m.wounds=2;
  s.models![0].battleShocked=shock;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const prompt=a.getByRole('dialog',{name:'Проверка Battle-shock',exact:true});
    await expect(prompt).toBeVisible();
    await liveBlocked(b,live,markBrave25(),/Insane Bravery/);
    if(shock){
      await liveBlocked(a,live,markBrave25(),/Insane Bravery/);
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(3);
      await liveOK(a,live,{type:'rollBattleShock',id:'1-0-0-0',dice:[3,4]});
    }else{
      await liveOK(a,live,markBrave25());
      expect(live.current().snapshot.battleShockResults?.at(-1)).toMatchObject({rule:'Insane Bravery',passed:true,dice:[]});
      expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
      await liveBlocked(a,live,markBrave25('1-1-0-0'),/Insane Bravery/);
    }
    expect(!!live.current().snapshot.models![0].battleShocked).toBe(false);
    expect(live.current().snapshot.miracleDice?.[1]).toHaveLength(1);
  });
});

test('БАЗА-25 [15.04] Insane Bravery не применяется к Tormentors вне Command',async({browser,baseURL})=>{
  const holder=profile('Держатель',['INFANTRY'],{leadership:7});
  const incubi=profile('Incubi',['DRUKHARI','INFANTRY'],{rules:['Tormentors']});
  const s=seed([holder],[incubi],[20,21],{phase:4,phaseOpening:'1:1:4',externalForcedMorale:{1:true},scores:{1:cp(1),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(b,live,{type:'useMoraleAbility',id:'2-0-0-0',rule:'Tormentors',target:'all'});
    await liveBlocked(a,live,markBrave25(),/Insane Bravery|морал|Battle-shock/i);
    await liveOK(a,live,{type:'resolveForcedMorale',dice:[3,3]});
    expect(live.current().snapshot.models![0].battleShocked).toBe(true);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
  });
});

test('БАЗА-25 [01.04.05] Engage on All Fronts показывает те же четверти; очки вводит игрок',async({browser,baseURL})=>{
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
  const pack=missionPack.parse({...vitalPack,secondary:[...vitalPack.secondary,{id:'engage-on-all-fronts',name:'Engage on All Fronts'}]});
  const s=seed([foe],[foe],[17,42],{phase:4,round:2,scores:{1:cp(0),2:cp(0)},setup:reserveForms([]),
    missions:{pack,queued:[],players:{1:{...common,active:['engage-on-all-fronts'],primary:'Vital Link'},
      2:{...common,primary:'Destroyer’s Wrath'}}}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await a.getByRole('button',{name:'Миссии',exact:true}).click();
    const guide=a.getByRole('button',{name:'Показать местность',exact:true});
    await guide.click();
    await expectTableQuarters25(a.getByRole('img',{name:'Engage on All Fronts',exact:true}));
    expect(live.current().snapshot.scores?.[1]?.secondary).toBe(0);
    await liveOK(a,live,{type:'scoreSecondary',card:'engage-on-all-fronts',points:2,reason:'Ручной ввод VP по положению отрядов'});
    expect(live.current().snapshot.scores?.[1]?.secondary).toBe(2);
    await liveBlocked(a,live,{type:'scoreSecondary',card:'engage-on-all-fronts',points:2},/один раз|активную карту/);
  });
});

const blessed25=profile('World Eaters',['WORLD EATERS','INFANTRY'],{rules:['Blessings of Khorne'],weapons:[blade]});
const rage25={armyFactions:{1:'World Eaters'} as const,khorneBlessings:{1:{round:2,dice:[2,2,3,4,5,6,1,1],
  active:['Rage-Fuelled Invigoration' as const],finished:true}},scores:{1:cp(2),2:cp(0)}};
for(const mode of ['pileIn','consolidate'] as const)
for(const outside of [false,true])test('БАЗА-25 [12.03,12.08 FAQ] дальность цели и движения '+mode+' '+outside,async({browser,baseURL})=>{
  const cap=mode==='pileIn'?5:3;
  const enemy=21+cap+(outside?.05:0);
  const s=seed([blessed25],[foe],[20,enemy],{...rage25,phase:4,round:2,
    ...(mode==='pileIn'?{charges:{'1-0':{phase:'2:1:3',dice:[3,4],moved:true,successful:true}}}:
      {fightMovement:{...fightSteps,phase:'2:1:4',initialEngagement:['1-0']},
        fighting:{phase:'2:1:4',eligible:['1-0'],used:['1-0']}})});
  const x=mode==='pileIn'&&!outside?26-1:enemy-1;
  const command={type:'reformUnit',id:'1-0-0-0',fightMove:mode,pileInTargets:['2-0'],moves:[{id:'1-0-0-0',position:{x,y:19}}]};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(outside){
      await liveBlocked(a,live,command,/допустим.*цел|точку консолидации/i);
      expect(live.current().snapshot.models![0].position?.x).toBe(20);
    }else{
      await liveOK(a,live,command);
      expect(live.current().snapshot.models![0].position?.x).toBe(x);
    }
  });
});

for(const outside of [false,true])test('БАЗА-25 [12.08] дальность выбора цели на маркере '+outside,async({browser,baseURL})=>{
  const markerX=23.5+20/25.4+(outside?.05:0); // edge-to-edge, including the 40 mm marker
  const s=seed([blessed25],[foe],[20,43],{...rage25,phase:4,round:2,
    fightMovement:{...fightSteps,phase:'2:1:4',initialEngagement:['1-0']},
    fighting:{phase:'2:1:4',eligible:['1-0'],used:['1-0']},
    layout:{...plain,objectives:[{name:'Маркер',marker:{x:markerX,y:19}}]}});
  const action={type:'reformUnit',id:'1-0-0-0',fightMove:'consolidate',consolidationObjective:0,
    moves:[{id:'1-0-0-0',position:{x:23,y:19}}]};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(outside)await liveBlocked(a,live,action,/точку консолидации/);
    else await liveOK(a,live,action);
    expect(live.current().snapshot.models![0].position?.x).toBe(outside?20:23);
  });
});

test('БАЗА-25 [02.02.04,02.02.05] Crude Surgery сначала лечит раненого, потом возвращает модель',async({browser,baseURL})=>{
  const head=profile('Painboy',['ORKS','CHARACTER','INFANTRY'],{wounds:4,rules:['Crude Surgery']}).models[0];
  const nob=profile('Nob',['ORKS','INFANTRY'],{wounds:2}).models[0];
  const s=seed([{name:'Nobz with Painboy',models:[head,nob,nob]}],[foe],[20,21.3,22.6,43],
    {phase:0,round:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].wounds=1;
  s.models![2].wounds=0;s.models![2].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const cmd={type:'healCommandUnit',id:s.models![0].id};
    await liveOK(a,live,cmd);
    const before=live.current().snapshot;
    expect(before.models!.slice(0,3).map(m=>m.wounds)).toEqual([4,2,0]);
    expect(before.reanimation?.queue[0]).toMatchObject({unit:'1-0',rule:'Crude Surgery',remaining:2});
    await liveBlocked(a,live,{type:'resolveReanimation',unit:'1-0',target:s.models![1].id},/выберите допустимую/i);
    await liveOK(a,live,{type:'resolveReanimation',unit:'1-0',target:s.models![2].id,position:{x:22.6,y:19}});
    expect(live.current().snapshot.models!.slice(0,3).map(m=>m.wounds)).toEqual([4,2,2]);
    await liveBlocked(a,live,cmd,/лечение отряда сейчас недоступно/i);
  });
});

test('БАЗА-25 [02.02.04,02.02.05] Caducatrix лечит только носителя, избыток не воскрешает',async({browser,baseURL})=>{
  const keywords=['ADEPTUS CUSTODES','INFANTRY'];
  const captain={...profile('Shield-Captain',[...keywords,'CHARACTER'],{wounds:7}),enhancements:['Pareldor’s Caducatrix'],attachedTo:0};
  const s=seed([profile('Custodian Guard',keywords,{wounds:3,count:2}),captain],[foe],[20,21.3,22.6,43],
    {phase:0,round:2,phaseOpening:'2:1:0',armyFactions:{1:'Adeptus Custodes'},rosterDetachments:{1:['Aquilan Shield']}});
  const alive=s.models!.find(m=>m.name==='Custodian Guard')!;
  const dead=s.models!.filter(m=>m.name==='Custodian Guard')[1];
  const bearer=s.models!.find(m=>m.name==='Shield-Captain')!;
  alive.wounds=2; dead.wounds=0;dead.position=null;bearer.wounds=6;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const cmd={type:'useCommandHealing',rule:'Pareldor’s Caducatrix',id:bearer.id};
    await liveBlocked(a,live,{...cmd,id:alive.id},/Pareldor/);
    await liveOK(a,live,cmd);
    const after=live.current().snapshot.models!;
    expect([alive,dead,bearer].map(m=>after.find(x=>x.id===m.id)!.wounds)).toEqual([2,0,7]);
    expect(live.current().snapshot.reanimation).toBeUndefined();
    await liveBlocked(a,live,cmd,/Pareldor/);
  });
});

test('БАЗА-25 КОНТРОЛЬ [15.05] Crushing Impact · 10 кубиков T, 3 самому и не более 6 цели',async({browser,baseURL})=>{
  const tank=profile('Машина T10',['VEHICLE'],{toughness:10,wounds:20});
  const target=profile('Цель',['INFANTRY'],{wounds:20});
  const s=seed([tank],[target,target],[18,24,40],{phase:3,scores:{1:cp(2),2:cp(0)},
    charges:{'1-0':{phase:'1:1:3',dice:[6,6],moved:false,targets:['2-0']}}});
  const cmd={type:'useCrushingImpact',id:'1-0-0-0',target:'2-0'};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,cmd,/Crushing Impact/);
    await liveOK(a,live,{type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:23,y:19}}]});
    await liveBlocked(a,live,{...cmd,target:'2-1'},/Crushing Impact/);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
    await liveOK(a,live,cmd);
    expect(live.current().events.slice().reverse().find(e=>e.label.includes('Crushing Impact')&&e.label.includes('D6:'))?.label)
      .toMatch(/D6: 1, 1, 1, 5, 5, 5, 5, 5, 5, 5/);
    expect(live.current().snapshot.models!.map(m=>m.wounds)).toEqual([17,14,20]);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await liveBlocked(a,live,cmd,/Crushing Impact/);
  });
});

for(const variant of ['alive','destroyed','not Warlord'] as const)
test('БАЗА-25 [07.01.01,08.02.01] CP двух игроков при смене хода и раунда '+variant,async({browser,baseURL})=>{
  const strategic=profile('Grand Master',['GREY KNIGHTS','INFANTRY','CHARACTER'],{rules:['Strategic Commander']});
  const s=seed([strategic,foe],[foe],[15,20,41],{phase:4,round:2,active:1,armyFactions:{1:'Grey Knights'},
    scores:{1:cp(2),2:cp(4)}});
  if(variant!=='not Warlord')s.models![0].keywords!.push('WARLORD');
  if(variant==='destroyed'){s.models![0].wounds=0;s.models![0].position=null;}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const go=async(round:number,seat:Seat)=>{
      for(let i=0;i<12;i++){
        const post=live.current().snapshot;
        if(post.phase===0&&post.round===round&&post.active===seat)break;
        await advanceAuditPhase(a,b,live);
      }
      const post=live.current().snapshot;
      expect([post.round,post.active,post.phase]).toEqual([round,seat,0]);
      return [post.scores?.[1]?.cp,post.scores?.[2]?.cp];
    };
    expect(await go(2,2)).toEqual([3,5]); // Both get Core CP; no extra CP mid-round.
    expect(await go(3,1)).toEqual([variant==='alive'?5:4,6]); // Warlord's CP + both Core CP.
    const log=live.current().events.at(-1)?.label??'';
    if(variant==='alive')expect(log).toMatch(/Strategic Commander.*обоим \+1 CP/);
    else expect(log).not.toContain('Strategic Commander');
  });
});

for(const [x,z,legal] of [[23,5,true],[23.05,5,false],[23,5.05,false]] as const)
test('БАЗА-25 [03.04,03.04.01] Engagement · край базы '+(x-21).toFixed(2)+'″ и высота '+z,async({browser,baseURL})=>{
  const platform=rect(22.5,17,3,4);
  const s=seed([fighter('Атакующий')],[foe],[20,x],{phase:4,fightMovement:fightSteps,
    layout:{...plain,terrain:[{name:'Площадка',category:'dense',height:z,polygon:platform,
      platforms:[{height:z,polygon:platform}]}]},scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.z=z;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const cmd={...auditShotW(0),mode:'melee'};
    if(legal){
      await liveOK(a,live,cmd);
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live);
      expect(live.current().snapshot.lastShot?.sequence).toBe(1);
    }else{
      await liveBlocked(a,live,cmd,/не.*(бо|досту)|зон|дистанц|поряд|цель|очередь другого отряда/i);
      expect(live.current().snapshot.lastShot).toBeUndefined();
    }
  });
});

for(const enemyType of ['INFANTRY','VEHICLE'])test('БАЗА-25 [17.01] Normal Move танка через вражеский '+enemyType,async({browser,baseURL})=>{
  const tank=profile('Танк',['VEHICLE']);
  const enemy=profile('Блокирующий отряд',[enemyType]);
  const s=seed([tank],[enemy],[20,23],{phase:1});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const cmd={type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:27,y:19}}]};
    if(enemyType==='INFANTRY'){
      await liveOK(a,live,cmd);
      await advanceAuditPhase(a,b,live);
      expect(live.current().snapshot.models![0].position).toEqual({x:27,y:19});
      expect(live.current().snapshot.phase).toBe(2);
    }else{
      await liveBlocked(a,live,cmd,/пересеч|движен|огранич|не позволяют двигаться сквозь/i);
      expect(live.current().snapshot.models![0].position?.x).toBe(20);
    }
  });
});

test('БАЗА-26 [09.02,09.05.01] завершённый Normal Move нельзя начать снова, даже в пределах M',async({browser,baseURL})=>{
  const s=seed([foe,foe],[foe],[20,29,42],{phase:1,round:2});
  const move=(id:string,x:number)=>({type:'reformUnit',id,moves:[{id,position:{x,y:19}}]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,move('1-0-0-0',21));
    await liveBlocked(a,live,move('1-0-0-0',22),/уже заверш|уже.*перемещ|Normal Move/i);
    expect(live.current().snapshot.models![0].position?.x).toBe(21);
    await liveOK(a,live,move('1-1-0-0',30));
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(2);
  });
});

test('БАЗА-26 [09.02,09.02.01,09.05.01] отдельные модели одного черновика и затем другой отряд',async({browser,baseURL})=>{
  const two=profile('Отряд из двух моделей',['INFANTRY'],{count:2});
  const s=seed([two,foe],[foe],[20,21.4,30,44],{phase:1,round:2});
  const move=(id:string,x:number,y=19)=>({type:'placeModel',id,position:{x,y}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const [first,second,other]=s.models!;
    await liveOK(a,live,move(first.id,20,20.2));
    expect(live.current().snapshot.proximityMoveDraft).toContain('1-0');
    await liveBlocked(a,live,move(other.id,31),/сначала.*(заверш|движ)|текущ.*движ/i);
    await liveBlocked(a,live,{type:'rollAdvance',id:other.id},/сначала.*заверш/i);
    await liveOK(a,live,move(second.id,21.4,20.2));
    await liveOK(a,live,{type:'checkUnit',id:first.id});
    await liveBlocked(a,live,move(first.id,20,21.2),/уже заверш|уже.*перемещ|Normal Move/i);
    await liveOK(a,live,move(other.id,31));
    expect(live.current().snapshot.models!.slice(0,3).map(m=>m.position)).toEqual([{x:20,y:20.2},{x:21.4,y:20.2},{x:31,y:19}]);
  });
});

for(const variant of ['stationary','rotate','translate'] as const)
test('БАЗА-26 [09.04] Tripwires · '+variant+' без повторного триггера',async({browser,baseURL})=>{
  const mover=profile('Пехота',['INFANTRY']);
  const defender=profile('Носитель Tripwires',['ASTRA MILITARUM','CHARACTER','INFANTRY'],{rules:['Tripwires']});
  const s=seed([mover],[defender],[20,26],{phase:1,round:2,rosterDetachments:{2:['Recon Element']},
    armyFactions:{2:'Astra Militarum'},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id='1-0-0-0',command={type:'placeModel',id,
      position:{x:variant==='translate'?21:20,y:19},angle:variant==='rotate'?90:0};
    await liveOK(a,live,command);
    const after=live.current().snapshot;
    const rolls=()=>live.current().events.filter(e=>e.label.includes('Tripwires · Пехота')).length;
    expect(after.models![0].angle??0).toBe(variant==='rotate'?90:0);
    expect(rolls()).toBe(variant==='stationary'?0:1);
    expect(after.models![0].movedOnTurn===5).toBe(variant!=='stationary');
    await liveOK(a,live,{type:'checkUnit',id});
    expect(rolls()).toBe(variant==='stationary'?0:1);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(2);
    expect(rolls()).toBe(variant==='stationary'?0:1);
  });
});

for(const variant of ['nearest/held','nearest/free','far/held','nearest/held by shooter'] as const)
test('БАЗА-26 [02.03.01] Lokhust Destroyers · '+variant,async({browser,baseURL})=>{
  const close=variant!=='far/held';
  const held=variant==='nearest/held'||variant==='far/held';
  const x=close?24:32,y=close?19:22.5;
  const atk={...shooter,name:'Тестовая гаусс-пушка',range:36,attacks:48,strength:9,ap:-1};
  const destroyer=profile('Lokhust Destroyers',['NECRONS','DESTROYER CULT','MOUNTED'],
    {wounds:8,rules:['Hard-wired for Destruction'],weapons:[atk]});
  const enemy=profile('Цель',['INFANTRY'],{wounds:180,oc:held?2:0});
  const s=seed([destroyer],[enemy,enemy],[14,24,32],{phase:2,round:2,armyFactions:{1:'Necrons'},
    layout:{...plain,objectives:[{name:'Маркер для реролла',marker:{x,y}}]},scores:{1:cp(0),2:cp(0)}});
  s.models![2].position!.y=22.5;
  if(variant==='nearest/held by shooter')s.objectiveState=[{controller:1,override:{controller:1,actor:1,reason:'Фикстура контроля'}}];
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0,close?'2-0-0-0':'2-1-0-0'));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    const indexes=pool.hit.rolls.flatMap((roll,index)=>close&&(held?roll<3:roll===1)?[index]:[]);
    expect(pool.hitRerolls.map(r=>r.index)).toEqual(indexes);
    expect(pool.hitRerolls.every(r=>r.source==='Hard-wired for Destruction')).toBe(true);
  });
});

test('БАЗА-26 [09.02,09.05.01] один выбранный отряд, новый Normal Move в следующую Movement',async({browser,baseURL})=>{
  test.setTimeout(105000);
  const s=seed([foe,foe],[foe],[17,26,47],{phase:1,round:2,scores:{1:cp(0),2:cp(0)}});
  const id='1-0-0-0',other='1-1-0-0';
  const pos=(x:number)=>({x,y:19});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,{type:'positionSelection',id,moves:[
      {id,position:pos(18)},{id:other,position:pos(27)}]},/одного отряда/);
    await liveOK(a,live,{type:'moveUnit',id,position:pos(18)});
    await liveBlocked(a,live,{type:'rollAdvance',id},/уже завершил Normal Move/);
    for(let i=0;i<16;i++){
      const current=live.current().snapshot;
      if(current.active===1&&current.round===3&&current.phase===1)break;
      await advanceAuditPhase(a,b,live);
    }
    const current=live.current().snapshot;
    expect([current.active,current.round,current.phase]).toEqual([1,3,1]);
    await liveOK(a,live,{type:'moveUnit',id,position:pos(19)});
    expect(live.current().snapshot.models![0].position?.x).toBe(19);
  });
});

test('БАЗА-26 [03.01.04,09.05.01] путь из двух отрезков и поворот в пределах одного Normal Move',async({browser,baseURL})=>{
  const s=seed([foe],[foe],[20,43],{phase:1,round:2});
  const id='1-0-0-0',cmd=(extra=0)=>({type:'reformUnit',id,moves:[{id,position:{x:24,y:23+extra},angle:90,
    waypoints:[{x:24,y:19}]}]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,cmd(.05),/лимит|8″/i);
    await liveOK(a,live,cmd());
    expect(live.current().snapshot.models![0]).toMatchObject({position:{x:24,y:23},angle:90,
      movementUsed:{phase:'2:1:1',distance:8}});
  });
});

test('БАЗА-26 [09.02.02] доступен Ordered Retreat, но можно выбрать Desperate Escape',async({browser,baseURL})=>{
  const s=seed([foe],[foe],[20,22],{phase:1,round:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id='1-0-0-0';
    await a.locator('[data-board-model="'+id+'"]').click();
    await expect(a.getByRole('button',{name:'Fall Back · Ordered Retreat',exact:true})).toBeVisible();
    await a.getByRole('button',{name:'Fall Back · Desperate Escape',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.fallBacks?.['1-0']?.mode).toBe('desperate');
    await liveBlocked(a,live,{type:'declareFallBack',id,mode:'ordered'},/Fall Back|режим|отряд/i);
    await liveOK(a,live,{type:'finishFallBack',unit:'1-0',moves:[{id,position:{x:16,y:19}}]});
    expect(live.current().snapshot.models![0].position?.x).toBe(16);
  });
});

test('БАЗА-26 [02.03.01] Lokhust Destroyers · более близкий Lone Operative недоступен',async({browser,baseURL})=>{
  const gun={...shooter,range:36,attacks:48,strength:9};
  const source=profile('Lokhust Destroyers',['NECRONS','DESTROYER CULT','MOUNTED'],
    {rules:['Hard-wired for Destruction'],weapons:[gun]});
  const hidden=profile('Ближайший Lone Operative',['INFANTRY'],{rules:['Lone Operative'],wounds:180});
  const target=profile('Доступная цель',['INFANTRY'],{wounds:180});
  const s=seed([source],[hidden,target],[14,28,32],{phase:2,round:2,scores:{1:cp(0),2:cp(0)},
    layout:{...plain,objectives:[{name:'Контроль',marker:{x:32,y:23}}]}});
  s.models![2].position!.y=23;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,auditShotW(0),/Lone Operative|дальност|12″/i);
    await liveOK(a,live,auditShotW(0,'2-1-0-0'));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.hitRerolls.map(r=>r.index)).toEqual(pool.hit.rolls.flatMap((roll,i)=>roll<3?[i]:[]));
    expect(pool.hitRerolls.every(r=>r.source==='Hard-wired for Destruction')).toBe(true);
  });
});

const move27=(id:string,x:number,y=19)=>({type:'reformUnit',id,moves:[{id,position:{x,y}}]});
for(const late of [false,true])test('БАЗА-27 [09.01] Prescient Redeployment · после обычного движения '+late,async({browser,baseURL})=>{
  const knight=profile('Grey Knights',['GREY KNIGHTS','INFANTRY'],{rules:['Deep Strike','Gate of Infinity','Prescient Redeployment']});
  const s=seed([knight,foe],[foe],[18,28,45],{phase:0,round:2,layout:reserveBoard,setup:reserveForms([]),
    armyFactions:{1:'Grey Knights'},rosterDetachments:{1:['Augurium Task Force']},scores:{1:cp(0),2:cp(0)}});
  const use={type:'returnToReserves',id:'1-0-0-0',mode:'reserve',source:{kind:'datasheet',rule:'Prescient Redeployment'}};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,use,/Prescient Redeployment|резерв/);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(1);
    if(late){
      await liveOK(a,live,move27('1-1-0-0',29));
      await liveBlocked(a,live,use,/Prescient Redeployment|резерв/);
      expect(live.current().snapshot.models![0].position?.x).toBe(18);
    }else{
      await liveOK(a,live,use);
      expect(live.current().snapshot.models![0].position).toBeNull();
      await expect(b.locator('[data-board-model="1-0-0-0"]')).toHaveCount(0);
    }
  });
});

test('БАЗА-27 [09.02.03,09.03] выход резерва между движениями; эффект в конце Movement',async({browser,baseURL})=>{
  const gun=profile('Резерв Tyranids',['TYRANIDS','INFANTRY'],{rules:['Deep Strike'],
    weapons:[{...shooter,range:48,hit:3,attacks:45,strength:7}]});
  const s=seed([foe,gun,foe],[auditResilient],[16,0,25,43],{phase:1,round:2,layout:reserveBoard,setup:reserveForms([1],[1]),
    armyFactions:{1:'Tyranids'},rosterDetachments:{1:['Subterranean Assault']},scores:{1:cp(1),2:cp(0)}});
  s.models![1].position=null;
  const strat=(unit:string)=>({type:'useSubterraneanArrivalStratagem',rule:'Enfilading Emergence',unit});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,move27('1-0-0-0',16.5));
    await liveOK(a,live,reservesAct('1-1-0-0',29));
    expect(live.current().snapshot.arrivals?.['1-1']).toMatchObject({method:'reserve',phase:1});
    await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
    await liveOK(a,live,move27('1-2-0-0',24));
    await liveBlocked(a,live,strat('1-1'),/Enfilading Emergence/);
    await liveOK(a,live,{type:'request'});
    await liveBlocked(a,live,strat('1-2'),/Enfilading Emergence/);
    await liveOK(a,live,strat('1-1'));
    await liveBlocked(a,live,strat('1-1'),/Enfilading Emergence/);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(2);
    await liveOK(a,live,auditShotW(0,'2-0-0-0','1-1-0-0'));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const p=live.current().snapshot.lastShot!.dicePools![0];
    expect(p.extraHits).toBe(p.resolvedHits.filter(n=>n===6).length);
    expect(p.extraHits).toBeGreaterThan(0);
  });
});

for(const later of ['выставление повторно','движение транспорта'] as const)
test('БАЗА-27 [03.02.01] не удалось выставить всех пассажиров · '+later,async({browser,baseURL})=>{
  const pair=profile('Два пассажира',['INFANTRY'],{count:2});
  const s=seed([carrier,pair],[foe],[20,0,0,44],{phase:1,round:2,setup:auditVSetup([{unit:1,transport:'1-0-0-0'}])});
  s.models![1].position=null;s.models![2].position=null;
  const set=(x:number,y:number)=>({type:'arriveUnit',id:'1-1-0-0',mode:'tactical',placements:[
    {id:'1-1-0-0',position:{x:23,y:19}},{id:'1-1-0-1',position:{x,y}}]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const before=live.current().snapshot;
    await liveBlocked(a,live,set(29,19),/3″|связ|дистанц|высад/i);
    const after=live.current().snapshot;
    expect(after.models).toEqual(before.models);
    expect(after.setup?.formations).toEqual(before.setup?.formations);
    expect(after.arrivals).toEqual(before.arrivals);
    await expect(b.locator('[data-board-model="1-1-0-0"]')).toHaveCount(0);
    if(later==='движение транспорта')await liveOK(a,live,move27('1-0-0-0',20.5));
    else{
      await liveOK(a,live,set(22.7,20.2));
      expect(live.current().snapshot.arrivals?.['1-1']?.method).toBe('transport');
      await expect(b.locator('[data-board-model="1-1-0-1"]')).toBeVisible();
    }
  });
});

for(const attached of [false,true])test('БАЗА-27 [02.06.01] Synaptic Control · телохранитель '+attached,async({browser,baseURL})=>{
  const gun=profile('Проверочный стрелок',['INFANTRY'],{weapons:[{...shooter,attacks:20,hit:null,strength:15,ap:-6,damage:3,keywords:['Torrent']}]});
  const bearer={...profile('Носитель',['TYRANIDS','SYNAPSE','CHARACTER','INFANTRY'],{rules:['Leader'],wounds:90}),enhancements:['Synaptic Control']};
  const guard=profile('Телохранитель',['TYRANIDS','INFANTRY'],{wounds:90});
  const s=seed([gun],attached?[guard,{...bearer,attachedTo:0}]:[bearer],attached?[15,25,27]:[15,25],{
    phase:2,round:2,armyFactions:{2:'Tyranids'},rosterDetachments:{2:['Synaptic Nexus']},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const damage=live.current().snapshot.lastShot!.dicePools![0].damage;
    expect(damage.length).toBeGreaterThan(0);
    expect(damage.every(d=>d.id==='2-0-0-0'&&d.rolled===(attached?3:2))).toBe(true);
  });
});

for(const [named,hasVulkan] of [[true,true],[false,true],[true,false]] as const)
test('БАЗА-27 [02.01.01] имя Infernus Squad '+named+', Vulkan '+hasVulkan,async({browser,baseURL})=>{
  const army=['ADEPTUS ASTARTES','INFANTRY'];
  const unit={...profile('Обычная модель',army),name:named?'Infernus Squad':'Контрольный отряд'};
  const vulkan=profile('Vulkan He’stan',[...army,'CHARACTER']);
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
  const s=seed(hasVulkan?[unit,vulkan]:[unit],[foe],hasVulkan?[15,20,40]:[15,40],{phase:1,round:2,
    rosterDetachments:{1:["Forgefather's Seekers"]},armyFactions:{1:'Adeptus Astartes'},vulkanObjectives:hasVulkan?{'1-1-0-0':0}:undefined,
    scores:{1:cp(0),2:cp(0)},layout:{...plain,objectives:[{name:'Центральная цель 1',marker:{x:15,y:19}}]},
    setup:{sideWinner:1,defender:1,ready:[1,2]},
    missions:{pack:vitalPack,queued:[],players:{1:{...common,primary:'Vital Link'},2:{...common,primary:'Destroyer’s Wrath'}}}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'rollAdvance',id:'1-0-0-0'});
    await liveOK(a,live,move27('1-0-0-0',16));
    await advanceAuditPhase(a,b,live);
    const action={type:'beginObjectiveMissionAction',unit:'1-0',objective:0};
    if(named&&hasVulkan)await liveOK(a,live,action);
    else await liveBlocked(a,live,action,/не может выполнить действие|Advance/i);
  });
});

for(const [diameter,gap,enemy,allowed] of [[90,1,false,true],[90,1.05,false,false],[90,0.5,true,false],
  [60,.3,false,true],[60,1,false,false],[76.2,0,false,true],[76.2,0.4,false,false]] as const)
test('БАЗА-28 [03.02.02] высадка широкой базы '+[diameter,gap,enemy].join('/'),async({browser,baseURL})=>{
  const raven=profile('Stormraven Gunship',['ADEPTUS ASTARTES','TRANSPORT','VEHICLE','FLY','AIRCRAFT'],
    {footprint:{shape:'oval',width:120,length:92},transport:{capacity:12,accepts:['INFANTRY','DREADNOUGHT']}});
  const dread=profile('Redemptor Dreadnought',['ADEPTUS ASTARTES','VEHICLE','DREADNOUGHT'],
    {footprint:{shape:'round',diameter},wounds:12});
  const s=seed([raven,dread],[foe],[20,0,50],{phase:1,round:2,
    setup:auditVSetup([{unit:1,transport:'1-0-0-0'}])});
  s.models![1].position=null;
  const x=20+(s.models![0].width+s.models![1].width)/50.8+gap;
  if(enemy)s.models![2].position={x:x+diameter/50.8+1.5,y:19};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const cmd={...reservesAct('1-1-0-0',x),mode:'tactical'};
    if(allowed){
      await liveOK(a,live,cmd);
      expect(live.current().snapshot.arrivals?.['1-1']?.method).toBe('transport');
      await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
    }else{
      await liveBlocked(a,live,cmd,/дистанцию высадки|зоне боя/);
      expect(live.current().snapshot.models![1].position).toBeNull();
      expect(live.current().snapshot.setup?.formations?.[1]?.passengers).toHaveLength(1);
    }
  });
});

for(const infiltrates of [true,false])test('БАЗА-28 [03.02.03] Kroot Ambush · обычные ограничения развёртывания '+infiltrates,async({browser,baseURL})=>{
  const source=profile('Kroot Trail Shaper',["T’AU EMPIRE",'KROOT','INFANTRY','CHARACTER'],{rules:['Kroot Ambush','Infiltrators']});
  const other=profile('Kroot передислокация',["T’AU EMPIRE",'KROOT','INFANTRY'],{rules:infiltrates?['Infiltrators']:[]});
  const s=seed([source,other],[foe],[7,9,51],{layout:auditZones,firstPlayer:undefined,phase:0,
    setup:{...reserveForms([]),deployment:{next:null,completed:['1-0','1-1','2-0'],skip:[]},redeployment:{next:1,passes:0}}});
  const begin={type:'beginDatasheetRedeploy',id:'1-0-0-0',rule:'Kroot Ambush'};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(b,live,begin,/передислокац/i);
    await liveOK(a,live,begin);
    await liveOK(a,live,move27('1-0-0-0',33));
    await liveBlocked(a,live,move27('1-1-0-0',41),/Infiltrators|зон/i);
    if(infiltrates)await liveOK(a,live,move27('1-1-0-0',35.5));
    else{
      await liveBlocked(a,live,move27('1-1-0-0',35.5),/Infiltrators|зон/i);
      await liveOK(a,live,move27('1-1-0-0',10));
    }
    await liveOK(a,live,{type:'finishDatasheetRedeploy'});
    expect(live.current().snapshot.models!.map(m=>m.position?.x)).toEqual([33,infiltrates?35.5:10,51]);
    expect(live.current().snapshot.setup?.redeployment?.next).toBe(2);
  });
});

for(const variant of ['точно','быстрый за пределом','медленный за пределом'] as const)
test('БАЗА-28 [03.01.01] разные M в одном отряде · '+variant,async({browser,baseURL})=>{
  const squad=profile('Смешанный отряд',['INFANTRY'],{movement:6});
  squad.models.push({...squad.models[0],name:'Быстрая модель',movement:9});
  const s=seed([squad],[foe],[21.5,20,47],{phase:1,round:2});
  s.models![1].position!.y=20.5;
  const moves=[{id:s.models![0].id,position:{x:27.5+(variant==='медленный за пределом'?.05:0),y:19}},
    {id:s.models![1].id,position:{x:29+(variant==='быстрый за пределом'?.05:0),y:20.5}}];
  const cmd={type:'reformUnit',id:s.models![0].id,moves};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(variant==='точно'){
      await liveOK(a,live,cmd);
      expect(live.current().snapshot.models!.slice(0,2).map(m=>m.position)).toEqual(moves.map(m=>m.position));
    }else{
      await liveBlocked(a,live,cmd,/лимит|превышает|Movement/i);
      expect(live.current().snapshot.models!.slice(0,2).map(m=>m.position)).toEqual(s.models!.slice(0,2).map(m=>m.position));
    }
  });
});

for(const variant of ['Deep Strike в зоне врага','R2 зона врага','предел дистанции','предел края'] as const)
test('БАЗА-29 [18.04.01] Rapid Disembark наследует Ingress · '+variant,async({browser,baseURL})=>{
  const deep=variant==='Deep Strike в зоне врага';
  const carrier=profile('Тестовый транспорт',['VEHICLE','TRANSPORT'],{transport:{capacity:12,accepts:['INFANTRY']},
    rules:deep?['Deep Strike']:[]});
  const passenger=profile('Тестовый пассажир',['INFANTRY'],{weapons:[shooter]});
  const zone=variant==='R2 зона врага';
  const distance=variant==='предел дистанции';
  const base=reserveForms([0],deep?[0]:undefined);
  const setup={...base,formations:{...base.formations,1:{...base.formations[1],passengers:[{unit:1,transport:'1-0-0-0'}]}}};
  const s=seed([carrier,passenger],[foe],[0,0,deep?29:distance?24:33],{phase:1,round:2,layout:reserveBoard,setup});
  s.models![0].position=null;s.models![1].position=null;
  s.models![2].position!.y=deep?19:distance?5.4:8;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const cx=deep?50:zone?47:distance?13.85:10;
    const cy=deep?19:zone?4:distance?5.4:5.4;
    await liveOK(a,live,reservesAct('1-0-0-0',cx,cy));
    expect(live.current().snapshot.arrivals?.['1-0']).toMatchObject({method:'reserve',deepStrike:deep});
    const landing=(x:number,y:number)=>({...reservesAct('1-1-0-0',x,y),mode:'rapid'});
    if(deep){
      await liveOK(a,live,landing(51.1,19));
    }else if(zone){
      await liveBlocked(a,live,landing(48.55,4),/зоне противника/i);
      await liveOK(a,live,landing(45.85,4));
    }else if(distance){
      await liveBlocked(a,live,landing(15,5.4),/больше 8″/i);
      await liveOK(a,live,landing(14.95,5.4));
    }else{
      await liveBlocked(a,live,landing(10,6.55),/6″.*края/i);
      await liveOK(a,live,landing(11.2,5.4));
    }
    expect(live.current().snapshot.arrivals?.['1-1']).toMatchObject({method:'transport',rapid:true});
    await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
  });
});

for(const [wide,aircraft,gap] of [[true,false,0],[true,false,0.05],[false,false,0],[true,true,0]] as const)
test('БАЗА-29 [03.02.02,20.04] база резерва · '+[wide,aircraft,gap].join('/'),async({browser,baseURL})=>{
  const size=wide?165.1:152.4;
  const unit=profile('Контрольная крупная база',['VEHICLE',...(aircraft?['AIRCRAFT','FLY']:[])],{
    footprint:{shape:'round',diameter:size},movement:20,weapons:[{...shooter,range:40}]});
  const s=seed([unit],[foe],[0,16.5],{phase:1,round:2,layout:reserveBoard,setup:reserveForms([0])});
  s.models![0].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id='1-0-0-0', place=reservesAct(id,size/50.8+gap);
    if(gap) {
      await liveBlocked(a,live,place,/края|границ/i);
      return;
    }
    await liveOK(a,live,place);
    await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
    expect(live.current().snapshot.arrivals?.['1-0']?.largeSetupRestrictions??false).toBe(wide&&!aircraft);
    if(wide&&!aircraft)await liveBlocked(a,live,{type:'rollAdvance',id},/не может двигаться|выставлен/i);
    await advanceAuditPhase(a,b,live);
    if(wide&&!aircraft)await liveBlocked(a,live,auditShotW(0),/крупная база из резерва/i);
    else {
      await liveOK(a,live,auditShotW(0));
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live);
      await clearAttackResults(a,b);
    }
    if(!aircraft&&wide){
      await advanceAuditPhase(a,b,live);
      await liveBlocked(a,live,{type:'rollCharge',id,targets:['2-0']},/крупная база из резерва/i);
    }
  });
});

test('БАЗА-29 [18.04.01] Deep Strike транспорта, высадка кнопками в центре поля',async({browser,baseURL})=>{
  const carrier=profile('Тестовый транспорт Deep Strike',['VEHICLE','TRANSPORT'],{transport:{capacity:12,accepts:['INFANTRY']},rules:['Deep Strike']});
  const passenger=profile('Пассажир Deep Strike',['INFANTRY']);
  const forms=reserveForms([0],[0]);
  const setup={...forms,formations:{...forms.formations,1:{...forms.formations[1],passengers:[{unit:1,transport:'1-0-0-0'}]}}};
  const s=seed([carrier,passenger],[foe],[0,0,14],{phase:1,round:2,layout:reserveBoard,setup});
  s.models![0].position=null;s.models![1].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,reservesAct('1-0-0-0',31));
    const ui=a.getByRole('button',{name:/Пассажир Deep Strike.*1-1-0-0/i}).first();
    await ui.click();
    const board=a.getByLabel('Игровое поле');
    const box=(await board.boundingBox())!;
    await board.click({position:{x:box.width*32.7/60,y:box.height*19/44}});
    await expect.poll(()=>live.current().snapshot.arrivals?.['1-1']?.method).toBe('transport');
    await expect(b.locator('[data-board-model="1-1-0-0"]')).toBeVisible();
  });
});

for(const mode of ['defend','fray'] as const)
test('БАЗА-30 [18.04.01 FAQ,15.11] после реальной Rapid Disembark нельзя Heroic Intervention · '+mode,async({browser,baseURL})=>{
  test.setTimeout(75000);
  const rhino=profile('Rhino',[ec,'VEHICLE','TRANSPORT'],{wounds:30,transport:{capacity:6,accepts:[ec]}});
  const passengers=profile('Пассажиры',[ec,'INFANTRY']);
  const ordinary=profile('Пеший контроль',[ec,'INFANTRY']);
  const target=profile('Цель вражеского Charge',[ec,'INFANTRY']);
  const s=seed([rhino,passengers,ordinary,target],[foe],[20,0,26.5,30,26.95],{
    phase:2,active:2,scores:{1:cp(4),2:cp(0)},
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[{unit:1,transport:'1-0-0-0'}]},2:{reserves:[],passengers:[]}}},
    rosterDetachments:{1:['Rapid Evisceration']}});
  s.models![1].position=null;s.models![2].position!.y=23;
  let completed=false;
  for(let attempt=0;attempt<4&&!completed;attempt++)await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(b,live,{type:'proposeShot',attacker:'2-0-0-0',target:'1-0-0-0',weapon:0});
    await a.getByRole('button',{name:/Reactive Disembarkation.*Rhino.*1 CP/}).click();
    await expect.poll(()=>live.current().snapshot.scores?.[1]?.cp).toBe(3);
    await liveOK(a,live,{...reservesAct('1-1-0-0',23,21.5),mode:'rapid'});
    expect(live.current().snapshot.arrivals?.['1-1']).toMatchObject({method:'transport',active:2,rapid:true});
    expect(live.current().snapshot.stratagemTargetsUsed?.['1-0']).toBe('1:2:2');
    expect(live.current().snapshot.stratagemTargetsUsed?.['1-1']).not.toBe('1:2:2');
    await liveOK(a,live,{type:'approve'});
    await finishAllocationsU(b,a,live);
    await clearAttackResults(a,b);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(3);
    await liveOK(b,live,{type:'rollCharge',id:'2-0-0-0',targets:['1-3']});
    if(live.current().snapshot.charges?.['2-0']?.failed)return;
    await liveOK(b,live,{type:'reformUnit',id:'2-0-0-0',moves:[{id:'2-0-0-0',position:{x:29,y:19}}]});
    expect(live.current().snapshot.charges?.['2-0']).toMatchObject({moved:true,successful:true});
    await liveOK(b,live,{type:'request'});
    await liveOK(a,live,{type:'react'});
    const use=(i:number)=>({type:'rollCountercharge',id:'1-'+i+'-0-0',mode,targets:['2-0']});
    await liveBlocked(a,live,use(1),/высад|Rapid Disembark/i);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(3);
    await liveOK(a,live,use(2));
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(mode==='defend'?2:1);
    expect(live.current().snapshot.charges?.['1-2']?.dice).toHaveLength(2);
    completed=true;
  });
  expect(completed).toBe(true);
});

test('БАЗА-30 [08.03.01] Dismay и половина сил в одном Battle-shock Step',async({browser,baseURL})=>{
  const defender=profile('Проверочная пехота',['INFANTRY'],{wounds:12,leadership:7});
  const knight=profile('Knight Abominant',['CHAOS KNIGHTS','VEHICLE','TITANIC'],{rules:['Harbingers of Dread'],wounds:30});
  const s=seed([defender,defender,defender],[knight],[18,30,29,24],{phase:0,round:2,armyFactions:{2:'Chaos Knights'},
    harbingersOfDread:{2:{round:2,active:['Dismay']}},scores:{1:cp(1),2:cp(0)}});
  s.models![0].wounds=5;s.models![1].wounds=10;s.models![2].position!.y=23;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'request'});
    expect(live.current().events.at(-1)?.label).toMatch(/обязательных проверок: 2.*Dismay: 2/);
    const roll=(i:number,dice:number[])=>({type:'rollBattleShock',id:'1-'+i+'-0-0',dice});
    const rejected=async(action:Record<string,unknown>,error:RegExp)=>{
      const result=await gameCommand(a,live.current().code,action);
      expect(result,JSON.stringify(result)).toMatchObject({type:'error',error:expect.stringMatching(error)});
    };
    await rejected(roll(2,[6,6]),/проверк|отряд/i);
    await liveOK(a,live,roll(0,[4,4]));
    expect(live.current().snapshot.models![0].battleShocked??false).toBe(false);
    await rejected(roll(0,[6,6]),/проверк|отряд/i);
    await rejected({type:'request'},/обязательные проверки/i);
    await liveOK(a,live,roll(1,[1,2]));
    expect(live.current().snapshot.models![1].battleShocked).toBe(true);
    expect(live.current().snapshot.battleShockResults?.map(x=>x.unit)).toEqual(['1-0','1-1']);
    await liveOK(a,live,{type:'request'});
    expect(live.current().snapshot.pending?.type).toBe('transition');
  });
});

for(const keyword of ['MONSTER','VEHICLE'])test('БАЗА-30 [17.03.01] пехота в Engagement Range с '+keyword,async({browser,baseURL})=>{
  const infantry=profile('Пехота с пистолетом',['INFANTRY'],{weapons:[auditCarbine,auditSidearm]});
  const target=profile('Связанный боем '+keyword,[keyword],{wounds:75});
  const s=seed([infantry],[target],[20,21.7],{phase:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveBlocked(a,live,auditShotW(0),/Close-quarters|связан|стрельба/i);
    await liveOK(a,live,auditShotW(1));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot?.dicePools?.[0];
    expect(pool?.weapon).toBe(auditSidearm.name);
    expect(pool?.hit.threshold).toBe(auditSidearm.hit);
    expect(live.current().snapshot.shooting?.targets?.['1-0']).toEqual(['2-0']);
  });
});

for(const targetKeyword of ['VEHICLE','INFANTRY'])test('БАЗА-30 [24.01] Lethal Hits: VEHICLE против '+targetKeyword,async({browser,baseURL})=>{
  const weapon={...shooter,name:'Профиль на технику',attacks:50,strength:2,keywords:['Lethal Hits: VEHICLE']};
  const attacker=profile('Стрелок с ограничением',['INFANTRY'],{weapons:[weapon]});
  const target=profile('Равноценная мишень',[targetKeyword],{wounds:100,toughness:12,save:6});
  const s=seed([attacker],[target],[13,23],{phase:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(0));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    const criticals=pool.hit.rolls.filter(roll=>roll===6).length;
    expect(criticals).toBeGreaterThan(0);
    expect(pool.automaticWounds).toBe(targetKeyword==='VEHICLE'?criticals:0);
    expect(pool.wound.rolls).toHaveLength(pool.hits-pool.automaticWounds);
  });
});

for(const grapple of [false,true])test('БАЗА-30 [09.07.02] Ordered Retreat через врага · Grapnel Launchers '+grapple,async({browser,baseURL})=>{
  const mover=profile(grapple?'Reiver Squad':'Контрольная пехота',['ADEPTUS ASTARTES','INFANTRY'],
    {movement:8,rules:grapple?['Grapnel Launchers']:[]});
  const s=seed([mover],[foe],[24,26],{phase:1,round:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id='1-0-0-0';
    await liveOK(a,live,{type:'declareFallBack',id,mode:'ordered'});
    const escape=(x:number)=>({type:'finishFallBack',unit:'1-0',moves:[{id,position:{x,y:19}}]});
    await liveBlocked(a,live,escape(27.5),/выйти из боя|зон.*боя/i);
    if(grapple){
      await liveOK(a,live,escape(30));
    }else{
      await liveBlocked(a,live,escape(30),/сквозь|противника/i);
      await liveOK(a,live,escape(20));
    }
    expect(live.current().snapshot.models![0].position?.x).toBe(grapple?30:20);
    expect(live.current().snapshot.fallBacks?.['1-0']).toMatchObject({mode:'ordered',moved:true});
    expect(live.current().snapshot.diceStats?.[1]?.d6?.count??0).toBe(0);
  });
});

test('БАЗА-31 [15.01.01] Tactical Leader: первый Command Re-roll стоит 0, следующая фаза не обновляет скидку',async({browser,baseURL})=>{
  const captain=profile('Капитан Tactical Leader',['ADEPTUS ASTARTES','INFANTRY','CHARACTER'],
    {rules:['Tactical Leader (Once per battle round, per army)']});
  const s=seed([captain,captain],[foe],[14,22,28],{phase:1,round:2,scores:{1:cp(1),2:cp(0)}});
  const d=(unit:string)=>'tacticalLeader:'+unit;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const tally=()=>live.current().snapshot.diceStats?.[1]?.d6?.count??0;
    await liveOK(a,live,{type:'rollAdvance',id:'1-0-0-0'});
    expect(tally()).toBe(1);
    await liveOK(a,live,{type:'rerollAdvance',id:'1-0-0-0',discount:d('1-0')});
    expect(tally()).toBe(2);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    expect(live.current().snapshot.stratagemDiscountUses?.['1:Tactical Leader']).toBe(2);
    await advanceAuditPhase(a,b,live);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(3);
    await liveOK(a,live,{type:'rollCharge',id:'1-1-0-0',targets:['2-0']});
    const reroll={type:'rerollCharge',id:'1-1-0-0'};
    await liveBlocked(a,live,{...reroll,discount:d('1-1')},/Переброс|скидк/i);
    expect(tally()).toBe(4);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(1);
    await liveOK(a,live,reroll);
    expect(tally()).toBe(6);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(0);
  });
});

test('БАЗА-31 [15.01.01] Tactical Leader можно потратить с нулевым запасом CP',async({browser,baseURL})=>{
  const captain=profile('Капитан Tactical Leader',['ADEPTUS ASTARTES','INFANTRY','CHARACTER'],
    {rules:['Tactical Leader (Once per battle round, per army)']});
  const s=seed([captain],[foe],[14,35],{phase:1,round:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'rollAdvance',id:'1-0-0-0'});
    const reroll={type:'rerollAdvance',id:'1-0-0-0'};
    await liveBlocked(a,live,reroll,/Переброс|CP/i);
    await liveOK(a,live,{...reroll,discount:'tacticalLeader:1-0'});
    const n=live.current().snapshot;
    expect(n.diceStats?.[1]?.d6?.count).toBe(2);
    expect(n.scores?.[1]?.cp).toBe(0);
    expect(n.stratagemDiscountUses?.['1:Tactical Leader']).toBe(2);
  });
});

for(const [category,height,legal,mobile] of [['exposed',1.5,true,false],['light',1.5,true,false],['dense',2,true,false],['dense',2.05,false,false],['dense',2.05,true,true]] as const)
test('БАЗА-31 [13.02,13.03,13.04,13.06] движение VEHICLE через '+category+' '+height+'″, MOBILE '+mobile,async({browser,baseURL})=>{
  const vehicle=profile('Проверяемая техника',['VEHICLE',...(mobile?['MOBILE']:[])]);
  const s=seed([vehicle],[foe],[20,43],{phase:1,round:2,layout:{...plain,
    terrain:[{name:'Препятствие',category,height,polygon:rect(22,16,1,6),platforms:[]}]}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const move={type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:25,y:19}}]};
    if(!legal){await liveBlocked(a,live,move,/препятств|местност|маршрут|через|высот/i);return;}
    await liveOK(a,live,move);
    expect(live.current().snapshot.models![0].position?.x).toBe(25);
  });
});

for(const [axis,value,legal] of [['x',3,true],['x',3.05,false],['z',5,true],['z',5.05,false]] as const)
test('БАЗА-31 [14.01.01] дистанция от 40-мм маркера '+axis+' '+value+'″',async({browser,baseURL})=>{
  const x=axis==='x'?22+.5+20/25.4+value:24;
  const marker={name:'Аудит маркера',marker:{x:22,y:19}};
  const s=seed([foe],[foe],[x,44],{phase:1,round:2,layout:{...plain,objectives:[marker]}});
  if(axis==='z'){
    s.models![0].position!.z=value;
    const polygon=rect(23.2,18.2,1.6,1.6);
    s.layout!.terrain.push({name:'Площадка сбоку от маркера',category:'exposed',height:value,polygon,
      solids:[],platforms:[{polygon,height:value}]});
  }
  await room(browser,baseURL!,s,async(a,b,live)=>{
    for(const p of [a,b]){
      const badge=p.getByRole('img',{name:/Аудит маркера/});
      await expect(badge).toHaveAttribute('aria-label',new RegExp('По OC: '+(legal?(p===a?'Наша':'Врага'):'Пустая')));
    }
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.objectiveState?.[0]?.controller).toBe(legal?1:null);
  });
});

test('БАЗА-31 [14.01,14.01.01] маркер разрешает финиш на центре, terrain objective измеряется от области',async({browser,baseURL})=>{
  const s=seed([foe,foe],[foe],[25,35.8,49],{phase:1,round:2,layout:{...plain,
    terrainAreas:[rect(36,17,9,6)],
    objectives:[{name:'Круглый маркер',marker:{x:21,y:19}},
      {name:'Область цели',marker:{x:40,y:19},areas:[rect(36,17,9,6)]}]}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const move={type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:21,y:19}}]};
    await liveOK(a,live,move);
    expect(live.current().snapshot.models![0].position?.x).toBe(21);
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.objectiveState?.map(x=>x.controller)).toEqual([1,1]);
  });
});

test('БАЗА-31 [14.03] Tyrannoformed держится без моделей и снимается, когда противник выигрывает OC в конце фазы',async({browser,baseURL})=>{
  const harvester=profile('Haruspex',['TYRANIDS','MONSTER','HARVESTER']);
  const s=seed([harvester],[foe],[20,34],{phase:0,round:2,armyFactions:{1:'Tyranids'},
    rosterDetachments:{1:['Assimilation Swarm']},scores:{1:cp(1),2:cp(0)},layout:{...plain,
      objectives:[{name:'Закреплённая точка',marker:{x:20,y:19}}]}});
  const move=(id:string,x:number,y:number)=>({type:'reformUnit',id,moves:[{id,position:{x,y}}]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'useTyrannoformed',unit:'1-0',objective:0});
    expect(live.current().snapshot.objectiveState?.[0]).toMatchObject({controller:1,secured:1});
    await advanceAuditPhase(a,b,live);
    await liveOK(a,live,move('1-0-0-0',17,25));
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.objectiveState?.[0]).toMatchObject({controller:1,secured:1});
    for(let i=0;i<10;i++){
      const n=live.current().snapshot;
      if(n.active===2&&n.phase===1)break;
      await advanceAuditPhase(a,b,live);
    }
    expect(live.current().snapshot).toMatchObject({active:2,phase:1});
    await liveOK(b,live,move('2-0-0-0',28,19));
    await advanceAuditPhase(a,b,live);
    // The first enemy move ends outside the marker's range.
    expect(live.current().snapshot.objectiveState?.[0]).toMatchObject({controller:1,secured:1});
    for(let i=0;i<18;i++){
      const n=live.current().snapshot;
      if(n.round===3&&n.active===2&&n.phase===1)break;
      await advanceAuditPhase(a,b,live);
    }
    expect(live.current().snapshot).toMatchObject({round:3,active:2,phase:1});
    await liveOK(b,live,move('2-0-0-0',22,19));
    expect(live.current().snapshot.objectiveState?.[0]).toMatchObject({controller:1,secured:1});
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.objectiveState?.[0]?.controller).toBe(2);
    expect(live.current().snapshot.objectiveState?.[0]?.secured).toBeUndefined();
  });
});

test('БАЗА-31 [15.01.03] Smokescreen покупает владелец, Stealth действует только на выбранный отряд',async({browser,baseURL})=>{
  const gun=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,attacks:18,range:36}]});
  const smoke=profile('Дымовой отряд',['INFANTRY','SMOKE'],{wounds:70});
  const s=seed([gun,gun],[smoke,{...smoke,name:'Соседний дымовой отряд'}],[12,12,25,25],{
    phase:2,round:2,phaseOpening:'2:1:2',scores:{1:cp(2),2:cp(2)}});
  s.models![1].position!.y=23;s.models![3].position!.y=23;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const use={type:'resolveSmokescreen',id:'2-0-0-0',mode:'standard'};
    await liveBlocked(a,live,use,/Smokescreen/);
    await liveOK(b,live,use);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(2);
    expect(live.current().snapshot.scores?.[2]?.cp).toBe(1);
    for(const n of [0,1]){
      await liveOK(a,live,auditShotW(0,'2-'+n+'-0-0','1-'+n+'-0-0'));
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live,n+1);
      expect(live.current().snapshot.lastShot?.dicePools?.[0]?.hit.threshold).toBe(n===0?4:3);
      if(!n)await clearAttackResults(a,b);
    }
  });
});

const land32=profile('Land Raider',['ADEPTUS ASTARTES','VEHICLE','TRANSPORT'],{rules:['Assault Ramp'],transport:{capacity:12,accepts:['INFANTRY']}});
const squad32=profile('Пассажиры Assault Ramp',['ADEPTUS ASTARTES','INFANTRY'],{count:2});
const pockets32=(m:'assault'|'shock'|'rapid'|'tactical',x:number,delta=0)=>({type:'arriveUnit',id:'1-1-0-0',mode:m,placements:[
  {id:'1-1-0-0',position:{x:x+3+delta,y:19}},{id:'1-1-0-1',position:{x:x+2.5,y:20.3}}
]});
const carrierPack32=()=>auditVSetup([{unit:1,transport:'1-0-0-0'}]);
const hidePair32=(s:Snapshot)=>{s.models![1].position=null;s.models![2].position=null;return s;};
for(const movement of ['normal','advance','fall back'] as const)test('БАЗА-32 [18.06] Assault Ramp · '+movement,async({browser,baseURL})=>{
  const s=hidePair32(seed([land32,squad32],[foe],[20,0,0,movement==='fall back'?21.5:28.05],{phase:1,round:2,setup:carrierPack32()}));
  let charged=false;
  for(let attempt=0;attempt<(movement==='normal'?6:1);attempt++){
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveBlocked(a,live,pockets32('assault',20),/Assault Ramp/);
    if(movement==='advance')await liveOK(a,live,{type:'rollAdvance',id:'1-0-0-0'});
    if(movement==='fall back'){
      await liveOK(a,live,{type:'declareFallBack',id:'1-0-0-0',mode:'ordered'});
      await liveOK(a,live,{type:'finishFallBack',unit:'1-0',moves:[{id:'1-0-0-0',position:{x:16,y:19}}]});
      await liveBlocked(a,live,pockets32('assault',16),/Fall Back/);
      return;
    }
    await liveOK(a,live,move27('1-0-0-0',22));
    if(movement==='advance'){
      await liveBlocked(a,live,pockets32('assault',22),/Advance/);
      expect(now().setup?.formations?.[1]?.passengers).toHaveLength(1);
      return;
    }
    await liveBlocked(a,live,pockets32('assault',22,.05),/3″|дистанци/i);
    expect(now().setup?.formations?.[1]?.passengers).toHaveLength(1);
    await liveOK(a,live,pockets32('assault',22));
    expect(now().arrivals?.['1-1']).toMatchObject({method:'transport',assault:true});
    await expect(b.locator('[data-board-model="1-1-0-1"]')).toBeVisible();
    await advanceAuditPhase(a,b,live);
    await advanceAuditPhase(a,b,live);
    await liveOK(a,live,{type:'rollCharge',id:'1-1-0-0',targets:['2-0']});
    const dice=now().charges?.['1-1'];
    if(dice?.failed){expect(dice.dice.reduce((x,y)=>x+y,0)).toBe(2);return;}
    await liveOK(a,live,{type:'moveUnit',id:'1-1-0-0',position:{x:26.2,y:19}});
    expect(now().charges?.['1-1']).toMatchObject({moved:true,successful:true});
    charged=true;
  });
  if(charged)break;
  }
  if(movement==='normal')expect(charged).toBe(true);
});

const venom32=profile('Venom',['DRUKHARI','VEHICLE','TRANSPORT','FLY'],{rules:['Rapid Deployment','Aerialists'],transport:{capacity:6,accepts:['DRUKHARI','INFANTRY']}});
function kabal32(fly=false){
  return profile('Пассажиры Venom',['DRUKHARI','INFANTRY',...(fly?['FLY']:[])],{count:2});
}
for(const empower of [true,false])test('БАЗА-32 [18.07] Shock Disembark Venom · Pain token '+empower,async({browser,baseURL})=>{
  const s=hidePair32(seed([venom32,kabal32()],[foe],[20,0,0,28.05],{phase:1,round:2,setup:carrierPack32(),armyFactions:{1:'Drukhari'},painTokens:{1:1}}));
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveBlocked(a,live,pockets32('shock',20),/Assault Vehicle|Advance/);
    await liveOK(a,live,{type:'rollAdvance',id:'1-0-0-0',...(empower?{empower:true}:{})});
    await liveBlocked(a,live,pockets32('shock',20),/Advance|высад/i);
    await liveOK(a,live,move27('1-0-0-0',22));
    expect(now().painTokens?.[1]).toBe(empower?0:1);
    if(!empower){
      await liveBlocked(a,live,pockets32('shock',22),/Advance|высад/i);
      return;
    }
    await liveBlocked(a,live,pockets32('rapid',22),/Shock Disembark/);
    await liveBlocked(a,live,pockets32('shock',22,.05),/3″|дистанци/i);
    await liveOK(a,live,pockets32('shock',22));
    expect(now().arrivals?.['1-1']).toMatchObject({method:'transport',rapid:true});
    await expect(b.locator('[data-board-model="1-1-0-1"]')).toBeVisible();
    await advanceAuditPhase(a,b,live);
    await advanceAuditPhase(a,b,live);
    await liveBlocked(a,live,{type:'rollCharge',id:'1-1-0-0',targets:['2-0']},/высад|чардж/i);
  });
});

for(const mode of ['explicit','ordinary','fly','far'] as const)
test('БАЗА-32 [18.02.01] Aerialists после реальной высадки · '+mode,async({browser,baseURL})=>{
  const t=mode==='ordinary'?{...venom32,name:'Транспорт без явного исключения',models:[{...venom32.models[0],name:'Без Aerialists',rules:[]}]}:venom32;
  const s=hidePair32(seed([t,kabal32(mode==='fly')],[foe],[20,0,0,45],{phase:1,round:2,setup:carrierPack32(),armyFactions:{1:'Drukhari'}}));
  const use={type:'reactiveEmbark',unit:'1-1',transport:'1-0-0-0'};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveOK(a,live,pockets32('tactical',20));
    await liveBlocked(a,live,{type:'embarkUnit',id:'1-1-0-0',transport:'1-0-0-0'},/посад|выстав|отряд/i);
    if(mode==='far')await liveOK(a,live,move27('1-0-0-0',15));
    for(let i=0;i<3;i++)await advanceAuditPhase(a,b,live);
    expect(now()).toMatchObject({active:1,phase:4});
    await liveBlocked(a,live,use,/реактивной посадки/);
    await liveOK(a,live,{type:'request'});
    if(mode==='explicit'){
      await liveOK(a,live,use);
      expect(now().models![1].position).toBeNull();
      expect(now().setup?.formations?.[1]?.passengers).toContainEqual({unit:1,transport:'1-0-0-0'});
    }else await liveBlocked(a,live,use,/реактивной посадки/);
  });
});

test('БАЗА-32 [02.02.03] случайные A двух одинаковых пушек и D6+1 каждой прошедшей раны',async({browser,baseURL})=>{
  const gun={...shooter,name:'Парные контрольные орудия',attacks:'D3+4' as const,strength:20,ap:-6,hit:null,keywords:['Torrent'],damage:'D6+1' as const};
  const pair=profile('Два расчёта',['INFANTRY'],{count:2,weapons:[gun]});
  const target=profile('Цель случайного урона',['MONSTER'],{wounds:150,toughness:4,save:6});
  const s=seed([pair],[target],[15,15,24],{phase:2,round:2,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=20.4;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveOK(a,live,{...auditShotW(0),additionalWeapons:[{attacker:'1-0-0-1',weapon:0}]});
    expect(now().lastShot).toBeUndefined();
    expect(now().diceStats?.[1]?.d6?.count??0).toBe(0);
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live,1);
    expect(now().lastShot!.dicePools).toHaveLength(1);
    const [pool]=now().lastShot!.dicePools!;
    expect(pool.attackDice).toHaveLength(2);
    expect(pool.attackDice.every(d=>d.sides===3&&d.rolls.length===1)).toBe(true);
    expect(pool.attackCounts).toEqual(pool.attackDice.map(d=>d.rolls[0]+4));
    expect(pool.damage.length).toBeGreaterThan(0);
    expect(pool.damageDice).toHaveLength(pool.damage.length);
    expect(pool.damageDice.every(d=>d.sides===6&&d.rolls.length===1)).toBe(true);
    expect(pool.damage.map(d=>d.rolled)).toEqual(pool.damageDice.map(d=>d.rolls[0]+1));
    expect(now().models![2].wounds).toBe(150-pool.damage.reduce((n,d)=>n+d.rolled,0));
  });
});

for(const mode of ['assault','shock'] as const)test('БАЗА-32 ['+(mode==='assault'?'18.06':'18.07')+'] посадка в ту же фазу не разрешает '+mode,async({browser,baseURL})=>{
  const shock=mode==='shock';
  const s=seed([shock?venom32:land32,shock?kabal32():squad32],[foe],[20,24,24,45],{
    phase:1,round:2,setup:auditVSetup(),...(shock?{armyFactions:{1:'Drukhari'},painTokens:{1:1}}:{})});
  s.models![2].position!.y=20.1;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveOK(a,live,{type:'moveUnit',id:'1-1-0-0',position:{x:23.4,y:19}});
    await liveOK(a,live,{type:'embarkUnit',id:'1-1-0-0',transport:'1-0-0-0'});
    expect(now().embarkedAtPhase?.['1-1']).toBe('2:1:1');
    if(shock)await liveOK(a,live,{type:'rollAdvance',id:'1-0-0-0',empower:true});
    await liveOK(a,live,move27('1-0-0-0',22));
    await liveBlocked(a,live,pockets32(mode,22),/фазу посадки|Assault Ramp|Assault Vehicle|высад/i);
    expect(now().models!.slice(1,3).map(m=>m.position)).toEqual([null,null]);
  });
});

test('БАЗА-32 [25.02] выбор фракции армии ограничивает живой каталог детачментов',async({browser,baseURL})=>{
  const army=[{...profile('Hormagaunts',['TYRANIDS','INFANTRY','BATTLELINE']),points:65}];
  await room(browser,baseURL!,initial,async(a,b,live)=>{
    await liveBlocked(a,live,{type:'setRoster',roster:army,armyFaction:'Orks'},/Army Faction/);
    await liveOK(a,live,{type:'setRoster',roster:army,armyFaction:'Tyranids',detachments:['Invasion Fleet']});
    expect(live.current().snapshot.armyFactions?.[1]).toBe('Tyranids');
    const opts=await a.request.get('/api/rooms/'+live.current().code+'/detachments');
    expect(opts.ok()).toBe(true);
    const d=(await opts.json())[1];
    expect(d.options).toContain('Invasion Fleet');
    expect(d.options).not.toContain('War Horde');
    await liveBlocked(a,live,{type:'setRoster',roster:army,armyFaction:'Orks'},/Army Faction/);
    expect(live.current().snapshot.armyFactions?.[1]).toBe('Tyranids');
  });
});

for(const points of [1000,1001])test('ФОРМАТ-32 [25.03,25.04] Incursion общий лимит через экран формирований · '+points,async({browser,baseURL})=>{
  const roster=[{...profile('Neophyte Hybrids',['GENESTEALER CULTS','INFANTRY','BATTLELINE']),points:500},
    {...profile('Acolyte Hybrids',['GENESTEALER CULTS','INFANTRY']),points:points-500}];
  const rival={...profile('Boyz',['ORKS','INFANTRY','BATTLELINE']),points:1000};
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
  const s=seed(roster,[rival],[0,0,0],{firstPlayer:undefined,phase:0,
    rosterDetachments:{1:['Host of Ascension'],2:['War Horde']},
    missions:{pack:{...vitalPack,stagedSelection:false},queued:[],players:{1:{...common,primary:'Vital Link'},2:{...common,primary:'Destroyer’s Wrath'}}},
    setup:{sideWinner:1,defender:1,ready:[]}});
  s.models!.forEach(m=>{m.position=null;});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const select=a.getByLabel('Формат партии');
    await select.selectOption('1000');
    await a.getByRole('button',{name:'Подтвердить формирования',exact:true}).click();
    if(points===1001){
      await expect(a.getByRole('dialog',{name:'Ошибка игры',exact:true}).getByRole('alert').filter({hasText:/Лимит армии.*1000.*1001/i})).toBeVisible();
      expect(live.current().snapshot.setup?.declared??[]).not.toContain(1);
    }else{
      await expect.poll(()=>live.current().snapshot.setup?.declared).toContain(1);
      const formation=(pointLimit?:number)=>({type:'declareFormation',formation:{reserves:[],passengers:[],pointLimit}});
      await liveBlocked(b,live,formation(2000),/одинаковый формат/);
      await liveOK(b,live,formation(1000));
      expect(live.current().snapshot.setup?.formations?.[1]?.pointLimit).toBe(1000);
      expect(live.current().snapshot.setup?.formations?.[2]?.pointLimit).toBe(1000);
    }
  });
});


test('ФОРМАТ-32 [25.03,25.04] общий формат проверяет ранее подтверждённую армию',async({browser,baseURL})=>{
  const s=seed([{...rifle,points:1001}],[{...foe,points:1000}],[0,0],{firstPlayer:undefined,phase:0,
    missions:{pack:{...vitalPack,stagedSelection:false},queued:[]},setup:{sideWinner:1,defender:1,ready:[]}});
  s.models!.forEach(m=>{m.position=null;});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const set=(pointLimit?:number)=>({type:'declareFormation',formation:{reserves:[],passengers:[],pointLimit}});
    await liveOK(a,live,set());
    await liveBlocked(b,live,set(1000),/Лимит армии.*1000.*игрока 1.*1001/i);
    expect(live.current().snapshot.setup?.declared).toEqual([1]);
    await liveOK(b,live,set(2000));
    expect(live.current().snapshot.setup?.formations?.[2]?.pointLimit).toBe(2000);
  });
});

const frame33=profile('Аудит FRAME',['VEHICLE','FRAME'],{oc:3,footprint:{shape:'hull',width:203.2,length:50.8},
  weapons:[{...shooter,range:8}]});
for(const [kind,angle,legal] of [['корпус',0,true],['поворот корпуса',90,false],['обычная база',0,false]] as const)
test('БАЗА-33 [17.02] '+kind+' · настоящие движение, контроль и дальность стрельбы',async({browser,baseURL})=>{
  const marker={name:'Аудит FRAME маркер',marker:{x:27,y:19}};
  const unit=kind==='обычная база'?profile('Контроль круглой базы',['VEHICLE'],{weapons:frame33.models[0].weapons}):frame33;
  const s=seed([unit],[foe],[16,32],{phase:1,round:2,layout:{...plain,objectives:[marker]},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id=s.models![0].id;
    await liveOK(a,live,{type:'reformUnit',id,moves:[{id,position:{x:20,y:19},angle}]});
    const token=()=>live.current().snapshot.models![0];
    expect(token().position).toMatchObject({x:20,y:19});
    expect(token().angle??0).toBe(angle);
    for(const page of [a,b])await expect(page.getByRole('img',{name:/Аудит FRAME маркер/}).locator('[data-control]'))
      .toHaveAttribute('data-control',legal?'1':'none');
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.objectiveState?.[0].controller).toBe(legal?1:null);
    await a.getByText('Прочие настройки',{exact:true}).click();
    const href=(await a.getByRole('link',{name:'Скачать повтор',exact:true}).getAttribute('href'))!;
    const replay=(await (await a.request.get(href)).json()).events.at(-1).after;
    expect(replay.models[0]).toMatchObject({shape:token().shape,width:token().width,length:token().length,position:token().position});
    expect(replay.models[0].angle??0).toBe(angle);
    expect(replay.objectiveState[0].controller).toBe(legal?1:null);
    const shot={type:'proposeShot',attacker:id,target:'2-0-0-0',weapon:0};
    if(!legal){await liveBlocked(a,live,shot,/дальност|дистанц/i); return;}
    await liveOK(a,live,shot);
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot?.dicePools?.[0].target).toBe(s.models![1].unit);
  });
});

test('БАЗА-33 [13.01,13.02.01] свои границы и отдельно стены, согласованная высота меняет законность движения',async({browser,baseURL})=>{
  test.skip(process.env.QA_CUSTOM_LAYOUT!=='1','Требуется отдельный стенд с собственной раскладкой');
  const s=seed([frame33],[foe],[19,44],{layout:undefined,phase:0,firstPlayer:undefined,
    missions:{pack:{...vitalPack,stagedSelection:false},queued:[]}});
  for(const m of s.models!)m.position=null;
  let low:Snapshot['layout'], high:Snapshot['layout'];
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'chooseLayout',id:'custom-core-33'});
    const selected=live.current().snapshot.layout!;
    expect(selected.terrainAreas?.length).toBe(2);
    expect(selected.terrain.length).toBe(2);
    for(const page of [a,b])await expect(page.getByLabel('Игровое поле').locator('.terrain-area')).toHaveCount(2);
    await liveOK(a,live,{type:'proposeTerrainHeight',index:0,height:2});
    expect(live.current().snapshot.layout!.terrain[0].height).toBeNull();
    expect(live.current().snapshot.pending?.type).toBe('terrainHeight');
    await liveOK(b,live,{type:'approve'});
    low=live.current().snapshot.layout;
    expect(low?.terrain[0].height).toBe(2);
    high={...low!,terrain:[{...low!.terrain[0],height:2.05},low!.terrain[1]]};
    await b.getByText('Прочие настройки',{exact:true}).click();
    const href=(await b.getByRole('link',{name:'Скачать повтор',exact:true}).getAttribute('href'))!;
    const replay=(await (await b.request.get(href)).json()).events.at(-1).after;
    expect(replay.layout.terrain[0].height).toBe(2);
    expect(replay.layout.terrainAreas).toEqual(selected.terrainAreas);
  });
  for(const [layout,legal] of [[low!,true],[high!,false]] as const){
    const s=seed([profile('Техника в коридоре',['VEHICLE'],{movement:9})],[foe],[19,45],{layout,phase:1,round:2});
    await room(browser,baseURL!,s,async(a,b,live)=>{
      const move={type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:25,y:19}}]};
      if(!legal){await liveBlocked(a,live,move,/маршрут|препятств|высот/i);return;}
      await liveOK(a,live,move);
      expect(live.current().snapshot.models![0].position?.x).toBe(25);
      await expect(b.locator('[data-board-model="1-0-0-0"]')).toBeVisible();
    });
  }
});

for(const sky of [false,true])test('БАЗА-33 [02.02.06] выбирает цель после реального броска · '+(sky?'Take to the Skies −2':'Optimised Gait +1'),async({browser,baseURL})=>{
  test.setTimeout(120000);
  const range=sky?5:8;
  for(let i=0;i<22;i++){
    const own=sky?profile('FLY проверка',['INFANTRY','FLY']):profile('Skatros',['ADEPTUS MECHANICUS','INFANTRY'],{rules:['Optimised Gait']});
    const s=seed([own],[foe,foe],[20,20+range+1,20+range+1.05],{phase:3,round:2,scores:{1:cp(0),2:cp(0)}});
    // Give the two targets separate lanes while preserving edge-to-edge distance.
    for(const [index,angle] of [[1,.43],[2,-.43]] as const){
      const dist=range+(index===1?1:1.05);
      s.models![index].position={x:20+dist*Math.cos(angle),y:19+dist*Math.sin(angle)};
    }
    let exact=false;
    await room(browser,baseURL!,s,async(a,b,live)=>{
      const id=s.models![0].id;
      if(sky)await liveOK(a,live,{type:'takeToTheSkies',id,enabled:true});
      await liveOK(a,live,{type:'rollCharge',id});
      const c=live.current().snapshot.charges?.['1-0'];
      expect(c?.dice).toHaveLength(2);
      exact=c!.dice.reduce((x,y)=>x+y,0)===7;
      if(!exact)return;
      expect(chargeLimit(c!)).toBe(range);
      await liveBlocked(a,live,{type:'chooseChargeTargets',id,targets:['2-1']},/в пределах|броска/i);
      await liveOK(a,live,{type:'chooseChargeTargets',id,targets:['2-0']});
      expect(live.current().snapshot.charges?.['1-0'].targets).toEqual(['2-0']);
      const p=s.models![1].position!;
      await liveOK(a,live,{type:'reformUnit',id,moves:[{id,position:{x:p.x-1.95*Math.cos(.43),y:p.y-1.95*Math.sin(.43)}}]});
      expect(live.current().snapshot.charges?.['1-0'].moved).toBe(true);
    });
    if(exact)return;
  }
  throw new Error('В 22 отдельных комнатах не выпал натуральный результат Charge 7');
});

test('БАЗА-33 [02.02] Sporocyst с M «–» выставляется, но не делает Advance',async({browser,baseURL})=>{
  const [unit]=await enrichGdcRoster([profile('Sporocyst',['TYRANIDS','FORTIFICATION'],{movement:null,footprint:{shape:'round',diameter:100}})],true);
  expect(unit.models[0].movement).toBe(0);
  const s=seed([unit],[foe],[20,49],{phase:1,round:2,scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id=s.models![0].id;
    expect(live.current().snapshot.models![0].movement).toBe(0);
    await expect(b.locator('[data-board-model="'+id+'"]')).toBeVisible();
    const advance={type:'rollAdvance',id};
    const move={type:'reformUnit',id,moves:[{id,position:{x:20.75,y:19}}]};
    if(process.env.QA_EXPECT_IMMOBILE_BUG==='1'){
      await liveOK(a,live,advance);
      expect(live.current().snapshot.advances?.['1-0']?.roll).toBeGreaterThanOrEqual(1);
      await liveOK(a,live,move);
      expect(live.current().snapshot.models![0].position?.x).toBe(20.75);
    }else{
      await liveBlocked(a,live,advance,/M.*0|неподвиж|не может.*двиг/);
      await liveBlocked(a,live,move,/M.*0|неподвиж|не может.*двиг/);
      expect(live.current().snapshot.models![0].position?.x).toBe(20);
    }
  });
});

for(const kind of ['выставление','Fall Back','Charge'] as const)test('БАЗА-33 [02.02] Sporocyst M «–» · '+kind,async({browser,baseURL})=>{
  const [unit]=await enrichGdcRoster([profile('Sporocyst',['TYRANIDS','FORTIFICATION'],{movement:null,footprint:{shape:'round',diameter:100}})],true);
  const place=kind==='выставление';
  const s=seed([unit],[foe],[20,kind==='Fall Back'?23:30],{phase:place?0:kind==='Charge'?3:1,round:place?1:2});
  if(place){delete s.firstPlayer; s.models!.forEach(m=>m.position=null);}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id=s.models![0].id;
    if(place){
      await liveOK(a,live,{type:'placeModel',id,position:{x:20,y:19}});
      expect(live.current().snapshot.models![0].position?.x).toBe(20);
      await expect(b.locator('[data-board-model="'+id+'"]')).toBeVisible();
    }else await liveBlocked(a,live,kind==='Charge'?{type:'rollCharge',id}:{type:'declareFallBack',id,mode:'ordered'},/M.*0/);
  });
});

test('БАЗА-33 [13.01] Armageddon p18 · реальные высоты и повтор на двух местах',async({browser,baseURL})=>{
  const pack=missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
  const s=seed([foe],[foe],[20,41],{layout:undefined,phase:0,firstPlayer:undefined,
    missions:{pack,queued:[1,2],dispositionQueued:[1,2],dispositions:{1:'Take and Hold',2:'Reconnaissance'}}});
  s.models!.forEach(m=>m.position=null);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'chooseLayout',id:'armageddon-v1.3-p18'});
    await expect.poll(()=>live.current().snapshot.layout?.id).toBe('armageddon-v1.3-p18');
    for(const p of [a,b]){
      const map=p.getByLabel('Игровое поле');
      const modal=p.getByRole('dialog',{name:'Бросьте кубики за стороны',exact:true});
      if(await modal.isVisible())await modal.getByRole('button',{name:'Свернуть',exact:true}).click();
      await expect(map.locator('.terrain-area')).toHaveCount(16);
      await expect(map.locator('.terrain-dense').first()).toBeVisible();
    }
    const state=live.current().snapshot;
    expect(state.pending).toBeNull();
    const terra=state.layout!.terrain;
    expect(terra.filter(t=>t.category==='dense').map(t=>t.height)).toContain(3);
    expect(terra.filter(t=>t.category==='light').map(t=>t.height)).toContain(1.5);
    for(const t of terra)expect(t.height).toBe(t.platforms[0]?.height??(t.category==='dense'?3:1.5));
    for(const p of [a,b]){
      const data=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(data.ok()).toBe(true);
      expect((await data.json()).events.at(-1).after.layout).toEqual(state.layout);
    }
  });
});

const gauntRow34=(count:number,names:string[]=[],extra:Partial<Roster[number]['models'][number]>={})=>
  profile('Termagant',['TYRANIDS'],{count,weapons:names.map(name=>({
    name,count:1,range:name==='Chitinous claws and teeth'?null:18,attacks:1,hit:4,strength:4,ap:0,damage:1,keywords:[],
  })),...extra}).models[0];
const claws34='Chitinous claws and teeth';
const special34=['Shardlauncher','Spike rifle','Strangleweb'];
const brood34=(...rows:ReturnType<typeof gauntRow34>[])=>({name:'Termagants',models:rows});
async function rosterEditor34(page:Page,roster:Roster){
  await page.getByLabel('Открыть JSON ростера').setInputFiles({
    name:'audit34.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(roster)),
  });
  await page.getByRole('button',{name:'Подтвердить ростер',exact:true}).click();
}

for(const [size,specials] of [[10,special34],[20,[special34[0],special34[0]]]] as const)
test('БАЗА-34 [02.01,02.03,02.04,02.05,02.06,02.06.02,02.07] Termagants '+size+' штатное оружие и замена',async({browser,baseURL})=>{
  const roster=[brood34(gauntRow34(size-specials.length,['Fleshborer',claws34]),
    ...specials.map(weapon=>gauntRow34(1,[weapon,claws34])))];
  await room(browser,baseURL!,initial,async(a,b,live)=>{
    await rosterEditor34(a,roster);
    await expect.poll(()=>live.current().snapshot.models?.length).toBe(size);
    const s=live.current().snapshot; const unit=s.armies?.[1]?.[0];
    expect(unit?.name).toBe('Termagants');
    expect(unit?.models[0].keywords).toEqual(expect.arrayContaining(['TYRANIDS','TERMAGANTS','INFANTRY','BATTLELINE']));
    expect(unit?.models[0].rules).toContain('Skulking Horrors');
    const modelsByBody=unit!.models.flatMap(m=>Array.from({length:m.count},()=>m));
    expect(modelsByBody.filter(m=>m.weapons?.some(w=>w.name==='Fleshborer'))).toHaveLength(size-specials.length);
    expect(modelsByBody.every(m=>m.weapons?.some(w=>w.name===claws34))).toBe(true);
    for(const weapon of new Set(specials)){
      const models=modelsByBody.filter(m=>m.weapons?.some(w=>w.name===weapon));
      expect(models).toHaveLength(specials.filter(s=>s===weapon).length);
      expect(models?.every(m=>m.weapons?.filter(w=>w.range!==null).length===1)).toBe(true);
    }
    if(size===10){
      const web=unit?.models.flatMap(m=>m.weapons??[]).find(w=>w.name==='Strangleweb');
      expect(web).toMatchObject({range:18,attacks:'D6',hit:null,strength:2,ap:0,damage:1,keywords:expect.arrayContaining(['Torrent'])});
    }
    await expect(b.getByText('На связи',{exact:true})).toBeVisible();
  });
});

for(const [name,roster,issue] of [
 ['2 shardlauncher при 10',brood34(gauntRow34(8,['Fleshborer',claws34]),gauntRow34(2,['Shardlauncher',claws34])),/Shardlauncher.*1/i],
 ['9 моделей',brood34(gauntRow34(9,['Fleshborer',claws34])),/10.*20/i],
 ['Fleshborer + Strangleweb на одной модели',brood34(gauntRow34(9,['Fleshborer',claws34]),gauntRow34(1,['Fleshborer','Strangleweb',claws34])),/одно.*оружие/i],
] as const)test('БАЗА-34 [02.06,02.07] редактор отклоняет '+name,async({browser,baseURL})=>{
  await room(browser,baseURL!,initial,async(a,_b,live)=>{
    const before=live.current().version;
    await rosterEditor34(a,[roster]);
    await expect(a.getByRole('dialog',{name:'Ошибка игры',exact:true})).toContainText(issue);
    expect(live.current().version).toBe(before);
    expect(live.current().snapshot.models??[]).toEqual([]);
  });
});

test('БАЗА-34 [02.01,02.06,02.06.02] имя карточки независимо от прозвища; пустые поля дают штатный комплект',async({browser,baseURL})=>{
  await room(browser,baseURL!,initial,async(a,b,live)=>{
    await rosterEditor34(a,[{name:'Стая на правом краю',models:[gauntRow34(10,[],{sourceUnit:'Termagants'})]}]);
    await expect.poll(()=>live.current().snapshot.models?.length).toBe(10);
    const [m]=live.current().snapshot.armies![1]![0].models;
    expect(m.keywords).toContain('TERMAGANTS');
    expect(m.keywords).not.toContain('СТАЯ НА ПРАВОМ КРАЮ');
    expect(m.weapons?.map(w=>w.name).sort()).toEqual([claws34,'Fleshborer'].sort());
    expect(live.current().snapshot.models?.every(m=>m.unit==='Стая на правом краю')).toBe(true);
    await expect(b.getByText('На связи',{exact:true})).toBeVisible();
  });
});

test('БАЗА-34 [01.02] два бойца одного отряда двигаются и стреляют одной активацией',async({browser,baseURL})=>{
  const alpha=profile('Группа Bravo',['INFANTRY'],{count:2,weapons:[shooter]});
  const s=seed([alpha,{...alpha,name:'Соседний отряд',models:[{...alpha.models[0],count:1}]}],[profile('Цель Bravo',['INFANTRY'],{wounds:50})],
    [15,16.2,14,25],{scores:{1:cp(0),2:cp(0)}});
  s.models![2].position!.y=24;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{type:'moveUnit',id:'1-0-0-0',position:{x:17,y:19}});
    expect(live.current().snapshot.models!.slice(0,3).map(m=>Number(m.position!.x.toFixed(5)))).toEqual([17,18.2,14]);
    await expect(b.locator('[data-board-model="1-0-0-1"]')).toBeVisible();
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot.phase).toBe(2);
    await liveOK(a,live,{...auditShotW(0),additionalWeapons:[{attacker:'1-0-0-1',weapon:0}]});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot!.dicePools!.flatMap(pool=>pool.attackCounts)).toEqual([3,3]);
    await clearAttackResults(a,b);
    await liveBlocked(a,live,auditShotW(0,'2-0-0-0','1-0-0-1'),/уже стрелял/i);
    await liveOK(a,live,auditShotW(0,'2-0-0-0','1-1-0-0'));
  });
});

test('БАЗА-34 [01.05] настоящие 2D6, 3D6 и D3 через Channel the Warp',async({browser,baseURL})=>{
  const caster=profile('Sorcerer',['THOUSAND SONS','PSYKER','CHARACTER','INFANTRY'],{rules:['Cabal of Sorcerers']});
  let d3Observed=false;
  for(let attempt=0;attempt<10&&!d3Observed;attempt++){
    const s=seed([caster],[foe],[14,26],{phase:2,phaseOpening:'1:1:2',scores:{1:cp(0),2:cp(0)}});
    await room(browser,baseURL!,s,async(a,b,live)=>{
      const now=()=>live.current().snapshot;
      await liveOK(a,live,{type:'startCabalRitual',rule:'Doombolt',id:'1-0-0-0'});
      const start=now().cabalRitual!.dice.slice();
      expect(start).toHaveLength(2);
      expect(now().diceStats?.[1]?.d6).toEqual({count:2,sum:start[0]+start[1]});
      await liveBlocked(b,live,{type:'resolveCabalTest',channel:true},/Psychic test/);
      await liveOK(a,live,{type:'resolveCabalTest',channel:true});
      const tally=now().diceStats?.[1];
      expect(tally?.d6?.count).toBe(3);
      const added=tally!.d6!.sum-start[0]-start[1];
      expect(added).toBeGreaterThanOrEqual(1);
      expect(added).toBeLessThanOrEqual(6);
      const log=live.current().events.at(-1)?.label??'';
      expect(log).toContain(start.join('+')+'+'+added+' = '+tally!.d6!.sum);
      const repeated=new Set([...start,added]).size<3;
      expect(tally?.d3?.count??0).toBe(Number(repeated));
      if(repeated){
        const d3=tally!.d3!.sum;
        expect([1,2,3]).toContain(d3);
        expect(now().models?.[0].wounds).toBe(8-d3);
        expect(log).toContain('смертельные раны: '+d3);
        d3Observed=true;
      }
    });
  }
  expect(d3Observed).toBe(true);
});

for(const dead of [false,true])test('БАЗА-34 [02.04,02.06.02,02.07] Strangleweb '+(dead?'пропадает после гибели владельца':'действительно стреляет с карточки'),async({browser,baseURL})=>{
  test.setTimeout(90000);
  let gaunts:Roster=[];
  await room(browser,baseURL!,initial,async(a,_b,live)=>{
    await rosterEditor34(a,[brood34(gauntRow34(9),gauntRow34(1,['Strangleweb']))]);
    await expect.poll(()=>live.current().snapshot.models?.length).toBe(10);
    gaunts=live.current().snapshot.armies![1]!;
  });
  const enemy=profile('Контрольный стрелок',['INFANTRY'],{wounds:100,save:6,
    weapons:[{...shooter,hit:null,ap:-6,attacks:4,strength:20,keywords:['Torrent']}]});
  const s=seed(gaunts,[enemy],[...Array(10).fill(15),26],{active:dead?2:1,phase:2,scores:{1:cp(0),2:cp(0)}});
  s.models!.filter(m=>m.owner===1).forEach((m,i)=>m.position={x:15+Math.floor(i/5)*1.25,y:16+(i%5)*1.25});
  const web='1-0-1-0';
  await room(browser,baseURL!,s,async(a,b,live)=>{
    if(dead){
      await liveOK(b,live,auditShotW(0,web,'2-0-0-0'));
      await liveOK(a,live,{type:'approve'});
      for(let i=0;i<12&&!live.current().snapshot.lastShot;i++){
        const w=live.current().snapshot.attackRollWindow;
        if(!w)break;
        const choose=w.casualtyTargets?.find(id=>id===web)??w.casualtyTargets?.[0];
        await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:w.stage==='casualty'?{casualtyTarget:choose}:'pass'});
      }
      expect(live.current().snapshot.models!.find(m=>m.id===web)?.wounds).toBe(0);
      await clearAttackResults(a,b);
      for(let i=0;i<8&&(live.current().snapshot.active!==1||live.current().snapshot.phase!==2);i++){
        await advanceAuditPhase(a,b,live);
      }
      expect(live.current().snapshot).toMatchObject({active:1,phase:2});
      await liveBlocked(a,live,auditShotW(0,'2-0-0-0',web),/выберите|модел|стрел|атак/i);
      const own=live.current().snapshot.models!.find(m=>m.owner===1&&m.wounds>0)!;
      await liveOK(a,live,auditShotW(0,'2-0-0-0',own.id));
    }else{
      await liveOK(a,live,auditShotW(0,'2-0-0-0',web));
    }
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live,dead?2:1);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.weapon).toBe(dead?'Fleshborer':'Strangleweb');
    if(!dead){
      expect(pool.hit.rolls).toEqual([]);
      expect(pool.attackCounts[0]).toBeGreaterThanOrEqual(1);
      expect(pool.attackCounts[0]).toBeLessThanOrEqual(6);
      expect(pool.wound.threshold).toBe(6);
    }
    await expect(b.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
  });
});

for(const [size,special,extra] of [[9,0,false],[10,2,false],[10,1,true]] as const)
test('БАЗА-34 КОНТРОЛЬ ДО: редактор зарегистрировал '+[size,special,extra].join('/'),async({browser,baseURL})=>{
  test.skip(process.env.QA_OLD_TERMAGANTS!=='1','Контроль предназначен для проверки неисправленного Fixes_33');
  const profileCount=size-special;
  const name=extra?'Strangleweb':'Shardlauncher';
  const rows=[gauntRow34(profileCount,['Fleshborer',claws34]),
    ...(special?[gauntRow34(special,[name,claws34,...(extra?['Fleshborer']:[])])]:[])];
  await room(browser,baseURL!,initial,async(a,_b,live)=>{
    const before=live.current().version;
    await rosterEditor34(a,[brood34(...rows)]);
    await expect.poll(()=>live.current().version).toBe(before+1);
    const current=live.current().snapshot;
    expect(current.models).toHaveLength(size);
    const accepted=current.armies?.[1]?.[0].models??[];
    expect(accepted.filter(m=>m.weapons?.some(w=>w.name===name)).reduce((sum,m)=>sum+m.count,0)).toBe(special);
    if(extra)expect(accepted.find(m=>m.weapons?.some(w=>w.name===name))?.weapons?.map(w=>w.name)).toContain('Fleshborer');
  });
});

test('БАЗА-34 [01.02] две модели сражаются за одну активацию отряда',async({browser,baseURL})=>{
  const own=profile('Группа ближнего боя',['INFANTRY'],{count:2,weapons:[blade],rules:['Fights First']});
  const target=profile('Мишень ближнего боя',['INFANTRY'],{wounds:60,weapons:[blade]});
  const s=seed([own],[target],[20,20,21.3],{phase:4,fightMovement:fightSteps,scores:{1:cp(0),2:cp(0)}});
  s.models![1].position!.y=20.15;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(0),mode:'melee',additionalWeapons:[{attacker:'1-0-0-1',weapon:0}]});
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(live.current().snapshot.lastShot!.dicePools!.flatMap(pool=>pool.attackCounts)).toEqual([2,2]);
    expect(live.current().snapshot.fighting?.used).toEqual(['1-0']);
    await expect(b.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
  });
});

for(const x of [25,26.05])test('БАЗА-34 [02.03] Skulking Horrors с карточки Termagants на '+x,async({browser,baseURL})=>{
  let unit:Roster=[];
  await room(browser,baseURL!,initial,async(a,_b,live)=>{
    await rosterEditor34(a,[brood34(gauntRow34(10))]);
    await expect.poll(()=>live.current().snapshot.models?.length).toBe(10);
    unit=live.current().snapshot.armies![1]!;
  });
  const s=seed(unit,[foe],[...Array(10).fill(15),29],{phase:1,active:2,scores:{1:cp(0),2:cp(0)}});
  s.models!.filter(m=>m.owner===1).forEach((m,i)=>m.position={x:15+Math.floor(i/5)*1.25,y:17+(i%5)*1.25});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const decision={type:'acceptProximityMove',unit:'1-0'};
    await liveOK(b,live,{type:'placeModel',id:'2-0-0-0',position:{x,y:19.2}});
    const prox=()=>live.current().snapshot.proximityMove;
    if(x>26){
      expect(prox()).toBeUndefined();
      await liveBlocked(a,live,decision,/доступный отряд владельца/i);
    }else{
      expect(prox()?.options).toContainEqual(expect.objectContaining({unit:'1-0',rule:'Skulking Horrors'}));
      await liveBlocked(b,live,decision,/доступный отряд владельца/i);
      await liveOK(a,live,decision);
      const limit=prox()?.options[0]?.limit;
      expect([1,2,3,4,5,6]).toContain(limit);
      const moves=s.models!.filter(m=>m.owner===1).map(m=>({id:m.id,position:{x:m.position!.x-0.8,y:m.position!.y}}));
      await liveOK(a,live,{type:'finishProximityMove',unit:'1-0',moves});
      expect(prox()).toBeUndefined();
      expect(live.current().snapshot.models!.filter(m=>m.owner===1).map(m=>m.position)).toEqual(moves.map(m=>m.position));
    }
  });
});


test('БАЗА-35 [02.06.02] Тот же Termagant возвращается с тем же Strangleweb после боевой гибели',async({browser,baseURL})=>{
  test.setTimeout(90000);
  let gaunts:Roster=[];
  await room(browser,baseURL!,initial,async(a,_b,live)=>{
    await rosterEditor34(a,[brood34(gauntRow34(9),gauntRow34(1,['Strangleweb']))]);
    await expect.poll(()=>live.current().snapshot.models?.length).toBe(10);
    gaunts=live.current().snapshot.armies![1]!;
  });
  const enemy=profile('Контрольный стрелок',['INFANTRY'],{wounds:100,save:6,
    weapons:[{...shooter,hit:null,ap:-6,attacks:4,strength:20,keywords:['Torrent']}]});
  const s=seed(gaunts,[enemy],[...Array(10).fill(15),26],{active:2,phase:2,round:2,rosterDetachments:{1:['Subterranean Assault']},tunnelMarkers:{revive35:{owner:1,position:{x:13,y:19}}},scores:{1:cp(2),2:cp(0)}});
  s.models!.filter(m=>m.owner===1).forEach((m,i)=>m.position={x:15+Math.floor(i/5)*1.25,y:16+(i%5)*1.25});
  const web='1-0-1-0';
  expect(s.models!.find(m=>m.id===web)?.maxWounds).toBe(1);
  const oldPosition=s.models!.find(m=>m.id===web)!.position!;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(b,live,auditShotW(0,web,'2-0-0-0'));
    await liveOK(a,live,{type:'approve'});
    for(let i=0;i<12&&!live.current().snapshot.lastShot;i++){
      const w=live.current().snapshot.attackRollWindow;
      if(!w)break;
      const choose=w.casualtyTargets?.find(id=>id===web)??w.casualtyTargets?.[0];
      await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:w.stage==='casualty'?{casualtyTarget:choose}:'pass'});
    }
    expect(live.current().snapshot.models!.find(m=>m.id===web)?.wounds).toBe(0);
    await clearAttackResults(a,b);
    for(let i=0;i<8&&(live.current().snapshot.active!==1||live.current().snapshot.phase!==1);i++){
      await advanceAuditPhase(a,b,live);
    }
    expect(live.current().snapshot).toMatchObject({active:1,phase:1});
    const before=live.current().snapshot.scores?.[1]?.cp;
    await liveOK(a,live,{type:'useReplenishingSwarms',unit:'1-0'});
    await liveOK(a,live,{type:'resolveReanimation',unit:'1-0',target:web,position:oldPosition});
    expect(live.current().snapshot.models!.find(m=>m.id===web)?.wounds).toBe(1);
    expect(live.current().snapshot.scores?.[1]?.cp).toBe(before!-1);
    await expect(b.locator('[data-board-model="'+web+'"]')).toBeVisible();
    if(live.current().snapshot.reanimation) await liveOK(a,live,{type:'resolveReanimation',unit:'1-0'});
    await advanceAuditPhase(a,b,live);
    expect(live.current().snapshot).toMatchObject({active:1,phase:2});
    await liveOK(a,live,auditShotW(0,'2-0-0-0',web));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live,2);
    const pool=live.current().snapshot.lastShot!.dicePools![0];
    expect(pool.weapon).toBe('Strangleweb');
    expect(pool.hit.rolls).toEqual([]);
    expect(pool.attackCounts[0]).toBeGreaterThanOrEqual(1);
    expect(pool.attackCounts[0]).toBeLessThanOrEqual(6);
    await expect(b.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
  });
});

for(const [x,legal] of [[23.5,true],[23.55,false]] as const)
test('БАЗА-35 [13.06] Подставка на площадке: край '+x+'″',async({browser,baseURL})=>{
  const polygon=rect(20,17,4,4);
  const s=seed([foe],[foe],[22,44],{phase:1,round:2,layout:{...plain,
    terrain:[{name:'Открытая площадка',category:'exposed',polygon,height:2,solids:[],platforms:[{polygon,height:2}]}]}});
  s.models![0].position!.z=2;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id='1-0-0-0', position={x,y:19,z:2};
    const move={type:'reformUnit',id,moves:[{id,position}]};
    if(legal){
      await liveOK(a,live,move);
      expect(live.current().snapshot.models![0].position).toEqual(position);
      await advanceAuditPhase(a,b,live);
      expect(live.current().snapshot.models![0].position).toEqual(position);
      const replay=await b.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      expect((await replay.json()).events.at(-1).after.models[0].position).toEqual(position);
    }else{
      await liveBlocked(a,live,move,/площадк|террейн|высот/i);
      expect(live.current().snapshot.models![0].position).toMatchObject({x:22,y:19,z:2});
    }
  });
});

for(const kind of ['S отсутствует','случайное M'] as const)
test('БАЗА-35 СХЕМА · синтетический профиль · '+kind,async({browser,baseURL})=>{
  const usual=brood34(gauntRow34(10,['Fleshborer']));
  const supplied=structuredClone(usual);
  if(kind==='S отсутствует')delete (supplied.models[0].weapons![0] as Partial<typeof shooter>).strength;
  else (supplied.models[0] as unknown as {movement:string}).movement='D6+3';
  await room(browser,baseURL!,initial,async(a,_b,live)=>{
    const input=a.getByLabel('Открыть JSON ростера');
    const file=(u:unknown,name:string)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify([u]))});
    await input.setInputFiles(file(supplied,'schema35-invalid.json'));
    await expect(a.getByRole('alert').first()).toBeVisible();
    await expect(a.getByRole('button',{name:'Подтвердить ростер',exact:true})).toHaveCount(0);
    expect(live.current().snapshot.armies?.[1]).toBeUndefined();
    const dismiss=a.getByRole('button',{name:'Понятно',exact:true});
    if(await dismiss.isVisible()) await dismiss.click();
    await input.setInputFiles(file(usual,'schema35-valid.json'));
    const confirm=a.getByRole('button',{name:'Подтвердить ростер',exact:true});
    await expect(confirm).toBeVisible();
    await confirm.click();
    await expect.poll(()=>live.current().snapshot.armies?.[1]?.[0].models[0].weapons?.[0].strength).toBe(5);
    expect(live.current().snapshot.models?.[0].movement).toBe(6);
  });
});

const landRaider36=async()=>{
  const [card]=await enrichGdcRoster([profile('Land Raider',['ADEPTUS ASTARTES','VEHICLE','FRAME'],{
    footprint:{shape:'hull',width:150,length:90},
  })],true);
  expect(card.models[0].keywords.map(k=>k.toUpperCase())).toContain('FRAME');
  expect(card.models[0].footprint).toEqual({shape:'hull',width:150,length:90});
  return card;
};

for(const [turn,gap,legal] of [[0,0,true],[0,.05,false],[90,0,true],[90,.05,false]] as const)
test('БАЗА-36 [17.02,20.04] Land Raider из резерва · поворот '+turn+' · свес '+gap,async({browser,baseURL})=>{
  const model=await landRaider36();
  const half=(turn===0?150:90)/50.8;
  const x=6-half+gap;
  const s=seed([model],[foe],[0,45],{phase:1,round:2,layout:reserveBoard,setup:reserveForms([0])});
  s.models![0].position=null;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id=s.models![0].id;
    const action={type:'arriveUnit',id,placements:[{id,position:{x,y:19},angle:turn}]};
    if(!legal){
      await liveBlocked(a,live,action,/6″.*края|корпус.*края/i);
      expect(live.current().snapshot.models![0].position).toBeNull();
    }else{
      await liveOK(a,live,action);
      const state=live.current().snapshot;
      expect(state.models![0].position).toMatchObject({x,y:19});
      expect(state.models![0].angle??0).toBe(turn);
      expect(state.arrivals?.['1-0']).toMatchObject({method:'reserve'});
      expect(state.arrivals?.['1-0']?.largeSetupRestrictions??false).toBe(false);
      await expect(b.locator('[data-board-model="'+id+'"]')).toBeVisible();
      const replay=await b.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      expect((await replay.json()).events.at(-1).after.models[0].position.x).toBe(x);
    }
  });
});

for(const [mode,center,legal] of [['frame',12-150/50.8,true],['frame',12-150/50.8+.05,false],['base',12-.5,true]] as const)
test('БАЗА-36 [17.02,03.02] развёртывание целиком · '+mode+' · '+center,async({browser,baseURL})=>{
  const unit=mode==='frame'?await landRaider36():foe;
  const s=seed([unit],[foe],[0,42],{phase:0,layout:reserveBoard,setup:{...reserveForms([]),deployment:{next:1,completed:[],skip:[]}}});
  delete s.firstPlayer;
  s.models!.forEach(m=>m.position=null);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id=s.models![0].id;
    const action={type:'placeModel',id,position:{x:center,y:19},angle:0};
    if(legal){
      await liveOK(a,live,action);
      expect(live.current().snapshot.models![0].position?.x).toBe(center);
      await expect(b.locator('[data-board-model="'+id+'"]')).toBeVisible();
    }else{
      await liveBlocked(a,live,action,/корпус выходят из зоны/);
      expect(live.current().snapshot.models![0].position).toBeNull();
    }
  });
});

test('БАЗА-36 [17.02] редактор сохраняет измеренный FRAME Gladiator Lancer',async({browser,baseURL})=>{
  const stock=profile('Gladiator Lancer',['ADEPTUS ASTARTES','VEHICLE','FRAME'],{footprint:{shape:'round',diameter:100}});
  const hull={shape:'hull' as const,width:150,length:90};
  await room(browser,baseURL!,initial,async(a,b,live)=>{
    const input=a.getByLabel('Открыть JSON ростера');
    await input.setInputFiles({name:'frame36.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([stock]))});
    const shape=a.locator('label').filter({hasText:'Контур'}).locator('select');
    await expect(shape).toHaveValue('round');
    await shape.selectOption('hull');
    await a.getByLabel('Ширина, мм',{exact:true}).fill('150');
    await a.getByLabel('Длина, мм',{exact:true}).fill('90');
    await a.getByRole('button',{name:'Подтвердить ростер',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.models?.length).toBe(1);
    const state=live.current().snapshot;
    expect(state.models?.[0].keywords?.map(k=>k.toUpperCase())).toContain('FRAME');
    if(process.env.QA_OLD_FRAME==='1'){
      expect(state.armies?.[1]?.[0].models[0].footprint).toEqual({shape:'round',diameter:100});
      expect(state.models?.[0]).toMatchObject({shape:'round',width:100,length:100});
      return;
    }
    expect(state.armies?.[1]?.[0].models[0].footprint).toEqual(hull);
    expect(state.models?.[0]).toMatchObject(hull);
    const replay=await b.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(replay.ok()).toBe(true);
    expect((await replay.json()).events.at(-1).after.models[0]).toMatchObject(hull);
  });
});

for(const kind of ['FRAME из JSON','обычная модель','FRAME без замера'] as const)
test('БАЗА-36 [17.02] оформление ростера · '+kind,async({browser,baseURL})=>{
  const measured={shape:'hull' as const,width:150,length:90};
  const stock=kind==='обычная модель'?brood34(gauntRow34(10,['Fleshborer'],{footprint:measured})):
    profile('Gladiator Lancer',['ADEPTUS ASTARTES','VEHICLE','FRAME'],{
      footprint:kind==='FRAME из JSON'?measured:{shape:'round',diameter:100}});
  await room(browser,baseURL!,initial,async(a,b,live)=>{
    await rosterEditor34(a,[stock]);
    await expect.poll(()=>live.current().snapshot.models?.length).toBe(kind==='обычная модель'?10:1);
    const state=live.current().snapshot;
    const expected=kind==='FRAME из JSON'?measured:{shape:'round',diameter:kind==='обычная модель'?28.5:100};
    expect(state.armies?.[1]?.[0].models[0].footprint).toEqual(expected);
    const rep=await b.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(rep.ok()).toBe(true);
    expect((await rep.json()).events.at(-1).after.armies[1][0].models[0].footprint).toEqual(expected);
  });
});

const aegis37=async()=>{
  const [card]=await enrichGdcRoster([profile('Aegis Defence Line',['ASTRA MILITARUM','FORTIFICATION'],{
    movement:0,wounds:10,oc:0,footprint:{shape:'hull',width:50.8,length:25.4},
  })],true);
  expect(card.models[0].keywords.map(k=>k.toUpperCase())).toContain('FORTIFICATION');
  return card;
};
const piece37=(kind:'platform'|'shield'|'brokenShield'|'end',x:number,y=19,angle=0,
  width=50.8,length=25.4)=>({kind,position:{x,y},angle,width,length});
for(const variant of ['край без свеса','край +0.05','разрыв 0.05','роль соперника','угол 90° без свеса','угол 90° +0.05'] as const)
test('БАЗА-37 [03.02,17.02] Aegis Defence Line · '+variant,async({browser,baseURL})=>{
  const card=await aegis37();
  const base=seed([card],[foe],[0,43],{phase:0,layout:reserveBoard,setup:{...reserveForms([]),
    deployment:{next:1,completed:[],skip:[]}}});
  delete base.firstPlayer;
  base.models!.forEach(m=>m.position=null);
  const rotated=variant.startsWith('угол'), overflow=variant.includes('+0.05'), gap=variant.startsWith('разрыв');
  const platform=piece37('platform',rotated?10:gap?8:9);
  if(overflow){platform.position.x+=.05;}
  const shield=rotated?piece37('shield',11.5+(overflow?.05:0),19,90,50.8,25.4):
    piece37('shield',gap?10.05:11+(overflow?.05:0));
  const sections=[platform,shield];
  const id=base.models![0].id;
  await room(browser,baseURL!,base,async(a,b,live)=>{
    const action={type:'deployAegis',id,sections};
    const now=()=>live.current().snapshot;
    if(variant==='роль соперника'){
      await liveBlocked(b,live,action,/Aegis Defence Line сейчас нельзя выставить/);
      expect(now().models![0].position).toBeNull();
      return;
    }
    if(overflow||gap){
      await liveBlocked(a,live,action,overflow?/секция 2 за пределами/:/непрерывную линию/);
      expect(now().models![0].position).toBeNull();
      expect(now().models![0].parts).toBeUndefined();
      for(const p of [a,b])await expect(p.locator('.aegis-board-section')).toHaveCount(0);
      return;
    }
    if(!rotated){
      const chooser=a.getByRole('dialog',{name:'Выберите детачменты'}).getByRole('button',{name:'Свернуть',exact:true});
      if(await chooser.isVisible())await chooser.click();
      await a.getByRole('button',{name:'Aegis Defence Line · Aegis Defence Line · '+id,exact:true}).click();
      const field0=a.getByRole('group',{name:'Секция 1',exact:true});
      await field0.getByLabel('X, ″',{exact:true}).fill('9');
      await field0.getByLabel('Y, ″',{exact:true}).fill('19');
      await field0.getByLabel('Ширина, мм',{exact:true}).fill('50.8');
      await field0.getByLabel('Глубина, мм',{exact:true}).fill('25.4');
      await a.getByRole('button',{name:'Добавить щит',exact:true}).click();
      await expect(a.getByRole('group',{name:'Секция 2',exact:true}).getByLabel('X, ″',{exact:true})).toHaveValue('11');
      await a.getByRole('button',{name:'Установить секции',exact:true}).click();
      await expect.poll(()=>now().models![0].parts?.length).toBe(2);
    }else await liveOK(a,live,action);
    expect(now().models![0].parts).toMatchObject(sections.map(s=>({kind:s.kind,angle:s.angle,x:s.position.x-platform.position.x,y:0})));
    for(const p of [a,b])await expect(p.locator('.aegis-board-section')).toHaveCount(2);
    await liveOK(a,live,{type:'completeDeployment',id});
    const replay=await b.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(replay.ok()).toBe(true);
    expect((await replay.json()).events.at(-1).after.models[0].parts).toEqual(now().models![0].parts);
  });
});

const pod37=async()=>{
  const [card]=await enrichGdcRoster([profile('Drop Pod',['ADEPTUS ASTARTES','VEHICLE','TRANSPORT','FRAME'],{
    movement:0,wounds:8,oc:0,toughness:7,footprint:{shape:'hull',width:50.8,length:50.8},
  })],true);
  expect(card.name).toBe('Drop Pod');
  expect(card.models[0].weapons??[]).toHaveLength(0);
  return card;
};

for(const [mode,phase,enemyX,legal] of [
  ['стрельба',2,30,true],['Close-Quarters Vehicle',2,22,true],['бой',4,22,true],
  ['не Vehicle в контакте',2,21.5,false],['после Advance',2,30,false],['неизвестное импортированное оружие',4,21.5,false],
  ['бой вне дистанции',4,30,false],['не свой Shooting',2,30,false],
  ['обычный вооружённый отряд в контакте',4,21.5,false],
] as const)
test('БАЗА-37 [12.04 FAQ] без оружия · '+mode,async({browser,baseURL})=>{
  const card=mode.startsWith('обычный')?profile('Вооружённый',['INFANTRY'],{weapons:[blade]}):
    mode==='неизвестное импортированное оружие'?profile('Импортированное оружие',['INFANTRY'],{unresolvedWeapons:['Unrecognised audit weapon']}):
    mode==='не Vehicle в контакте'||mode==='после Advance'?profile('Контроль INFANTRY',['INFANTRY']):await pod37();
  const s=seed([card],[profile('Соперник',['INFANTRY'],{weapons:[blade],wounds:40})],[20,enemyX],{phase,
    active:mode==='не свой Shooting'?2:1,fightMovement:phase===4?fightSteps:undefined,scores:{1:cp(0),2:cp(0)}});
  if(mode==='после Advance')s.advances={'1-0':{turn:s.round*2+s.active,roll:3}};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id='1-0-0-0';
    const now=()=>live.current().snapshot;
    const select={type:'selectShootingUnit',id}, finish={...select,finish:true};
    const note={type:'recordFight',id,note:'Без атак · нет оружия ближнего боя'};
    const button=a.getByRole('button',{name:phase===2?'Выбрать для стрельбы':'Завершить бой без атак',exact:true});
    const token=a.locator('[data-board-model="'+id+'"]');
    await token.click();
    if(process.env.QA_OLD_UNARMED==='1'){
      await expect(button).toHaveCount(0);
      if(phase===2)await liveBlocked(a,live,select,/нельзя выбрать/);
      return;
    }
    if(!legal){
      await expect(button).toHaveCount(0);
      if(phase===2)await liveBlocked(a,live,select,/нельзя выбрать/);
      if(mode==='бой вне дистанции')await liveBlocked(a,live,note,/очередь другого отряда/);
      return;
    }
    if(phase===2)await liveBlocked(b,live,select,/нельзя выбрать/);
    else await liveBlocked(b,live,note,/очередь другого отряда/);
    await button.click();
    if(phase===2){
      await expect.poll(()=>now().shootingSelection?.unit).toBe('1-0');
      const complete=a.getByRole('button',{name:'Закончить выбор без выстрела',exact:true});
      if(!await complete.isVisible())await token.click();
      await complete.click();
      await expect.poll(()=>now().shooting?.used).toContain('1-0-selection:pass');
      expect(now().shootingSelection).toBeUndefined();
      await liveBlocked(a,live,select,/нельзя выбрать/);
      await liveBlocked(a,live,finish,/нельзя завершить/);
    }else{
      await expect.poll(()=>now().fighting?.used).toContain('1-0');
      await liveBlocked(a,live,note,/очередь другого отряда/);
    }
    expect(now().models?.[1].wounds).toBe(40);
    expect(now().lastShot).toBeUndefined();
    expect(now().diceStats?.[1]?.d6?.count??0).toBe(0);
    const replay=await b.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(replay.ok()).toBe(true);
    const after=(await replay.json()).events.at(-1).after;
    expect(phase===2?after.shooting.used:after.fighting.used).toContain(phase===2?'1-0-selection:pass':'1-0');
  });
});

for(const mode of ['контроль без боя','обычная пехота провалила','Intercessors провалили','обычная пехота прошла','враг в области','Intercessors начали под шоком','пехота не начинает под шоком'] as const)
test('БАЗА-38 [01.07 FAQ] Vanguard Operation · '+mode,async({browser,baseURL})=>{
  test.setTimeout(100000);
  const protectedUnit=mode.startsWith('Intercessors'), shockedStart=mode.endsWith('под шоком');
  const inFight=mode.includes('провалил')||mode.includes('прошла')||mode==='враг в области';
  const failed=mode.includes('провалил');
  const performer=profile(protectedUnit?'Intercessor Squad':'Assault Intercessor Squad',
    ['ADEPTUS ASTARTES','INFANTRY','BATTLELINE'],{movement:6,leadership:6,wounds:2,toughness:4,save:3,oc:2,
      count:5,rules:protectedUnit?['Tactical Mainstay']:[],footprint:{shape:'round',diameter:32}});
  const distractor=profile('Отвлекающий отряд',['INFANTRY']);
  const lictor=profile('Lictor',['TYRANIDS','INFANTRY','VANGUARD INVADER'],{wounds:6,toughness:6,save:4,
    rules:['Fights First','Infiltrators','Lone Operative','Stealth'],footprint:{shape:'round',diameter:50},weapons:[{...blade,name:'Клинок — контрольный профиль',attacks:1,hit:6,damage:1}]});
  const pack=missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
  const activeCard={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false,lastDraw:5};
  const layout={...plain,missionPair:['Search and Scour','Vanguard Operation'] as [string,string],
    zones:{defender:rect(1,1,10,42),attacker:rect(51,1,8,42)},
    terrainAreas:[rect(mode==='враг в области'?36.8:37.3,16,9,8),rect(8,15,9,8),rect(28,17,4,7)]};
  const s=seed([performer,distractor],[lictor],[38,39.31,40.62,38,39.31,35.03,inFight?34.1:48],{phase:2,round:2,layout,
    scores:{1:cp(0),2:cp(1)},setup:{sideWinner:1,defender:1,ready:[1,2]},rosterDetachments:{2:['Vanguard Onslaught']},
    externalForcedMorale:{1:true},
    missions:{pack,queued:[],dispositions:{1:'Priority Assets',2:'Reconnaissance'},players:{1:{...activeCard,primary:'Vanguard Operation'},2:{...activeCard,primary:'Search and Scour'}}}});
  s.models![3].position!.y=s.models![4].position!.y=20.31;
  s.models![5].position!.y=18.45-Math.sqrt((25/25.4+0.5)**2-1.2**2);
  if(shockedStart)for(const model of s.models!.slice(0,5))model.battleShocked=true;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const unit='1-0';
    const start={type:'beginVanguardOperation',unit,area:0};
    const menu=(p:Page)=>p.getByRole('button',{name:'Vanguard Operation · Область 1',exact:true});
    await a.locator('[data-board-model="1-0-0-0"]').click();
    if(process.env.QA_OLD_VANGUARD==='1'){
      await expect(a.getByRole('button',{name:'Экшен',exact:true})).toBeVisible();
      await expect(menu(a)).toHaveCount(0);
      await expect(b.getByRole('button',{name:'Vanguard Operation · Область 1',exact:true})).toHaveCount(0);
      return;
    }
    if(shockedStart&&!protectedUnit){
      await expect(menu(a)).toHaveCount(0);
      await liveBlocked(a,live,start,/Vanguard Operation/);
      return;
    }
    await expect(menu(a)).toBeVisible();
    await liveBlocked(b,live,start,/Vanguard Operation/);
    for(const area of [1,2,99]) await liveBlocked(a,live,{...start,area},/Vanguard Operation/);
    await menu(a).click();
    await expect.poll(()=>read().vanguardOperations?.length).toBe(1);
    expect(read().vanguardOperations![0]).toMatchObject({unit,area:0,turn:5});
    await liveBlocked(a,live,start,/Vanguard Operation/);
    const started=read().models!.slice(0,5).map(m=>m.position);
    for(let i=0;i<3&&read().phase!==4;i++)await advanceAuditPhase(a,b,live);
    expect(read().phase).toBe(4);
    if(inFight){
      await liveOK(a,live,{type:'passFightMovement',step:'pileIn'});
      await liveOK(b,live,{type:'reformUnit',id:'2-0-0-0',fightMove:'pileIn',pileInTargets:['1-1'],
        moves:[{id:'2-0-0-0',position:{x:36.23,y:18.45},waypoints:[{x:36,y:19.2}]}]});
      await liveOK(b,live,{type:'passFightMovement',step:'pileIn'});
      await liveOK(b,live,{...auditShotW(0,'1-0-0-0','2-0-0-0'),mode:'melee'});
      await b.getByRole('button',{name:/^Surprise Assault · Lictor → /}).click();
      await expect.poll(()=>read().forcedMoraleWindow?.tests[0]?.unit).toBe(unit);
      expect(read().scores?.[2]?.cp).toBe(0);
      await liveOK(a,live,{type:'resolveForcedMorale',dice:failed?[2,2]:[4,4]});
      expect(read().battleShockResults?.at(-1)).toMatchObject({unit,rule:'Surprise Assault',passed:!failed});
      expect(read().models!.slice(0,5).every(m=>!!m.battleShocked===failed)).toBe(true);
      expect(read().interruptedUnitActions?.[unit]).toBe(failed&&!protectedUnit?5:undefined);
      for(const p of [a,b]){
        const morale=p.getByRole('dialog',{name:'Результат Battle-shock',exact:true});
        if(await morale.isVisible()) await morale.getByRole('button',{name:'Продолжить',exact:true}).click();
      }
      await liveOK(a,live,{type:'approve'});
      await finishAllocationsU(a,b,live);
      await clearAttackResults(a,b);
      for(const id of ['1-0-0-0','1-1-0-0']){
        await liveOK(a,live,{type:'recordFight',id,note:'Без атак · контрольный профиль без оружия'});
      }
      await liveOK(a,live,{type:'passFightMovement',step:'consolidate'});
      await liveOK(b,live,{type:'passFightMovement',step:'consolidate'});
    }
    expect(read().models!.slice(0,5).map(m=>m.position)).toEqual(started);
    for(let step=0;step<8;++step){
      const snapshot=read();
      if(snapshot.pending?.type==='transition'&&snapshot.pending.endTurn)break;
      const passM=(p:Page)=>p.getByRole('button',{name:'Завершить шаг',exact:true});
      let changed=false;
      for(const p of [a,b]){
        if(await passM(p).isVisible()){await passM(p).click();changed=true;break;}
      }
      if(changed)continue;
      const pass=(p:Page)=>p.getByRole('button',{name:'Пас в бою',exact:true});
      for(const p of [a,b]){
        if(await pass(p).isVisible()){await pass(p).click();changed=true;break;}
      }
      if(changed)continue;
      await advanceAuditPhase(a,b,live);
    }
    await expect.poll(()=>{
      const p=read().pending;
      return p?.type==='transition'&&p.endTurn===true;
    }).toBe(true);
    for(const [index,page] of [a,b].entries()){
      const p=read().pending;
      if(p?.type==='transition'&&!p.missionsSettled&&!p.approvals.includes((index+1) as Seat))
        await liveOK(page,live,{type:'approve'});
    }
    const score=(p:Page)=>p.getByRole('dialog',{name:'Подсчёт миссий',exact:true});
    for(const p of [a,b])await expect(score(p)).toBeVisible();
    const scored=mode!=='враг в области'&&(!failed||protectedUnit);
    expect(read().vanguardOperations?.[0]?.completed).toBe(scored);
    expect(read().scores?.[1]?.primary).toBe(scored?4:0);
    await liveBlocked(a,live,{type:'settleTurnMissions'},/Нет открытого окна подсчёта миссий/);
    expect(read().scores?.[1]?.primary).toBe(scored?4:0);
    for(const p of [a,b]){
      const reply=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(reply.ok()).toBe(true);
      const replay=await reply.json();
      expect(replay.events.at(-1).after.vanguardOperations?.[0]?.completed).toBe(scored);
      expect(replay.events.at(-1).after.scores[1].primary).toBe(scored?4:0);
    }
  });
});

for(const mode of ['держит','держит соперник','ничья OC','держит только союзник'] as const)
test('БАЗА-39 [07.02,14.02.01] Decoy · '+mode,async({browser,baseURL})=>{
  const own=mode==='держит только союзник'?[profile('Исполнитель',['INFANTRY'],{oc:0}),profile('Союзник',['INFANTRY'],{oc:3})]:
    [profile('Исполнитель',['INFANTRY'],{oc:2})];
  const foe39=profile('Соперник',['INFANTRY'],{oc:mode==='держит соперник'?4:mode==='ничья OC'?2:1});
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false,lastDraw:5};
  const pack=missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
  const layout={...plain,objectives:[{name:'Центральная цель 1',marker:{x:27.5,y:19}},
    {name:'Домашняя цель защитника',marker:{x:25,y:16.25}}]};
  const s=seed(own,[foe39],own.length===2?[25,27,44]:[25,30],{layout,phase:2,round:2,
    setup:{sideWinner:1,defender:1,ready:[1,2]},scores:{1:cp(0),2:cp(0)},
    missions:{pack,queued:[],dispositions:{1:'Disruption',2:'Reconnaissance'},players:{
      1:{...common,primary:'Smoke and Mirrors'},2:{...common,primary:'Surveil the Foe'},
    }},
  });
  if(own.length===2)s.models![1].position!.y=21;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const expected=mode==='держит'||mode==='держит только союзник'?1:mode==='держит соперник'?2:undefined;
    const initial=objectiveControlForState(read())[0];
    expect(initial.controller??undefined).toBe(expected);
    expect(initial.contributing.includes('1-0-0-0')).toBe(own.length===1);
    const act={type:'beginObjectiveMissionAction',unit:'1-0',objective:0};
    await a.locator('[data-board-model="1-0-0-0"]').click();
    await liveBlocked(a,live,{...act,objective:1},/мисси|действие|цель/i);
    await a.getByRole('button',{name:'Decoy · Центральная цель 1',exact:true}).click();
    await expect.poll(()=>read().primaryObjectiveActions?.length).toBe(1);
    expect(read().missionObjectiveTokens??[]).toHaveLength(0);
    await liveBlocked(a,live,act,/мисси|действие|цель/i);
    for(let i=0;i<8;i++){
      const p=read().pending;
      if(p?.type==='transition'&&p.endTurn)break;
      await advanceAuditPhase(a,b,live);
    }
    await expect.poll(()=>{const p=read().pending;return p?.type==='transition'&&p.endTurn===true;}).toBe(true);
    for(const [i,page] of [a,b].entries()){
      const p=read().pending;
      if(p?.type==='transition'&&!p.missionsSettled&&!p.approvals.includes((i+1) as Seat))await liveOK(page,live,{type:'approve'});
    }
    const completed=mode==='держит'||process.env.QA_OLD_DECOY==='1';
    for(const p of [a,b])await expect(p.getByRole('dialog',{name:'Подсчёт миссий',exact:true})).toBeVisible();
    expect(read().primaryObjectiveActions?.[0]?.completed).toBe(completed);
    expect((read().missionObjectiveTokens??[]).filter(t=>t.kind==='decoy')).toHaveLength(Number(completed));
    expect(read().scores?.[1]?.primary).toBe(completed?2:0);
    const reply=await b.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(reply.ok()).toBe(true);
    expect((await reply.json()).events.at(-1).after.scores[1].primary).toBe(completed?2:0);
    await liveBlocked(a,live,{type:'settleTurnMissions'},/окна подсчёта/);
  });
});

const cadian39=(name:string,count:number,weapons:string[])=>profile(name,['ASTRA MILITARUM','INFANTRY','PLATOON'],{
  count,footprint:{shape:'round',diameter:25},weapons:weapons.map(name=>({...shooter,name,
    range:['Chainsword','Close combat weapon'].includes(name)?null:24})),
}).models[0];

for(const [mode,pay,gap] of [['обычно',false,5.9],['карта, ровно полдальности flamer',true,6],['карта, на 0,05″ дальше',true,6.05]] as const)
test('БАЗА-39 [02.04 FAQ] Furious Fusillade · '+mode,async({browser,baseURL})=>{
  const registry=[{name:'Cadian Shock Troops',models:[cadian39('Shock Trooper Sergeant',1,['Laspistol','Chainsword']),
    cadian39('Shock Trooper',8,['Lasgun','Close combat weapon']),cadian39('Shock Trooper',1,['Flamer','Close combat weapon'])]}];
  const [unit]=await enrichGdcRoster(registry,true);
  const flamer=unit.models[2].weapons!,lasgun=unit.models[1].weapons!;
  const flamerIndex=flamer.findIndex(w=>w.name.toLowerCase()==='flamer'),lasgunIndex=lasgun.findIndex(w=>w.name.toLowerCase()==='lasgun');
  expect(flamer[flamerIndex]).toMatchObject({attacks:'D6',range:12,keywords:expect.arrayContaining(['Torrent'])});
  expect(lasgun[lasgunIndex]).toMatchObject({attacks:1,range:24,keywords:expect.arrayContaining(['Rapid Fire 1'])});
  const enemy=profile('Устойчивая цель',['MONSTER'],{wounds:100,save:2,toughness:14,footprint:{shape:'round',diameter:25.4}});
  const s=seed([unit],[enemy],[...Array(10).fill(20),20],{phase:2,round:2,scores:{1:cp(2),2:cp(0)},
    armyFactions:{1:'Astra Militarum'},rosterDetachments:{1:['Siege Regiment']}});
  const source=s.models!.find(m=>m.id==='1-0-2-0')!, target=s.models!.at(-1)!;
  const radius=(source.width)/50.8+0.5;
  s.models!.slice(0,9).forEach((m,i)=>m.position={x:18+Math.floor(i/5)*1.2,y:15.25+(i%5)*1.25});
  source.position={x:20,y:19};
  target.position={x:20+gap+radius,y:19};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const use={type:'useRosterStratagem',rule:'Furious Fusillade',units:['1-0']};
    if(pay){
      await a.locator('[data-board-model="1-0-2-0"]').click();
      const card=a.getByRole('button',{name:/^Furious Fusillade · /});
      await card.click();
      const prompt=a.getByRole('dialog',{name:'Furious Fusillade',exact:true});
      if(await prompt.isVisible())await prompt.getByRole('button',{name:/Cadian Shock Troops.*1 CP/}).click();
      await expect.poll(()=>read().scores?.[1]?.cp).toBe(1);
      await liveBlocked(a,live,use,/Furious Fusillade|раз за фазу/i);
    }
    await liveOK(a,live,{...auditShotW(flamerIndex,target.id,source.id),
      additionalWeapons:[{attacker:'1-0-1-0',weapon:lasgunIndex},{attacker:'1-0-1-1',weapon:lasgunIndex}]});
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    const pools=read().lastShot!.dicePools!;
    const fixed=pools.find(p=>p.weapon.toLowerCase()==='lasgun')!,random=pools.find(p=>p.weapon.toLowerCase()==='flamer')!;
    expect(fixed.attackCounts).toEqual([pay?3:2,pay?3:2]); // A1 + Rapid Fire 1 (+ card per weapon).
    expect(fixed.hit.rolls).toHaveLength(pay?6:4);
    expect(random.attackDice).toHaveLength(1);
    expect(random.attackDice[0].rolls).toHaveLength(1);
    expect(random.attackCounts).toEqual([random.attackDice[0].rolls[0]+Number(pay&&gap<=6)]);
    expect(random.hit.rolls).toEqual([]);
    for(const page of [a,b]){
      const rr=await page.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      expect((await rr.json()).events.at(-1).after.lastShot.dicePools.map((p:any)=>p.attackCounts)).toEqual(pools.map(p=>p.attackCounts));
    }
  });
});

for(const [label,height,enemyX,enemyInArea] of [
  ['площадка ровно 5″',5,48,false],
  ['площадка 5,05″',5.05,48,false],
  ['враг на площадке в области',6,43,true],
  ['враг на площадке за контуром на 0,05″',6,45.55,false],
] as const)
test('БАЗА-40 [13.01,14.01,17.02 FAQ] · '+label,async({browser,baseURL})=>{
  test.setTimeout(90000);
  const infantry=profile('Разведчик',['INFANTRY'],{oc:2,footprint:{shape:'round',diameter:25.4}});
  const sentinel=profile('Вражеский наблюдатель',['INFANTRY'],{oc:1,footprint:{shape:'round',diameter:25.4}});
  const area=rect(37,17,8,9), platform=rect(36.5,18,13,7);
  const layout={...plain,missionPair:['Search and Scour','Vanguard Operation'] as [string,string],
    zones:{defender:rect(1,1,10,42),attacker:rect(51,1,8,42)},
    terrain:[{name:'Галерея',category:'exposed' as const,polygon:platform,height,solids:[],platforms:[{polygon:platform,height}]}],
    terrainAreas:[area],objectives:[{name:'Террейн-объект',area},{name:'Плоский маркер',marker:{x:35,y:22}}]};
  const pack=missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
  const activeCard={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false,lastDraw:5};
  const s=seed([infantry],[sentinel],[40,enemyX],{phase:1,round:2,layout,
    setup:{sideWinner:1,defender:1,ready:[1,2]},scores:{1:cp(0),2:cp(0)},
    missions:{pack,queued:[],dispositions:{1:'Priority Assets',2:'Reconnaissance'},players:{1:{...activeCard,primary:'Vanguard Operation'},2:{...activeCard,primary:'Search and Scour'}}}});
  for(const m of s.models!){m.position!.y=22;m.position!.z=height;}
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot, id='1-0-0-0';
    const mark=(p:Page)=>p.getByRole('img',{name:/^Плоский маркер ·/}).locator('.objective-hud');
    for(const p of [a,b])await expect(mark(p)).toHaveAttribute('data-control','none');
    const move={type:'reformUnit',id,moves:[{id,position:{x:38,y:22,z:height}}]};
    await liveOK(a,live,move);
    await expect.poll(()=>read().models![0].position).toEqual({x:38,y:22,z:height});
    for(const p of [a,b])await expect(mark(p)).toHaveAttribute('data-control',height===5?'1':'none');
    const [terrainObjective,marker]=objectiveControlForState(read());
    expect(terrainObjective).toMatchObject({oc:{1:2,2:enemyInArea?1:0},controller:1});
    expect(marker).toMatchObject({oc:{1:height===5?2:0,2:0},controller:height===5?1:null});
    await advanceAuditPhase(a,b,live);
    expect(read().phase).toBe(2);
    const onTop=a.locator('[data-board-model="1-0-0-0"]');
    if(!await onTop.isVisible())await a.keyboard.press('BracketRight');
    await onTop.click();
    await a.getByRole('button',{name:'Vanguard Operation · Область 1',exact:true}).click();
    await expect.poll(()=>read().vanguardOperations?.length).toBe(1);
    for(let step=0;step<9;++step){
      if(isEndTurn(read().pending))break;
      await advanceAuditPhase(a,b,live);
    }
    expect(read().pending).toMatchObject({type:'transition',endTurn:true});
    for(const [index,page] of [a,b].entries()){
      const p=read().pending;
      if(p?.type==='transition'&&!p.missionsSettled&&!p.approvals.includes((index+1) as Seat))await liveOK(page,live,{type:'approve'});
    }
    for(const p of [a,b])await expect(p.getByRole('dialog',{name:'Подсчёт миссий',exact:true})).toBeVisible();
    expect(read().vanguardOperations?.[0]?.completed).toBe(!enemyInArea);
    expect(read().scores?.[1]?.primary).toBe(enemyInArea?0:4);
    for(const p of [a,b]){
      const reply=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(reply.ok()).toBe(true);
      const after=(await reply.json()).events.at(-1).after;
      expect(after.models[0].position.z).toBe(height);
      expect(after.scores[1].primary).toBe(enemyInArea?0:4);
    }
  });
});

for(const [edge,gap] of [['борт',0],['угол',0],['угол',.05]] as const)
test('БАЗА-40К [17.02 FAQ] два FRAME · '+edge+' · зазор '+gap+'″',async({browser,baseURL})=>{
  const frame=await landRaider36(), x=20+150/25.4+gap;
  const s=seed([frame],[frame],[20,x],{phase:4,round:2,
    fightMovement:{...fightSteps,phase:'2:1:4'},fighting:{phase:'2:1:4',used:['1-0','2-0'],eligible:['1-0','2-0']}});
  if(edge==='угол')s.models![1].position!.y=19+90/25.4;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const id='1-0-0-0';
    const start=live.current().snapshot.models![0].position;
    const go=(x:number,y:number)=>({type:'reformUnit',fightMove:'consolidate',id,pileInTargets:['2-0'],
      moves:[{id,position:{x,y}}]});
    if(gap===0){
      await liveBlocked(a,live,go(20,18.6),/контакте подставок/i);
      expect(live.current().snapshot.models![0].position).toEqual(start);
    }else{
      await liveOK(a,live,go(20.05,19));
      expect(live.current().snapshot.models![0].position).toMatchObject({x:20.05,y:19});
      const reply=await b.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(reply.ok()).toBe(true);
      expect((await reply.json()).events.at(-1).after.models[0].position.x).toBe(20.05);
    }
  });
});

for(const kind of ['обычная область','террейн-объект'] as const)
test('БАЗА-41 [07.02,17.02] Death Trap · '+kind,async({browser,baseURL})=>{
  test.setTimeout(120000);
  const old=process.env.QA_OLD_TRAP==='1', hasGoal=kind==='террейн-объект';
  const layout={...auditZones,terrainAreas:[rect(21,15,8,8),rect(36,15,8,8),rect(3,15,7,8)],
    objectives:[{name:'Домашняя цель защитника',area:rect(3,15,7,8)},
      ...(hasGoal?[{name:'Террейн-объект',area:rect(21,15,8,8)}]:[])]};
  const pack=missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false,lastDraw:3};
  const scout=(n:string)=>profile(n,['INFANTRY'],{oc:1});
  const s=seed([scout('Исполнитель'),scout('Второй исполнитель'),scout('На домашней цели'),scout('У той же области')],
    [profile('Дальний противник',['INFANTRY'],{oc:1})],[25,40,6,25,54],
    {layout,round:1,phase:1,setup:{sideWinner:1,defender:1,ready:[1,2]},scores:{1:cp(0),2:cp(0)},
    missions:{pack,queued:[],dispositions:{1:'Disruption',2:'Take and Hold'},players:{
      1:{...common,primary:'Death Trap'},2:{...common,primary:'Determined Acquisition'},
    }}});
  s.models![3].position!.y=22;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const unit=(p:Page,id:string)=>p.locator('[data-board-model="'+id+'"]');
    const button=(p:Page,area:number)=>p.getByRole('button',{name:'Booby Trap · Область '+(area+1),exact:true});
    const cmd=(area:number,unit='1-0')=>({type:'beginDeathTrap',unit,area});
    const marker=(p:Page,area:number)=>p.getByRole('img',{name:'Токены миссии на карте'}).locator('[aria-label="Область '+(area+1)+' · Booby Trap"]');
    await advanceAuditPhase(a,b,live);
    expect(read().phase).toBe(2);
    await unit(a,'1-0-0-0').click();
    if(old){
      await expect(button(a,0)).toHaveCount(0);
      if(hasGoal){
        await a.getByRole('button',{name:'Booby Trap · Террейн-объект',exact:true}).click();
        await expect.poll(()=>read().primaryObjectiveActions?.length).toBe(1);
        expect(read().primaryObjectiveActions?.[0].completed).toBeUndefined();
        expect(read().missionObjectiveTokens??[]).toHaveLength(0);
      }else{
        await expect(a.getByRole('button',{name:/^Booby Trap ·/})).toHaveCount(0);
      }
      console.log('DEATH-TRAP-OLD',JSON.stringify({kind,missingTerrain:!hasGoal,pending:hasGoal}));
      return;
    }
    await expect(button(b,0)).toHaveCount(0);
    await liveBlocked(b,live,cmd(0),/Booby Trap/);
    await liveBlocked(a,live,cmd(2,'1-2'),/Booby Trap/);
    if(hasGoal)await liveBlocked(a,live,{type:'setMissionObjectiveToken',objective:1,present:true},/Booby Trap/);
    await button(a,0).click();
    await expect.poll(()=>read().deathTraps?.length).toBe(1);
    expect(read().deathTraps?.[0]).toMatchObject({owner:1,area:0});
    for(const p of [a,b])await expect(marker(p,0)).toBeVisible();
    expect(read().scores?.[1]?.primary).toBe(0);
    await liveBlocked(a,live,cmd(0,'1-3'),/Booby Trap/);
    await unit(a,'1-1-0-0').click();
    await button(a,1).click();
    await expect.poll(()=>read().deathTraps?.length).toBe(2);
    for (let i=0;i<8&&!isEndTurn(read().pending);i++)await advanceAuditPhase(a,b,live);
    expect(read().pending).toMatchObject({type:'transition',endTurn:true});
    for(const [i,p] of [a,b].entries()){
      const pending=read().pending;
      if(pending?.type==='transition'&&!pending.missionsSettled&&!pending.approvals.includes((i+1) as Seat))
        await liveOK(p,live,{type:'approve'});
    }
    const vp=hasGoal?7:4;
    expect(read().scores?.[1]?.primary).toBe(vp);
    for(const p of [a,b]){
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      expect((await replay.json()).events.at(-1).after.scores[1].primary).toBe(vp);
    }
    console.log('DEATH-TRAP',JSON.stringify({kind,traps:2,vp}));
  });
});

test('БАЗА-41К [07.02.02,16.01] Death Trap · гибель до установки, в стартовой области',async({browser,baseURL})=>{
  test.setTimeout(120000);
  const zone=rect(22,16,9,8);
  const layout={...auditZones,terrainAreas:[zone],objectives:[]};
  const pack=missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
  const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false,lastDraw:3};
  const shooter41=profile('Стрелок',['INFANTRY'],{weapons:[{...shooter,name:'Проверочный залп',attacks:7,
    hit:null,strength:20,ap:-6,keywords:['Torrent']}]});
  const s=seed([{...shooter41,name:'Исполнитель'},shooter41],[profile('Начал в области',['INFANTRY'],{wounds:1}),
    profile('Вне области',['INFANTRY'],{wounds:50})],[24,36,29,44],{
    layout,phase:0,round:1,setup:{sideWinner:1,defender:1,ready:[1,2]},scores:{1:cp(0),2:cp(0)},
    missions:{pack,queued:[],players:{1:{...common,primary:'Death Trap'},2:{...common,primary:'Determined Acquisition'}}},
  });
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const cmd={type:'beginDeathTrap',unit:'1-0',area:0};
    await liveBlocked(a,live,cmd,/Booby Trap/);
    await advanceAuditPhase(a,b,live);
    await advanceAuditPhase(a,b,live);
    expect(read().phase).toBe(2);
    await liveOK(a,live,{type:'proposeShot',attacker:'1-1-0-0',target:'2-0-0-0',weapon:0});
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    expect(read().models!.find(m=>m.id==='2-0-0-0')?.wounds).toBe(0);
    expect(read().deathTraps??[]).toHaveLength(0);
    await expect(a.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
    for(const page of [a,b]){
      const report=page.getByRole('dialog',{name:'Результат атаки',exact:true});
      await expect(report).toBeVisible();
      await report.getByRole('button',{name:'Закрыть',exact:true}).press('Enter');
      await expect(report).not.toBeVisible();
    }
    await liveOK(a,live,cmd);
    for(const page of [a,b]) await expect(page.getByRole('img',{name:'Токены миссии на карте'}).locator('[aria-label="Область 1 · Booby Trap"]')).toBeVisible();
    await expect.poll(()=>read().deathTraps?.length).toBe(1);
    await liveBlocked(a,live,{type:'proposeShot',attacker:'1-0-0-0',target:'2-1-0-0',weapon:0},/действи|экшен/i);
    for(let i=0;i<8&&!isEndTurn(read().pending);i++)await advanceAuditPhase(a,b,live);
    expect(read().pending).toMatchObject({type:'transition',endTurn:true});
    for(const [i,p] of [a,b].entries()){
      const next=read().pending;
      if(next?.type==='transition'&&!next.missionsSettled&&!next.approvals.includes((i+1) as Seat))
        await liveOK(p,live,{type:'approve'});
    }
    expect(read().scores?.[1]?.primary).toBe(5);
    for(const p of [a,b])await expect(p.getByRole('dialog',{name:'Подсчёт миссий',exact:true})).toBeVisible();
    console.log('DEATH-TRAP-LATE',JSON.stringify({vp:5,area:2,destruction:3,enemyDestroyedBeforeTrap:true}));
  });
});

const cadians42=async()=> (await enrichGdcRoster([{name:'Cadian Shock Troops',models:[
  cadian39('Shock Trooper Sergeant',1,['Laspistol','Chainsword']),
  cadian39('Shock Trooper',9,['Lasgun','Close combat weapon']),
]}],true))[0];

for(const phase of [2,4] as const)test('БАЗА-42 [10.02 FAQ; 12.04 FAQ] '+(phase===2?
  'Cyclops без оружия → следующий отряд стреляет':'Noctilith Crown с дальним оружием, но без ближнего → противник отвечает'),async({browser,baseURL})=>{
  test.setTimeout(90000);
  const shoot=phase===2;
  const name=shoot?'Cyclops Demolition Vehicle':'Noctilith Crown';
  const [unarmed]=await enrichGdcRoster([profile(name,shoot?['ASTRA MILITARUM','VEHICLE']:['HERETIC ASTARTES','FORTIFICATION','FRAME'],{
    movement:shoot?8:null,wounds:shoot?4:14,oc:0,footprint:{shape:'hull',width:50.8,length:50.8},
    weapons:shoot?[]:[{...shooter,name:'lashing warp energies'}],
  })],true);
  expect(unarmed.name).toBe(name);
  const list=unarmed.models[0].weapons??[];
  expect(unarmed.models[0].unresolvedWeapons??[]).toHaveLength(0);
  expect(list.filter(w=>(w.range!==null)===shoot)).toHaveLength(0);
  if(!shoot)expect(list.map(w=>w.name.toLowerCase())).toContain('lashing warp energies');
  const armed=await cadians42();
  const s=seed(shoot?[unarmed,armed]:[unarmed],[armed], shoot?
    [15,...Array(10).fill(22),...Array(10).fill(31)]:[20,...Array(10).fill(23)],
    {phase,fightMovement:shoot?undefined:fightSteps,scores:{1:cp(0),2:cp(0)}});
  for(const model of s.models!.slice(1)){
    const [, , row,index]=model.id.split('-').map(Number);
    const n=row===0?0:index+1;
    model.position!.x+=Math.floor(n/5)*1.06;
    model.position!.y=19+(n%5)*1.06;
  }
  const source=shoot?'1-1-1-0':'2-0-1-0';
  const target=shoot?'2-0-0-0':'1-0-0-0';
  const weaponIndex=armed.models[1].weapons!.findIndex(w=>w.name.toLowerCase()===(shoot?'lasgun':'close combat weapon'));
  expect(weaponIndex).toBeGreaterThanOrEqual(0);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const zero='1-0-0-0';
    const token=a.locator('[data-board-model="'+zero+'"]');
    await token.click();
    if(shoot){
      await a.getByRole('button',{name:'Выбрать для стрельбы',exact:true}).click();
      await expect.poll(()=>read().shootingSelection?.unit).toBe('1-0');
      const finish=a.getByRole('button',{name:'Закончить выбор без выстрела',exact:true});
      if(!await finish.isVisible())await token.click();
      await finish.click();
      await expect.poll(()=>read().shooting?.used).toEqual(['1-0-selection:pass']);
      expect(read().shootingSelection).toBeUndefined();
    }else{
      await a.getByRole('button',{name:'Завершить бой без атак',exact:true}).click();
      await expect.poll(()=>read().fighting?.used).toEqual(['1-0']);
    }
    expect(read().lastShot).toBeUndefined();
    expect(read().diceStats?.[1]?.d6?.count??0).toBe(0);
    expect(read().models!.map(m=>m.wounds)).toEqual(s.models!.map(m=>m.wounds));
    const proof=await b.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(proof.ok()).toBe(true);
    const after=(await proof.json()).events.at(-1).after;
    expect(shoot?after.shooting.used:after.fighting.used).toEqual([shoot?'1-0-selection:pass':'1-0']);
    const next=shoot?a:b, respond=shoot?b:a;
    await liveOK(next,live,{type:'proposeShot',attacker:source,target,weapon:weaponIndex,...(shoot?{}:{mode:'melee'})});
    await confirmAuditShotD(respond);
    await expect.poll(()=>!!read().attackRollWindow || !!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live,1);
    const attack=read().lastShot!;
    expect(attack.dicePools?.[0]?.hit.rolls.length).toBeGreaterThan(0);
    await expect(next.getByRole('dialog',{name:'Результат атаки'})).toBeVisible();
    if(shoot)expect(read().shooting?.used.some(item=>item.startsWith('1-1-'))).toBe(true);
    else expect(read().fighting?.used).toEqual(['1-0','2-0']);
    console.log('CORE-42-UNARMED',JSON.stringify({name,phase,profileWeapons:list.map(w=>w.name),
      zeroDice:true,nextWeapon:armed.models[1].weapons![weaponIndex].name,nextDice:attack.dicePools?.[0]?.hit.rolls.length,
      used:shoot?read().shooting?.used:read().fighting?.used}));
  });
});

for(const mode of ['смешанный','смешанный в обратном порядке','оба видят'] as const)
test('БАЗА-43 [04.03 FAQ; 13.08 FAQ] одинаковые Lasgun, '+mode,async({browser,baseURL})=>{
  const cad=await cadians42();
  const [brood]=await enrichGdcRoster([brood34(gauntRow34(10,['Fleshborer',claws34]))],true);
  const s=seed([cad],[brood],[...Array(10).fill(14),...Array(10).fill(25)],{phase:2,round:2,scores:{1:cp(0),2:cp(0)}});
  const rifleIndex=cad.models[1].weapons!.findIndex(w=>w.name.toLowerCase()==='lasgun');
  const [a1,a2]=s.models!.filter(m=>['1-0-1-0','1-0-1-1'].includes(m.id));
  a1.position={x:14,y:16}; a2.position={x:14,y:22};
  s.models!.slice(0,10).filter(m=>m!==a1&&m!==a2).forEach((m,i)=>m.position={x:12.8-(i%2)*1.1,y:16.8+Math.floor(i/2)*1.45});
  const targets=s.models!.slice(10);
  const lead=targets[0];
  lead.position={x:25,y:20};
  targets.slice(1).forEach((m,i)=>m.position={x:25+Math.floor(i/5)*1.15,y:21.45+(i%5)*1.2});
  const area=rect(24,20.8,5.5,10);
  const terrain={...lightFeature,polygon:rect(26.8,29.4,.45,.45),height:1.25};
  const clear={...plain,terrainAreas:[area],terrain:[terrain]};
  const visible=(model:typeof a1)=>!!sightGeometry(s.layout,s.models!,model,model.id)?.rayToModel(lead);
  s.layout=mode==='оба видят'?clear:{...clear,terrain:[terrain,
    {...lightFeature,polygon:rect(19.5,17.6,.35,.45),height:1.85},
  ]};
  expect(visible(a1)).toBe(true);
  expect(visible(a2)).toBe(true);
  expect(terrainCoverForAttack(s,a1,targets)).toBe(mode!=='оба видят');
  expect(terrainCoverForAttack(s,a2,targets)).toBe(false);
  const reverse=mode==='смешанный в обратном порядке', first=reverse?a2:a1, second=reverse?a1:a2;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,{...auditShotW(rifleIndex,lead.id,first.id),additionalWeapons:[{attacker:second.id,weapon:rifleIndex}]});
    await confirmAuditShotD(b);
    await expect.poll(()=>!!live.current().snapshot.attackRollWindow||!!live.current().snapshot.lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const pools=live.current().snapshot.lastShot!.dicePools!;
    expect(pools.every(p=>p.weapon.toLowerCase()==='lasgun')).toBe(true);
    const detail=pools.map(p=>({hit:p.hit.threshold,attacks:p.attackCounts,rolls:p.hit.rolls.length}));
    const observed=detail.slice().sort((a,b)=>a.hit!-b.hit!);
    console.log('COVER43',JSON.stringify({mode,observed}));
    expect(observed).toEqual(mode==='оба видят'?[{hit:4,attacks:[2,2],rolls:4}]:[
      {hit:4,attacks:[2],rolls:2},{hit:5,attacks:[2],rolls:2}]);
    for(const p of [a,b]){
      await expect(p.getByRole('dialog',{name:'Результат атаки'})).toBeVisible();
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      expect((await replay.json()).events.at(-1).after.lastShot.dicePools.map((d:any)=>d.hit.threshold)).toEqual(detail.map(d=>d.hit));
    }
  });
});

for(const [mode,contested,shock] of [['одна модель держит обе',false,false],['разные исходы: победа и ничья',true,false],
  ['Battle-shock снимает OC сразу с обеих',true,true]] as const)
test('БАЗА-44 [14.02 FAQ] '+mode,async({browser,baseURL})=>{
  const [lictor,pyro]=await enrichGdcRoster([
    profile('Lictor',['TYRANIDS','INFANTRY'],{footprint:{shape:'round',diameter:50},weapons:[{...blade,name:'Lictor claws and talons'}]}),
    profile('Pyrovores',['TYRANIDS','INFANTRY'],{footprint:{shape:'round',diameter:80},weapons:[{...shooter,name:'Flamespurt'},{...blade,name:'Chitin-barbed limbs'}]}),
  ],true);
  expect(lictor.models[0]).toMatchObject({wounds:6,oc:1,leadership:7,movement:8});
  expect(pyro.models[0].oc).toBe(1);
  const area=rect(29,15,8,10), marker={x:27,y:19};
  const layout={...plain,terrainAreas:[area],objectives:[{name:'Площадка двойного OC',area},{name:'Круг двойного OC',marker}]};
  const shift={x:29.25,y:19};
  const s=seed(contested?[lictor,pyro]:[lictor],contested?[pyro,pyro]:[pyro],
    contested?[shock?shift.x:24,35.5,34,24]:[24,45],{layout,round:2,phase:shock?0:1,
      commandBattleShockStep:shock?'2:1:0':undefined,scores:{1:cp(shock?1:0),2:cp(0)}});
  s.models![0].position=shock?shift:{x:29.25,y:26.5};
  if(contested){s.models![1].position!.y=22.5;s.models![2].position!.y=16.5;}
  if(shock)s.models![0].wounds=2;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const snap=()=>live.current().snapshot;
    const state=()=>objectiveControlForState(snap()).map(p=>({oc:p.oc,id:p.controller??null,model:p.contributing.includes('1-0-0-0')}));
    const summary=snap().models![0].id;
    expect(summary).toBe('1-0-0-0');
    const values=(x:number,y:number)=>({1:x,2:y});
    const before=state();
    expect(before.map(v=>v.oc)).toEqual(shock?[values(2,1),values(1,1)]:contested?[values(1,1),values(0,1)]:[values(0,0),values(0,0)]);
    if(shock){
      await expect(a.getByRole('dialog',{name:'Проверка Battle-shock',exact:true})).toBeVisible();
      await liveOK(a,live,{type:'rollBattleShock',id:summary,dice:[3,3]});
      expect(snap().battleShockResults?.at(-1)).toMatchObject({passed:false,dice:[3,3]});
      expect(snap().models![0].battleShocked).toBe(true);
      for(const seat of [a,b])await seat.getByRole('dialog',{name:'Результат Battle-shock',exact:true})
        .getByRole('button',{name:'Продолжить',exact:true}).click();
    }else{
      await liveOK(a,live,{type:'reformUnit',id:summary,moves:[{id:summary,position:shift}]});
      expect(snap().models![0].position).toEqual(shift);
    }
    const after=state();
    expect(after).toEqual(shock?[{oc:values(1,1),id:null,model:false},{oc:values(0,1),id:2,model:false}]:
      contested?[{oc:values(2,1),id:1,model:true},{oc:values(1,1),id:null,model:true}]:
      [{oc:values(1,0),id:1,model:true},{oc:values(1,0),id:1,model:true}]);
    await advanceAuditPhase(a,b,live);
    expect(snap().phase).toBe(shock?1:2);
    expect(snap().objectiveState?.map(x=>x.controller)).toEqual(after.map(x=>x.id));
    expect(snap().objectiveState?.some(x=>x.secured!==undefined)).toBe(false);
    for(const seat of [a,b]){
      const shown=after[1].id ? (after[1].id===(seat===a?1:2)?'Наша':'Врага') : after[1].oc[1]||after[1].oc[2]?'Спорная':'Пустая';
      await expect(seat.getByRole('img',{name:/^Круг двойного OC ·/})).toHaveAttribute('aria-label',new RegExp('По OC: '+shown));
      await expect(seat.getByRole('img',{name:/^Круг двойного OC ·/})).toHaveAttribute('aria-label',
        new RegExp('OC: игрок 1 — '+after[1].oc[1]+', игрок 2 — '+after[1].oc[2]));
      const r=await seat.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(r.ok()).toBe(true);
      const recorded=(await r.json()).events.at(-1).after as Snapshot;
      expect(recorded.objectiveState?.map(x=>x.controller)).toEqual(after.map(v=>v.id));
      expect(objectiveControlForState(recorded).map(x=>x.oc)).toEqual(after.map(v=>v.oc));
    }
    console.log('OC44',JSON.stringify({mode,before,after}));
  });
});

for(const [distance,height,sky] of [[3,2.5,true],[3.05,2.5,true],[3,0,false],[3.05,0,false]] as const)
test('БАЗА-45 [24.16 FAQ] Wayleaper Heavy · '+distance+'″ горизонталь · '+height+'″ высота',async({browser,baseURL})=>{
  const [autarch]=await enrichGdcRoster([profile('Autarch Wayleaper',['AELDARI','INFANTRY','FLY','CHARACTER'],{
    footprint:{shape:'round',diameter:32},
    weapons:[{...shooter,name:'Reaper launcher – Starswarm'},{...shooter,name:'Reaper launcher – Starshot'},
      {...shooter,name:'Star glaive',range:null}],
  })],true);
  expect(autarch.models[0].keywords).toContain('FLY');
  const choice=autarch.models[0].weapons!.findIndex(w=>/reaper launcher.*starswarm/i.test(w.name));
  expect(choice).toBeGreaterThanOrEqual(0);
  const gun=autarch.models[0].weapons![choice];
  expect(gun.keywords.map(x=>x.toLowerCase())).toContain('heavy');
  expect(gun.hit).toBe(3);
  expect(gun.attacks).toBe(2);
  const cadians=await cadians42();
  const platform=rect(22.20,16,4,6);
  const layout=height?{...plain,terrain:[{name:'Открытая площадка',category:'exposed' as const,polygon:platform,height,
    solids:[],platforms:[{polygon:platform,height}]}]}:plain;
  const s=seed([autarch],[cadians],[20,...Array(10).fill(36)],{phase:1,round:2,layout,
    armyFactions:{1:'Asuryani',2:'Astra Militarum'},scores:{1:cp(0),2:cp(0)}});
  s.models!.slice(1).forEach((m,i)=>m.position={x:36+1.3*Math.floor(i/5),y:16.4+1.3*(i%5)});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const id=s.models![0].id, end={x:20+distance,y:19,...(height?{z:height}:{})};
    if(sky){
      await liveOK(a,live,{type:'takeToTheSkies',id,enabled:true});
      expect(read().skyMoves?.['1-0']?.penalty).toBe(2);
    }
    await liveOK(a,live,{type:'reformUnit',id,moves:[{id,position:end}]});
    expect(read().models![0].position).toEqual(end);
    const spent=read().models![0].movementUsed?.distance;
    await advanceAuditPhase(a,b,live);
    expect(read().phase).toBe(2);
    await liveOK(a,live,auditShotW(choice));
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const hit=read().lastShot!.dicePools![0].hit;
    const threshold=distance<=3?2:3;
    console.log('HEAVY45',JSON.stringify({distance,height,sky,spent,threshold:hit.threshold,rolls:hit.rolls}));
    expect(hit.threshold).toBe(threshold);
    expect(hit.rolls).toHaveLength(2);
    expect(hit.successes).toEqual(hit.rolls.map(die=>die>=threshold));
    for(const p of [a,b]){
      await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      const after=(await rr.json()).events.at(-1).after;
      expect(after.models[0].position).toEqual(end);
      expect(after.lastShot.dicePools[0].hit.threshold).toBe(threshold);
    }
  });
});

for(const engaged of [false,true])test('БАЗА-45 [24.16] Hammerhead Railgun · '+(engaged?'связан боем':'вне боя'),async({browser,baseURL})=>{
  const [tank]=await enrichGdcRoster([profile('Hammerhead Gunship',["T’AU EMPIRE",'VEHICLE','FRAME','FLY'],{
    footprint:{shape:'hull',width:135,length:185},
    weapons:[{...shooter,name:'Railgun'},{...shooter,name:'Twin pulse carbine',count:2}],
  })],true);
  const w=tank.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='railgun');
  expect(tank.models[0].weapons![w]).toMatchObject({hit:4,attacks:1});
  expect(tank.models[0].weapons![w].keywords.map(k=>k.toLowerCase())).toContain('heavy');
  const squad=await cadians42();
  const s=seed([tank],[squad,squad],[20,...Array(10).fill(20),...Array(10).fill(39)],{
    phase:2,round:2,armyFactions:{1:"T’au Empire",2:'Astra Militarum'},scores:{1:cp(0),2:cp(0)}});
  const model=s.models![0], near=s.models![1];
  const edge=(model.length+near.length)/50.8;
  s.models!.slice(1,11).forEach((m,i)=>m.position={x:17+1.3*(i%5),y:19-edge-(engaged?1:4)-1.3*Math.floor(i/5)});
  s.models!.slice(11).forEach((m,i)=>m.position={x:39+1.3*Math.floor(i/5),y:16.4+1.3*(i%5)});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    await liveOK(a,live,auditShotW(w,'2-1-0-0'));
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const hit=read().lastShot!.dicePools![0].hit;
    const old=engaged&&process.env.QA_OLD_HEAVY_ENGAGED==='1';
    const expected=engaged?(old?4:5):3;
    console.log('HEAVY45-ENGAGED',JSON.stringify({engaged,actual:hit.threshold,rolls:hit.rolls,original:old}));
    expect(hit.threshold).toBe(expected);
    expect(hit.rolls).toHaveLength(1);
    expect(hit.successes).toEqual(hit.rolls.map(die=>die>=expected));
    for(const p of [a,b]){
      await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      expect((await rr.json()).events.at(-1).after.lastShot.dicePools[0].hit.threshold).toBe(expected);
    }
  });
});

const skyWayleaper46=async()=>{
  const [card]=await enrichGdcRoster([profile('Autarch Wayleaper',['AELDARI','INFANTRY','FLY','CHARACTER'],{
    footprint:{shape:'round',diameter:32},weapons:[{...shooter,name:'Shuriken pistol'},{...blade,name:'Star glaive'}],
  })],true);
  expect(card.models[0].keywords).toContain('FLY');
  expect(card.models[0].movement).toBe(14);
  expect(card.models[0].rules?.some(r=>/^Hover\b/i.test(r))??false).toBe(false);
  return card;
};
for(const mode of ['через стену','без полёта','отменён до D6'] as const)
test('БАЗА-46 [21.03 FAQ] Wayleaper Advance · '+mode,async({browser,baseURL})=>{
  const ship=await skyWayleaper46(), fly=mode==='через стену';
  const beforeX=16;
  const state=seed([ship],[auditLictor()],[beforeX,48],{phase:1,round:2,
    layout:fly?wall17(8):plain,armyFactions:{1:'Asuryani',2:'Tyranids'},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const id='1-0-0-0', take={type:'takeToTheSkies',id,enabled:true};
    const token=a.locator('[data-board-model="'+id+'"]');
    const takeButton=a.getByRole('button',{name:'Take to the Skies · −2″',exact:true});
    const cancel=a.getByRole('button',{name:'Отменить Take to the Skies',exact:true});
    await liveBlocked(b,live,take,/до начала движения|не свой/i);
    await token.click();
    if(mode!=='без полёта'){
      await takeButton.click();
      await expect.poll(()=>read().skyMoves?.['1-0']?.penalty).toBe(2);
      if(!fly){
        if(!await cancel.isVisible())await token.click();
        await cancel.click();
        await expect.poll(()=>read().skyMoves?.['1-0']).toBeUndefined();
      }
    }
    const advance=a.getByRole('button',{name:'Advance · D6',exact:true});
    if(!await advance.isVisible())await token.click();
    await advance.click();
    await expect.poll(()=>read().advances?.['1-0']?.roll).toBeGreaterThanOrEqual(1);
    const roll=read().advances!['1-0'].roll, budget=14+roll-(fly?2:0);
    expect(roll).toBeLessThanOrEqual(6);
    expect(read().diceStats?.[1]?.d6?.count).toBe(1);
    await liveBlocked(a,live,{...take,enabled:!fly},/до начала движения или броска/i);
    expect(read().skyMoves?.['1-0']?.penalty).toBe(fly?2:undefined);
    const move=(add:number)=>({type:'reformUnit',id,moves:[{id,position:{x:beforeX+budget+add,y:19}}]});
    await liveBlocked(a,live,move(.05),/лимит|дистанц|движен/i);
    await liveOK(a,live,move(0));
    expect(read().models![0].position!.x).toBe(beforeX+budget);
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+id+'"]')).toBeVisible();
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      const events=(await rr.json()).events;
      const after=events.at(-1).after;
      expect(after.models[0].position.x).toBe(beforeX+budget);
      expect(after.advances['1-0'].roll).toBe(roll);
      if(fly)expect(events.findIndex((e:{label:string})=>e.label.includes('Take to the Skies'))).toBeLessThan(
        events.findIndex((e:{label:string})=>e.label.includes('Advance ·')));
    }
    console.log('SKY46',JSON.stringify({mode,base:14,roll,budget,blocked:budget+.05}));
  });
});

test('БАЗА-46 [21.03 FAQ] Wayleaper не включает полёт после Charge D6',async({browser,baseURL})=>{
  const ship=await skyWayleaper46();
  const state=seed([ship],[auditLictor()],[20,23.5],{phase:3,round:2,
    armyFactions:{1:'Asuryani',2:'Tyranids'},scores:{1:cp(0),2:cp(0)}});
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const id='1-0-0-0';
    await liveOK(a,live,{type:'rollCharge',id});
    expect(read().charges?.['1-0']?.dice).toHaveLength(2);
    await liveBlocked(a,live,{type:'takeToTheSkies',id,enabled:true},/до начала движения или броска/i);
    expect(read().skyMoves?.['1-0']).toBeUndefined();
    expect(read().models![0].position?.x).toBe(20);
    console.log('SKY46-CHARGE',JSON.stringify({dice:read().charges!['1-0'].dice,late:false}));
  });
});

async function evidence47(a:Page,b:Page,live:Awaited<ReturnType<typeof connect>>,threshold:number,successes:boolean[]) {
  for (const p of [a,b]) {
    await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
    const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(replay.ok()).toBe(true);
    const hit=(await replay.json()).events.at(-1).after.lastShot.dicePools[0].hit;
    expect(hit.threshold).toBe(threshold);
    expect(hit.successes).toEqual(successes);
  }
}
for(const [surge,teeming] of [[true,true],[false,true],[true,false]] as const)
test('FAQ-47 [05.01] Ripper Swarms '+JSON.stringify({surge,teeming}),async({browser,baseURL})=>{
  test.skip(process.env.QA_CORE47_DICE!=='1','Изолированный контроль граней 5/6');
  const [ripper,gaunts]=await enrichGdcRoster([profile('Ripper Swarms',['TYRANIDS','SWARM'],{
    weapons:[{...blade,name:'Chitinous claws and teeth',attacks:6,hit:5,strength:2,keywords:['Sustained Hits 1']}]
  }),profile('Termagants',['TYRANIDS','INFANTRY','ENDLESS MULTITUDE'],{count:10,weapons:[{...blade,name:'Chitinous claws and teeth'}]})],true);
  const weapon=ripper.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='chitinous claws and teeth');
  expect(ripper.models[0].weapons![weapon]).toMatchObject({hit:5,attacks:6,strength:2});
  expect(gaunts.models[0].keywords).toContain('ENDLESS MULTITUDE');
  const s=seed([ripper],[gaunts],[20,...Array(10).fill(21.75)],{
    phase:4,round:2,fightMovement:{...fightSteps,phase:'2:1:4'},scores:{1:cp(surge?2:0),2:cp(teeming?1:0)},
    charges:{'1-0':{phase:'2:1:3',dice:[3,3],successful:true,moved:true,target:'2-0'}},
    armyFactions:{1:'Tyranids',2:'Tyranids'},rosterDetachments:{1:['Invasion Fleet'],2:['Unending Swarm']},
  });
  s.models!.slice(1).forEach((m,i)=>m.position={x:21.75+1.3*Math.floor(i/5),y:19+1.3*((i%5)-2)});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    if(surge){
      const command=a.getByRole('button',{name:'Adrenal Surge · 2 CP',exact:true});
      await command.click();
      const d=a.getByRole('dialog',{name:'Adrenal Surge · 2 CP',exact:true});
      const choose=d.getByRole('button',{name:'Ripper Swarms · один отряд',exact:true});
      await a.getByRole('dialog',{name:'Adrenal Surge',exact:true}).getByRole('button',{name:'Ripper Swarms',exact:true}).click();
      await choose.click();
      await expect.poll(()=>read().adrenalSurge?.['1-0']).toBe('2:1:4');
      expect(read().scores?.[1]?.cp).toBe(0);
    }
    await liveOK(a,live,{...auditShotW(weapon,'2-0-0-2'),mode:'melee'});
    if(teeming){
      await b.getByRole('button',{name:'Teeming Masses · Termagants · 1 CP',exact:true}).click();
      await expect.poll(()=>read().scores?.[2]?.cp).toBe(0);
    }
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const p=read().lastShot!.dicePools![0];
    expect(p.hit.rolls.filter(d=>d===5)).toHaveLength(3);
    expect(p.hit.rolls.filter(d=>d===6)).toHaveLength(3);
    const success=p.hit.rolls.map(d=>d===6||surge||!teeming);
    expect(p.hit.threshold).toBe(teeming?6:5);
    expect(p.hit.successes).toEqual(success);
    expect(p.extraHits).toBe(surge?6:3);
    await evidence47(a,b,live,teeming?6:5,success);
    console.log('CORE47-RIPPER',JSON.stringify({surge,teeming,threshold:p.hit.threshold,rolls:p.hit.rolls,success,extra:p.extraHits}));
  });
});
for(const [snap,marked] of [[false,true],[false,false],[true,true]] as const)
test('FAQ-47 [05.01,15.09] Chaos Lord '+JSON.stringify({snap,marked}),async({browser,baseURL})=>{
  test.skip(process.env.QA_CORE47_DICE!=='1','Изолированный контроль граней 5/6');
  const [lord,target]=await enrichGdcRoster([{
    ...profile('Chaos Lord in Terminator Armour',['HERETIC ASTARTES','INFANTRY','CHARACTER','TERMINATOR'],{
      weapons:[{...shooter,name:'Combi-bolter',attacks:2,hit:2,range:24,keywords:['Rapid Fire 2']},{...blade,name:'Exalted weapon'}]
    }),enhancements:marked?['Mark of the Soul Forges']:undefined,
  },profile('Carnifex',['TYRANIDS','MONSTER'])],true);
  const weapon=lord.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='combi-bolter');
  expect(lord.models[0].weapons![weapon]).toMatchObject({hit:2,attacks:2,range:24});
  if(marked)expect(lord.enhancements).toContain('Mark of the Soul Forges');
  const s=seed([lord],[target],[20,29],{phase:snap?1:2,active:snap?2:1,round:2,
    ...(snap?{pending:{type:'transition' as const,approvals:[],reaction:1 as const}}:{}),
    scores:{1:cp(snap?1:0),2:cp(0)},armyFactions:{1:'Heretic Astartes',2:'Tyranids'},rosterDetachments:{1:['Cult of the Arkifane']},
  });
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    if(snap){
      const collapse=a.getByRole('dialog').getByRole('button',{name:'Свернуть',exact:true});
      if(await collapse.isVisible())await collapse.click();
      await a.locator('[data-board-model="1-0-0-0"]').click();
      await a.getByRole('button',{name:'Fire Overwatch',exact:true}).click();
      await a.getByLabel('Целевой отряд').selectOption('2-0-0-0');
      await a.getByRole('button',{name:/^Предложить Fire Overwatch/}).click();
    }else await liveOK(a,live,auditShotW(weapon));
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const p=read().lastShot!.dicePools![0];
    expect(p.hit.rolls).toHaveLength(4);
    expect(p.hit.rolls.filter(d=>d===5)).toHaveLength(2);
    expect(p.hit.rolls.filter(d=>d===6)).toHaveLength(2);
    const successful=p.hit.rolls.map(d=>!snap||d===6);
    expect(p.hit.threshold).toBe(snap?6:2);
    expect(p.hit.successes).toEqual(successful);
    if(!snap)expect(p.hit.critical).toBe(marked?5:6);
    else expect(p.hit.critical).toBeUndefined();
    expect(read().scores?.[1]?.cp).toBe(0);
    await evidence47(a,b,live,snap?6:2,successful);
    console.log('CORE47-SNAP',JSON.stringify({snap,marked,threshold:p.hit.threshold,hit:p.hit,successful}));
  });
});

for(const variant of ['дистанция 6″','обычный лимит 3″','цель на 3,05″'] as const)
test('БАЗА-48 [12.08 FAQ] Incessant Violence · '+variant,async({browser,baseURL})=>{
  const tag=['EMPEROR’S CHILDREN','INFANTRY'];
  const soldier=(name:string,count:number,gear:string[])=>profile(name,tag,{
    count,footprint:{shape:'round',diameter:32},weapons:gear.map(name=>({...blade,name})),
  }).models[0];
  const [own,foe]=await enrichGdcRoster([
    {name:'Tormentors',models:[soldier('Obsessionist',1,['Bolt pistol','Power sword']),soldier('Tormentor',4,['Boltgun','Close combat weapon'])]},
    profile('Lictor',['TYRANIDS','INFANTRY'],{footprint:{shape:'round',diameter:50},weapons:[{...blade,name:'Lictor claws and talons'}]})
  ],true);
  expect(own.models.map(m=>m.count)).toEqual([1,4]);
  const card=variant!=='обычный лимит 3″',outside=variant==='цель на 3,05″';
  const s=seed([own],[foe],[20,16.77,17,17,17,26],{
    phase:4,round:2,fightMovement:{...fightSteps,phase:'2:1:4',initialEngagement:['1-0']},
    fighting:{phase:'2:1:4',eligible:['1-0'],used:['1-0']},scores:{1:cp(card?1:0),2:cp(0)},
    rosterDetachments:{1:['Peerless Bladesmen']},armyFactions:{1:'Emperor’s Children',2:'Tyranids'},
  });
  const [front,rear,...others]=s.models!;
  const enemy=others.pop()!;
  for(const m of others){m.wounds=0;m.position=null;}
  const gap=outside?3.05:3;
  enemy.position!.x-=baseDistance(front,enemy)-gap;
  expect(baseDistance(front,enemy)).toBeCloseTo(gap,7);
  expect(inMeleeRange(front,[enemy])).toBe(false);
  const pos=(dist:number)=>({x:rear.position!.x+Math.sqrt(dist**2-1.65**2),y:20.65});
  const end={x:enemy.position!.x-2.25,y:19};
  expect(inMeleeRange({...front,position:end},[enemy])).toBe(true);
  expect(inMeleeRange({...rear,position:pos(6)},[enemy])).toBe(true);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const rule='Incessant Violence';
    const apply={type:'useRosterStratagem',rule,units:['1-0']};
    if(card){
      await a.getByRole('button',{name:rule,exact:true}).click();
      const menu=a.getByRole('dialog',{name:rule,exact:true});
      await menu.getByRole('button',{name:'Tormentors',exact:true}).click();
      await menu.getByRole('button',{name:'Tormentors · 1 CP',exact:true}).click();
      await expect.poll(()=>read().scores?.[1]?.cp).toBe(0);
    }else await liveBlocked(a,live,apply,/Incessant Violence|CP/);
    const move=(dist:number,fp=end)=>({type:'reformUnit',id:front.id,fightMove:'consolidate',pileInTargets:['2-0'],
      moves:[{id:front.id,position:fp},{id:rear.id,position:pos(dist)}]});
    if(outside){
      await liveBlocked(a,live,move(6),/доступную точку|допустимые цели|консолидац/i);
      expect(read().fightMovement?.consolidate.moved).toEqual([]);
    }else if(!card){
      await liveBlocked(a,live,move(6),/3|лимит|движен/i);
      await liveOK(a,live,{...move(3),moves:[{id:front.id,position:end},
        {id:rear.id,position:{x:rear.position!.x+Math.sqrt(9-.5**2),y:19.5}}]});
    }else{
      await liveBlocked(a,live,move(6.05),/6|лимит|движен/i);
      await liveOK(a,live,move(6));
      expect(read().models?.find(m=>m.id===rear.id)?.position).toMatchObject(pos(6));
    }
    if(!outside){
      expect(read().fightMovement?.consolidate.moved).toContain('1-0');
      for(const p of [a,b]){
        const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
        expect(rr.ok()).toBe(true);
        const after=(await rr.json()).events.at(-1).after;
        expect(after.models.find((m:{id:string})=>m.id===front.id).position).toMatchObject(end);
      }
      await liveOK(a,live,{type:'passFightMovement',step:'consolidate'});
      await liveOK(b,live,{type:'passFightMovement',step:'consolidate'});
      const weapon=foe.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='lictor claws and talons');
      await liveOK(b,live,{type:'proposeShot',attacker:enemy.id,target:front.id,weapon,mode:'melee'});
      await confirmAuditShotD(a);
      await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
      await finishAllocationsU(a,b,live);
      expect(read().fighting?.used).toContain('2-0');
    }
    console.log('CORE48',JSON.stringify({variant,gap,rear:read().models?.find(m=>m.id===rear.id)?.position,used:read().fighting?.used}));
  });
});

for(const variant of ['верхний первым','нижний первым','контакт подставок'] as const)
test('БАЗА-49 [12.08 Errata] Ongoing Consolidation · '+variant,async({browser,baseURL})=>{
  const [ripper,lictor]=await enrichGdcRoster([
    profile('Ripper Swarms',['TYRANIDS','SWARM','HARVESTER'],{footprint:{shape:'round',diameter:40},
      weapons:[{...blade,name:'Chitinous claws and teeth'}]}),
    profile('Lictor',['TYRANIDS','INFANTRY'],{footprint:{shape:'round',diameter:50},
      weapons:[{...blade,name:'Lictor claws and talons'}]}),
  ],true);
  const atk=ripper.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='chitinous claws and teeth');
  expect(ripper.models[0].weapons![atk]).toMatchObject({hit:5,strength:2,attacks:6});
  const s=seed([ripper,ripper,ripper],[lictor],[29.53,29,29,25.9],{phase:4,round:2,
    fighting:{phase:'2:1:4',eligible:['1-0','2-0'],used:['1-0','2-0']},
    fightMovement:{...fightSteps,phase:'2:1:4',initialEngagement:['1-0','2-0']},
    armyFactions:{1:'Tyranids',2:'Tyranids'},scores:{1:cp(0),2:cp(0)},
  });
  const [old,top,bottom,foe]=s.models!;
  top.position!.y=21.6; bottom.position!.y=16.4;
  if(variant==='контакт подставок')old.position!.x-=baseDistance(old,foe);
  expect(inMeleeRange(foe,[old])).toBe(true);
  expect(inMeleeRange(foe,[top,bottom])).toBe(false);
  const consolidate=(x:number,y:number)=>({type:'reformUnit',fightMove:'consolidate',
    id:foe.id,pileInTargets:['1-0'],moves:[{id:foe.id,position:{x,y}}]});
  const attack=(id:string)=>({type:'proposeShot',mode:'melee',attacker:id,target:foe.id,weapon:atk});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const token=(id:string)=>read().models!.find(m=>m.id===id)!;
    await liveBlocked(a,live,attack(top.id),/сначала|движен|очередь|консолидац/i);
    await liveOK(a,live,{type:'passFightMovement',step:'consolidate'});
    if(variant==='контакт подставок'){
      expect(baseDistance(token(old.id),token(foe.id))).toBeCloseTo(0,7);
      await liveBlocked(b,live,consolidate(25.9,19.75),/контакте подставок/i);
      expect(token(foe.id).position).toEqual(foe.position);
      console.log('CORE49',JSON.stringify({variant,unchanged:token(foe.id).position}));
      return;
    }
    await liveBlocked(b,live,consolidate(25.9,21.7),/сохранить|приблизиться|зоны боя|ближайшей/i);
    await liveOK(b,live,consolidate(27.65,19));
    for(const m of [old,top,bottom])expect(inMeleeRange(token(foe.id),[token(m.id)])).toBe(true);
    await liveOK(b,live,{type:'passFightMovement',step:'consolidate'});
    await liveBlocked(a,live,attack(old.id),/уже|очередь|выберите|отряд/i);
    await liveBlocked(a,live,{type:'passFight'},/Пас в бою недоступен/i);
    const order=variant==='верхний первым'?[top,bottom]:[bottom,top];
    for(const [i,m] of order.entries()){
      await liveOK(a,live,{type:'reformUnit',fightMove:'overrun',id:m.id,pileInTargets:['2-0'],
        moves:[{id:m.id,position:{x:28.75,y:m.position!.y<19?17.35:20.65}}]});
      await liveOK(a,live,attack(m.id));
      await confirmAuditShotD(b);
      await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
      await finishAllocationsU(a,b,live,i+1);
      expect(read().fighting?.used).toEqual(['1-0','2-0',...order.slice(0,i+1).map(m=>m.id.slice(0,3))]);
      for(const p of [a,b]){
        await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
        const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
        expect(replay.ok()).toBe(true);
        expect((await replay.json()).events.at(-1).after.fighting.used).toEqual(read().fighting?.used);
      }
      await clearAttackResults(a,b);
      await liveBlocked(a,live,attack(m.id),/уже|очередь|доступ|нет/i);
    }
    console.log('CORE49',JSON.stringify({variant,used:read().fighting?.used,hp:token(foe.id).wounds}));
  });
});

for(const [gap,reroll,points] of [[12,'rapid',1],[12,'base',1],[12.05,'base',1],[12,'none',0]] as const)
test('FAQ-50 [24.30] Frag bombard '+JSON.stringify({gap,reroll,points}),async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const imported=async(name:string,weapon:string,model=name)=>(await prepareRoster({armyData:{card:{name,models:{models:{
    bearer:{name:model,number:1,weapons:[{name:weapon,number:1}]},
  }}}}}))[0];
  const [source,target]=await Promise.all([imported('Knight Destrier','Frag bombard'),imported('Carnifexes','Carnifex scything talons','Carnifex')]);
  expect(source.models[0].weapons![0]).toMatchObject({name:'Frag bombard',attacks:'D6+3',range:24,
    keywords:expect.arrayContaining(['Rapid Fire D6+3','Blast','Assault'])});
  const s=seed([source],[target],[18,34],{phase:2,round:2,
    armyFactions:{1:'Imperial Knights',2:'Tyranids'},scores:{1:cp(points),2:cp(0)}});
  const [actor,foe]=s.models!;
  expect(s.models).toHaveLength(2);
  let lo=19, hi=50;
  for(let i=0;i<52;i++){
    const x=(lo+hi)/2;
    foe.position!.x=x;
    if(baseDistance(actor,foe)<gap)lo=x;else hi=x;
  }
  expect(baseDistance(actor,foe)).toBeCloseTo(gap,7);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const seen:number[]=[];
    await liveOK(a,live,{...auditShotW(0),commandReroll:true});
    await confirmAuditShotD(b);
    await expect.poll(()=>read().attackRollWindow?.stage??(read().lastShot?'done':null)).toBe(points?'attacks':'done');
    if(points){
      const select=a.getByLabel('Куб для переброса');
      const keep=a.getByRole('button',{name:'Оставить этот бросок',exact:true});
      const pay=a.getByRole('button',{name:/^Перебросить один куб · 1 CP/});
      const choice=async()=>{
        const window=read().attackRollWindow!;
        expect(window).toMatchObject({stage:'attacks',weapon:'Frag bombard',owner:1});
        expect(window.rerollDice).toHaveLength(1);
        await expect(select.locator('option')).toHaveCount(1);
        const die=window.rerollDice![0].value;
        await expect(select.locator('option')).toContainText(' · '+die);
        seen.push(die);
        return live.current().version;
      };
      const first=await choice();
      if(reroll==='rapid'){
        await keep.click();
        await expect.poll(()=>live.current().version).toBeGreaterThan(first);
        await choice();
      }
      await pay.click();
      await expect.poll(()=>read().scores?.[1]?.cp).toBe(0);
    }
    await expect.poll(()=>read().lastShot?.sequence).toBe(1);
    const pool=read().lastShot!.dicePools![0];
    const near=gap===12;
    expect(pool.attackDice).toHaveLength(near?2:1);
    const original=pool.attackDice.map(d=>d.rolls[0]);
    expect(original.slice(0,seen.length)).toEqual(seen);
    const rerolled=pool.attackDice.map(d=>d.rerolls.map(r=>r.source));
    expect(rerolled).toEqual(near?[reroll==='base'?['Command Re-roll']:[],reroll==='rapid'?['Command Re-roll']:[]]
      :[['Command Re-roll']]);
    const expected=pool.attackDice.reduce((total,d)=>total+(d.rerolls[0]?.value??d.rolls[0])+3,0);
    expect(pool.attackCounts).toEqual([expected]);
    expect(pool.hit.rolls).toHaveLength(expected);
    for(const p of [a,b]){
      await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      const match=(await rr.json()).events.at(-1).after.lastShot.dicePools[0];
      expect(match.attackDice).toEqual(pool.attackDice);
      expect(match.hit.rolls).toHaveLength(expected);
    }
    console.log('CORE50-RAPID',JSON.stringify({gap,reroll,spend:points,attackDice:pool.attackDice,expected,actual:pool.hit.rolls.length}));
  });
});
for(const [deck,upgrade,gap] of [[false,true,12],[false,false,12],[false,true,12.05],[true,true,12],[true,false,12]] as const)
test('FAQ-51 [24.14] Flash Gitz · '+JSON.stringify({deck,upgrade,gap}),async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const imported=async(name:string,models:Record<string,ReturnType<typeof row>>)=>(await prepareRoster({armyData:{card:{name,models:{models}}}}))[0];
  const [raw,truck,target]=await Promise.all([
    imported('Flash Gitz',{boss:row('Kaptin',1,'Snazzgun','Choppa'),gitz:row('Flash Git',4,'Snazzgun','Choppa')}),
    imported('Trukk',{trukk:row('Trukk',1,'Rokkit Launcha','Spiked wheels')}),
    imported('Carnifexes',{carnifex:row('Carnifex',1,'Carnifex scything talons')}),
  ]);
  const gitz={...raw,enhancements:upgrade?['Supa-snazz Dakka (Upgrade)']:undefined};
  const onBoardTruck={...truck,models:truck.models.map(m=>({...m,unresolvedWeapons:undefined,
    footprint:{shape:'hull' as const,width:70,length:120}}))};
  const weapon=gitz.models[0].weapons!.findIndex(w=>w.name==='Snazzgun – Dakka');
  expect(gitz.models[0].weapons![weapon]).toMatchObject({range:24,attacks:3,keywords:expect.arrayContaining(['SUSTAINED HITS 1'])});
  const ours=deck?[onBoardTruck,gitz]:[gitz];
  const s=seed(ours,[target],deck?[18,20,21,22,23,24,35]:[18,17,17,15.5,15.5,35],{
    phase:2,round:2,scores:{1:cp(0),2:cp(0)},armyFactions:{1:'Orks',2:'Tyranids'},rosterDetachments:{1:['Wreckas']},
    ...(deck?{setup:{sideWinner:1 as const,defender:1 as const,ready:[1,2] as Seat[],formations:{
      1:{reserves:[],passengers:[{unit:1,transport:'1-0-0-0'}]},2:{reserves:[],passengers:[]},
    }}}:{}),
  });
  const actor=s.models![0],foe=s.models!.at(-1)!;
  if(deck)s.models!.slice(1,-1).forEach(m=>m.position=null);
  else s.models!.slice(1,-1).forEach((m,i)=>m.position={x:i<2?16.4:14.7,y:19+(i%2===0?1.2:-1.2)});
  let lo=20,hi=48;
  for(let i=0;i<48;i++){
    foe.position!.x=(lo+hi)/2;
    if(baseDistance(actor,foe)<gap)lo=foe.position!.x;else hi=foe.position!.x;
  }
  expect(baseDistance(actor,foe)).toBeCloseTo(gap,6);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const passenger=deck?s.models![1].id:undefined;
    await liveOK(a,live,{...auditShotW(weapon,foe.id,actor.id),...(passenger?{passenger}:{})});
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const pool=read().lastShot!.dicePools![0];
    const expected=!deck&&upgrade&&gap===12?4:3;
    console.log('CORE51-FIRING-DECK',JSON.stringify({deck,upgrade,gap,name:pool.weapon,attacks:pool.hit.rolls.length,expected,
      abilities:read().lastShot!.declarations?.[0]}));
    expect(pool.hit.rolls).toHaveLength(expected);
    expect(pool.extraHits).toBe(pool.hit.rolls.filter(d=>d===6).length);
    expect(read().lastShot!.declarations?.[0]?.passenger).toBe(passenger);
    for(const page of [a,b]){
      await expect(page.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      const rr=await page.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      expect((await rr.json()).events.at(-1).after.lastShot.dicePools[0].hit.rolls).toHaveLength(expected);
    }
  });
});

for (const kind of ['infantry','monster','vehicle'] as const)
test('FAQ-53 [24.03] Venomcrest Spit · '+kind,async({browser,baseURL})=>{
  test.skip(process.env.QA_CORE53_DICE!=='1','Изолированный контроль граней D6');
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const importOne=async(name:string,model:string,weapons:string[])=>(await prepareRoster({armyData:{card:{
    name,models:{models:{bearer:{name:model,number:1,weapons:weapons.map(name=>({name,number:1}))}}},
  }}}))[0];
  const [source,target]=await Promise.all([
    importOne('Stonesinger','Stonesinger',['Drakesteed Fangs and Talons','Song of Waning','Solar Carbine','Stone Stave','Venomcrest Spit']),
    kind==='infantry'?cadians42():kind==='monster'
      ?importOne('Carnifexes','Carnifex',['Carnifex scything talons'])
      :importOne('Hammerhead Gunship','Hammerhead Gunship',['Railgun','Accelerator burst cannon']),
  ]);
  const w=source.models[0].weapons!.findIndex(x=>x.name==='Venomcrest Spit');
  expect(source.models[0].weapons![w]).toMatchObject({range:12,attacks:3,strength:3,ap:-2,damage:2});
  expect(source.models[0].weapons![w].keywords.map(k=>k.toLowerCase())).toEqual(
    expect.arrayContaining(['torrent','blast 1','anti-non-monster/vehicle 3+']));
  const words=target.models[0].keywords!.map(k=>k.toUpperCase());
  kind==='infantry'?expect(words).not.toEqual(expect.arrayContaining(['MONSTER'])):expect(words).toContain(kind.toUpperCase());
  if(kind==='infantry')expect(words).not.toContain('VEHICLE');
  expect(target.models[0].toughness).toBe(kind==='infantry'?3:kind==='monster'?9:10);
  const s=seed([source],[target],[18,...Array(kind==='infantry'?10:1).fill(29)],{
    phase:2,round:2,armyFactions:{1:'Asuryani',2:kind==='infantry'?'Astra Militarum':kind==='monster'?'Tyranids':'T’au Empire'},scores:{1:cp(0),2:cp(0)},
  });
  expect(s.models).toHaveLength(kind==='infantry'?11:2);
  s.models!.slice(1).forEach((m,i)=>m.position={x:29+1.1*Math.floor(i/5),y:19+1.1*(i%5-2)});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    await liveOK(a,live,auditShotW(w,s.models![1].id,s.models![0].id));
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const pool=read().lastShot!.dicePools![0];
    const pass=kind==='infantry'?3:6;
    expect(pool.attackCounts).toEqual([kind==='infantry'?5:3]);
    expect(pool.hit.rolls).toHaveLength(0);
    expect(pool.wound.threshold).toBe(kind==='infantry'?4:6);
    expect(pool.wound.critical).toBe(pass);
    for(const face of [3,4,6,...(kind==='infantry'?[2]:[])])expect(pool.wound.rolls).toContain(face);
    expect(pool.wound.successes).toEqual(pool.wound.rolls.map(d=>d>=pass));
    for(const p of [a,b]){
      await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      const response=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(response.ok()).toBe(true);
      const replay=(await response.json()).events.at(-1).after;
      expect(replay.lastShot.dicePools[0].wound).toEqual(pool.wound);
      expect(replay.models.map((m:{wounds:number})=>m.wounds)).toEqual(read().models!.map(m=>m.wounds));
    }
    console.log('CORE53-ANTI',JSON.stringify({kind,words,t:target.models[0].toughness,attackCounts:pool.attackCounts,wound:pool.wound}));
  });
});

for(const mode of ['nonbearer','bearer','pass','standard','wounded-leader'] as const)
test('FAQ-54 [24.15; 06.02; 06.03] Cadian Plasma gun · '+mode,async({browser,baseURL})=>{
  test.skip(!process.env.QA_CORE54_FACE,'Запускать отдельно с контролем обычного D6');
  const fail=mode==='nonbearer'||mode==='bearer'||mode==='wounded-leader';
  const face=mode==='pass'?3:mode==='bearer'?1:2;
  expect(Number(process.env.QA_CORE54_FACE)).toBe(face);
  const cold=mode==='standard', withLeader=mode==='wounded-leader';
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const model=(name:string,number:number,weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const importUnit=async (name:string,models:Record<string,ReturnType<typeof model>>)=>
    (await prepareRoster({armyData:{card:{name,models:{models}}}}))[0];
  const [cad,tank,psy]=await Promise.all([
    importUnit('Cadian Shock Troops',{
      sergeant:model('Shock Trooper Sergeant',1,['Laspistol','Chainsword']),
      lasguns:model('Shock Trooper',8,['Lasgun','Close combat weapon']),
      plasma:model('Shock Trooper',1,['Plasma gun','Close combat weapon']),
    }),
    importUnit('Hammerhead Gunship',{tank:model('Hammerhead Gunship',1,['Railgun','Accelerator burst cannon'])}),
    importUnit('Primaris Psyker',{leader:model('Primaris Psyker',1,['Laspistol','Psychic Maelstrom','Force weapon'])}),
  ]);
  expect(cad.models.reduce((sum,m)=>sum+m.count,0)).toBe(10);
  const bearer=cad.models.find(m=>m.weapons?.some(w=>w.name==='Plasma gun – Supercharge'))!;
  expect(bearer.count).toBe(1);
  expect(bearer.unresolvedWeapons??[]).toHaveLength(0);
  const w=bearer.weapons!.findIndex(w=>w.name==='Plasma gun – '+(cold?'Standard':'Supercharge'));
  expect(bearer.weapons![w]).toMatchObject({range:24,attacks:1,hit:4,strength:cold?7:8,ap:cold?-2:-3,damage:cold?1:2});
  expect(bearer.weapons![w].keywords.map(k=>k.toLowerCase()).includes('hazardous')).toBe(!cold);
  const ally=withLeader?[{...psy,attachedTo:0}]:[];
  const s=seed([cad,...ally],[tank],[...Array(withLeader?11:10).fill(18),34],{phase:2,round:2,
    armyFactions:{1:'Astra Militarum',2:'T’au Empire'},scores:{1:cp(0),2:cp(0)}});
  const troopers=s.models!.filter(m=>m.owner===1);
  troopers.forEach((m,i)=>m.position={x:18+(i%4)*1.25,y:16+Math.floor(i/4)*1.25});
  const shooter=troopers.find(m=>m.id.split('-')[2]===String(cad.models.indexOf(bearer))&&!m.keywords?.some(k=>k.toUpperCase()==='CHARACTER'))!;
  const nonbearer=troopers.find(m=>m.id!==shooter.id&&m.name==='Shock Trooper')!;
  const target=s.models!.find(m=>m.owner===2)!;
  const leader=troopers.find(m=>m.name==='Primaris Psyker');
  if(withLeader){
    expect(leader?.id).toMatch(/^1-0-/);
    expect(leader?.keywords?.map(k=>k.toUpperCase())).toContain('CHARACTER');
    expect(leader?.wounds).toBe(3);
    leader!.wounds=2;
  }
  expect(baseDistance(shooter,target)).toBeGreaterThan(12);
  expect(baseDistance(shooter,target)).toBeLessThan(24);
  const casualty=mode==='bearer'?shooter:nonbearer;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    await liveOK(a,live,auditShotW(w,target.id,shooter.id));
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const shot=read().lastShot!;
    expect(shot.dicePools![0].hit.rolls).toEqual([2]);
    expect(shot.dicePools![0].hits).toBe(0);
    expect((shot.hazardRolls??[]).map(r=>r.roll)).toEqual(cold?[]:[face]);
    for(const p of [a,b]) await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
    await clearAttackResults(a,b);
    const allocation=a.getByRole('dialog',{name:'Hazardous',exact:true});
    if(fail){
      expect(read().floatingDeathDamage).toMatchObject({target:'1-0',wounds:1,rule:'Hazardous'});
      await expect(allocation).toContainText('ран к распределению 1');
      const choose=(id:string)=>({type:'allocateFloatingDeath',id});
      await expect(allocation.getByRole('button',{name:shooter.name+' · '+shooter.id,exact:true})).toBeVisible();
      await expect(allocation.getByRole('button',{name:nonbearer.name+' · '+nonbearer.id,exact:true})).toBeVisible();
      await expect(b.getByText('Другой игрок распределяет раны',{exact:true})).toBeVisible();
      await liveBlocked(b,live,choose(shooter.id),/владелец отряда/i);
      await liveBlocked(a,live,choose(target.id),/допустимую модель/i);
      if(leader){
        await expect(allocation.getByRole('button',{name:leader.name+' · '+leader.id,exact:true})).toHaveCount(0);
        await liveBlocked(a,live,choose(leader.id),/допустимую модель/i);
      }
      await allocation.getByRole('button',{name:casualty.name+' · '+casualty.id,exact:true}).click();
      await expect.poll(()=>read().floatingDeathDamage).toBeUndefined();
    }else{
      expect(read().floatingDeathDamage).toBeUndefined();
      await expect(allocation).toHaveCount(0);
    }
    const expected=s.models!.map(m=>[m.id,m.id===casualty.id&&fail?m.wounds-1:m.wounds]);
    const hp=(state:Snapshot)=>state.models!.map(m=>[m.id,m.wounds]);
    expect(hp(read())).toEqual(expected);
    for(const p of [a,b]){
      const response=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(response.ok()).toBe(true);
      const replay=(await response.json()).events.at(-1).after;
      expect(hp(replay)).toEqual(expected);
      expect(replay.lastShot.hazardRolls??[]).toEqual(shot.hazardRolls??[]);
      expect(replay.floatingDeathDamage).toBeUndefined();
    }
    const original=read().armies?.[1]?.[0]?.models?.[cad.models.indexOf(bearer)];
    expect(original?.weapons?.[w]?.name).toBe(bearer.weapons![w].name);
    if(mode==='nonbearer'||withLeader) expect(read().models!.find(m=>m.id===shooter.id)?.wounds).toBe(1);
    console.log('CORE54-HAZARD',JSON.stringify({mode,face:cold?null:face,hits:shot.dicePools![0].hits,shooter:shooter.id,
      selected:fail?casualty.id:null,leader:leader?.id,hp:hp(read())}));
  });
});

for (const run of ['response-two','failed-one'] as const)
test('FAQ-55 [24.08] Enraged Reserves before Deadly Demise · '+run,async({browser,baseURL})=>{
  const plan=process.env.QA_CORE55_PLAN;
  test.skip(!plan,'Изолированный тестовый сервер с контролируемыми гранями');
  const {writeFileSync}=await import('node:fs');
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const importOne=async(name:string,model:string,weapons:string[])=>(await prepareRoster({armyData:{card:{
    name,models:{models:{bearer:{name:model,number:1,weapons:weapons.map(name=>({name,number:1}))}}},
  }}}))[0];
  const [raw,rival,friend]=await Promise.all([
    importOne('Hive Tyrant','Hive Tyrant',['Monstrous bonesword and lash whip','Heavy venom cannon']),
    importOne('Screamer-Killer','Screamer-Killer',['Scream-Killer talons','Bio-plasmic scream']),
    importOne('Biovores','Biovore',['Spore Mine launcher','Chitin-barbed limbs']),
  ]);
  const tyrant={...raw,enhancements:['Enraged Reserves']};
  const primary=tyrant.models[0].weapons!.findIndex(w=>w.name==='Monstrous bonesword and lash whip');
  const talons=rival.models[0].weapons!.findIndex(w=>/talons/i.test(w.name)&&w.range===null);
  expect(tyrant.models[0].rules).toContain('Deadly Demise D3');
  expect(tyrant.models[0].weapons![primary]).toMatchObject({attacks:6,damage:3});
  expect(rival.models[0].weapons![talons]).toMatchObject({attacks:10,damage:3});
  const s=seed([tyrant,friend,friend],[rival],[20,20,20,24.2],{
    phase:4,active:2,firstPlayer:2,fightMovement:{...fightSteps,phase:'1:2:4'},
    rosterDetachments:{1:['Crusher Stampede']},armyFactions:{1:'Tyranids',2:'Tyranids'},scores:{1:cp(0),2:cp(0)},
  });
  const [hero,ally,far,enemy]=s.models!;
  hero.wounds=1;
  ally.position!.y=13;
  far.position!.y=29;
  expect(inMeleeRange(hero,[hero,enemy])).toBe(true);
  expect(baseDistance(hero,ally)).toBeLessThan(6);
  expect(baseDistance(hero,far)).toBeGreaterThan(6);
  const dice=(phase:string,faces:number[])=>writeFileSync(plan!,JSON.stringify({run,phase,faces}));
  const yes=run==='response-two';
  dice('incoming',[...Array(20).fill(6),1,...Array(9).fill(6),yes?2:1]);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const waitForAttack=async(sequence=1)=>{
      // A UI approval can return before the live connection publishes an optional re-roll window.
      await expect.poll(()=>read().lastShot?.sequence===sequence||!!read().attackRollWindow).toBe(true);
      await finishAllocationsU(a,b,live,sequence);
    };
    const hp=(id:string)=>read().models!.find(m=>m.id===id)!.wounds;
    const attack={type:'proposeShot',mode:'melee',attacker:enemy.id,target:hero.id,weapon:talons};
    const answer={type:'proposeShot',mode:'melee',attacker:hero.id,target:enemy.id,weapon:primary};
    const demise={type:'resolveDeadlyDemise',id:hero.id};
    await liveOK(b,live,attack);
    await confirmAuditShotD(a);
    await waitForAttack();
    expect(hp(hero.id)).toBe(0);
    console.log('CORE55 INCOMING',JSON.stringify({run,events:live.current().events.slice(-4).map(x=>x.label),dice:read().diceStats}));
    expect(live.current().events.at(-1)?.label).toContain('Enraged Reserves · '+hero.id+' · D6: '+(yes?2:1));
    if(yes){
      expect(read().fightOnDeath).toEqual([hero.id]);
      expect(read().fightOnDeathRules?.[hero.id]).toBe('Enraged Reserves');
      expect(read().deadlyDemise).toBeUndefined();
      await clearAttackResults(a,b);
      await liveBlocked(a,live,demise,/Сначала разыграйте Enraged Reserves/i);
      await liveBlocked(b,live,answer,/Enraged Reserves|ответн|игрок|вражеск/i);
      dice('answer',[...Array(12).fill(6),1,...Array(5).fill(6)]);
      await liveOK(a,live,answer);
      await confirmAuditShotD(b);
      await waitForAttack(2);
      expect(read().fightOnDeath).toBeUndefined();
      expect(hp(enemy.id)).toBe(enemy.wounds-3);
    }else{
      expect(read().fightOnDeath).toBeUndefined();
      await clearAttackResults(a,b);
      await liveBlocked(a,live,answer,/Deadly Demise|атак|бой/i);
    }
    expect(read().deadlyDemise).toEqual([hero.id]);
    const unhurt=hp(enemy.id);
    expect(hp(ally.id)).toBe(ally.wounds);
    if(yes) await expect(a.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
    await clearAttackResults(a,b);
    await liveBlocked(b,live,demise,/Deadly Demise/);
    dice('explosion',[6,3,5]); // D6=6, then separate D3=2 for ally and D3=3 for enemy.
    await a.getByLabel('Deadly Demise',{exact:true}).getByRole('button',{name:'Бросить D6',exact:true}).click();
    await expect.poll(()=>read().deadlyDemise).toBeUndefined();
    expect(hp(ally.id)).toBe(ally.wounds-2);
    expect(hp(enemy.id)).toBe(unhurt-3);
    expect(hp(far.id)).toBe(far.wounds);
    expect(read().diceStats?.[1]?.d3).toEqual({count:2,sum:5});
    const labels=live.current().events.map(e=>e.label);
    const exploded=labels.findIndex(x=>x.includes('Deadly Demise')&&x.includes('D6: 6'));
    expect(exploded).toBeGreaterThan(-1);
    await liveBlocked(a,live,demise,/Deadly Demise/);
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+hero.id+'"]')).toHaveCount(0);
      const result=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(result.ok()).toBe(true);
      const events=(await result.json()).events;
      const blast=events.findIndex((e:{label:string})=>e.label.includes('Deadly Demise')&&e.label.includes('D6: 6'));
      expect(blast).toBeGreaterThan(0);
      expect(events[blast-1].after.lastShot.sequence).toBe(yes?2:1);
      expect(events[blast].after.models.map((m:{wounds:number})=>m.wounds)).toEqual(read().models!.map(m=>m.wounds));
    }
    console.log('CORE55 ORDER',JSON.stringify({run,labels,hp:[hp(hero.id),hp(ally.id),hp(far.id),hp(enemy.id)]}));
  });
});

for(const kind of ['bull-critical','ogryn-critical','bull-fnp','bull-normal'] as const)
test('FAQ-56 [24.10,24.12] Broodlord · '+kind,async({browser,baseURL})=>{
  const plan=process.env.QA_CORE55_PLAN;
  test.skip(!plan,'Только отдельный стенд с контролируемыми гранями');
  const {writeFileSync}=await import('node:fs');
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const get=async(name:string,model:string,n:number,weapons:string[],wargear?:string)=>(await prepareRoster({armyData:{card:{
    name,models:{models:{rows:{name:model,number:n,weapons:[...weapons,...(wargear?[wargear]:[])].map(name=>({name,number:n}))}}},
  }}}))[0];
  const bull=kind!=='ogryn-critical', crit=kind!=='bull-normal', fnp=kind==='bull-fnp';
  const [source,target]=await Promise.all([
    get('Broodlord','Broodlord',1,['Broodlord claws and talons']),
    bull?get('Bullgryn Squad','Bullgryn',3,['Grenadier gauntlet','Close combat weapon'],'Brute Shield')
      :get('Ogryn Squad','Ogryn',3,['Ripper gun – Ranged','Ripper gun – Melee']),
  ]);
  expect(source.models[0].weapons![0]).toMatchObject({attacks:5,strength:6,damage:3,range:null});
  expect(target.models[0]).toMatchObject({count:3,toughness:6,wounds:3});
  expect(target.models[0].rules?.join(' ')).toMatch(/Feel No Pain 6\+/i);
  if(bull){expect(target.models[0].rules?.join(' ')).toMatch(/Wall of Muscle/i);expect(target.models[0].invulnerable).toBe(4); }
  expect(target.models[0].unresolvedWeapons??[]).toEqual([]);
  const s=seed([source],[target],[21,23.9,25.9,27.9],{
    phase:4,fightMovement:fightSteps,armyFactions:{1:'Tyranids',2:'Astra Militarum'},scores:{1:cp(0),2:cp(0)},
  });
  expect(inMeleeRange(s.models![0],s.models!)).toBe(true);
  writeFileSync(plan!,JSON.stringify({kind,faces:[6,1,1,1,1,crit?6:5,...(!crit?[1]:[]),fnp?6:1,1,1,1,1]}));
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    await liveOK(a,live,{type:'proposeShot',attacker:s.models![0].id,target:s.models![1].id,weapon:0,mode:'melee'});
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    const result=read().lastShot!,pool=result.dicePools![0];
    const damage=pool.damage[0];
    const losses=read().models!.slice(1).map(m=>m.wounds).sort((x,y)=>x-y);
    console.log('CORE56',JSON.stringify({kind,hit:pool.hit,wound:pool.wound,saves:pool.saves,pool:pool.damage,protection:result.feelNoPainRolls,losses}));
    expect(pool.hit.rolls).toEqual([6,1,1,1,1]);
    expect(pool.wound.rolls).toEqual([crit?6:5]);
    expect(pool.devastatingWounds??0).toBe(crit?1:0);
    expect(pool.saves).toHaveLength(crit?0:1);
    expect(damage).toMatchObject({rolled:bull?2:3,lost:bull?(fnp?1:2):3,...(crit?{mortal:true}:{})});
    expect(result.feelNoPainRolls?.map(x=>[x.rolled,x.threshold])).toEqual(bull?[[fnp?6:1,6],[1,6]]:[[1,6],[1,6],[1,6]]);
    expect(losses).toEqual([bull?(fnp?2:1):0,3,3]);
    for(const seat of [a,b]){
      await expect(seat.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      const rep=await seat.request.get('/api/rooms/'+live.current().code+'/replay');expect(rep.ok()).toBe(true);
      const after=(await rep.json()).events.at(-1).after;
      expect(after.lastShot.dicePools[0].damage).toEqual(pool.damage);
      expect(after.lastShot.feelNoPainRolls).toEqual(result.feelNoPainRolls);
    }
  });
});

for(const mode of ['нейтральная цель и уход','перехват удерживаемой цели','ничья на закреплённой врагом цели'] as const)
test('БАЗА-57 [14.03 FAQ] Gretchin · '+mode,async({browser,baseURL})=>{
  const [grots]=await enrichGdcRoster([profile('Gretchin',['ORKS','INFANTRY'],{count:10,
    footprint:{shape:'round',diameter:25},weapons:[{...shooter,name:'Grot Blasta'},{...blade,name:'Scavenged Shivs'}]})],true);
  expect(grots.models[0]).toMatchObject({count:10,movement:6,wounds:1,oc:1});
  expect(grots.models[0].rules).toContain('Thievin’ Scavengers');
  const free=mode==='нейтральная цель и уход', tie=mode.startsWith('ничья');
  const layout={...plain,objectives:[{name:'Цель орков',marker:{x:25,y:19}}]};
  const s=seed([grots],[grots],[],{layout,round:2,phase:1,armyFactions:{1:'Orks',2:'Orks'},
    objectiveState:[free?{controller:null}:tie?{controller:2,secured:2}:{controller:2}],
    scores:{1:cp(0),2:cp(0)}});
  expect(s.models).toHaveLength(20);
  for(const [i,m] of s.models!.entries()){
    m.position={x:22.6+(i%5)*1.2,y:i<10?12.5+Math.floor(i/5)*1.2:(free?34:22.4)+Math.floor((i-10)/5)*1.2};
  }
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    const ctrl=()=>objectiveControlForState(read())[0];
    const stored=()=>read().objectiveState?.[0];
    const move=async(p:Page,owner:1|2,dy:number)=>{
      const models=read().models!.filter(m=>m.owner===owner);
      const positions=models.map(m=>({id:m.id,position:{x:m.position!.x,y:m.position!.y+dy}}));
      await liveOK(p,live,{type:'reformUnit',id:models[0].id,moves:positions});
      expect(read().models!.filter(m=>m.owner===owner).map(m=>m.position)).toEqual(positions.map(m=>m.position));
    };
    const witness=async(owner:1|2,secured:1|2|undefined)=>{
      expect(stored()?.controller).toBe(owner);
      expect(stored()?.secured).toBe(secured);
      for(const p of [a,b]){
        const marker=p.getByRole('img',{name:/^Цель орков ·/});
        await expect(marker).toHaveAttribute('aria-label',new RegExp('Закреплена: Игрок '+secured+'$'));
        await expect(marker.locator('.objective-secured-icon')).toBeVisible();
        const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
        expect(replay.ok()).toBe(true);
        const mark=(await replay.json()).events.at(-1).after.objectiveState[0];
        expect(mark.controller).toBe(owner);
        expect(mark.secured).toBe(secured);
      }
    };
    expect(ctrl().oc).toEqual({1:0,2:free?0:5});
    expect(stored()?.controller).toBe(free?null:2);
    await move(a,1,tie?2:4.2);
    expect(ctrl().oc).toEqual({1:tie?5:10,2:free?0:5});
    expect(stored()?.secured).toBe(tie?2:undefined);
    if(!tie)for(const p of [a,b])await expect(p.getByRole('img',{name:/^Цель орков ·/})).not.toHaveAttribute('aria-label',/Закреплена:/);
    await advanceAuditPhase(a,b,live);
    expect(read().phase).toBe(2);
    await witness(tie?2:1,tie?2:1);
    if(!free)return;
    for(let i=0;i<16;i++){
      if(read().round===3&&read().active===1&&read().phase===1)break;
      for(const [n,p] of [a,b].entries()){
        if(canWarCry(read(),(n+1) as Seat))await liveOK(p,live,{type:'warCry',use:false});
      }
      await advanceAuditPhase(a,b,live);
    }
    expect(read()).toMatchObject({round:3,active:1,phase:1});
    await move(a,1,-4.2);
    expect(ctrl().oc).toEqual({1:0,2:0});
    await advanceAuditPhase(a,b,live);
    await witness(1,1);
    console.log('FAQ57',JSON.stringify({mode,oc:ctrl().oc,stored:stored()}));
  });
});

for(const [name,gap,wall,indirect,allowed] of [
  ['Ravenwing Darkshroud',12.05,false,false,true],['Ravenwing Darkshroud',15,false,false,true],
  ['Ravenwing Darkshroud',15.05,false,false,false],['Ravenwing Darkshroud',15,true,false,false],
  ['Ravenwing Darkshroud',15,true,true,true],['Ravenwing Darkshroud',15.05,true,true,false],
  ['Lictor',12,false,false,true],['Lictor',12.05,false,false,false],
] as const)
test('БАЗА-58 [24.24 FAQ] '+name+' '+gap+' · '+(indirect?'Indirect':wall?'стена':'прямая'),async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {loneOperativeDistance,visibleToShooter}=await import('@techlab/protocol');
  const get=async(unit:string,...weapons:string[])=>(await prepareRoster({armyData:{card:{name:unit,models:{models:{
    a:{name:unit,number:1,weapons:weapons.map(name=>({name,number:1}))},
  }}}}}))[0];
  const [exorcist,defender]=await Promise.all([get('Exorcist','Heavy bolter','Exorcist missile launcher'),
    name==='Lictor'?get(name,'Lictor claws and talons'):get(name,'Heavy Bolter')]);
  const main=exorcist.models[0].weapons!;
  const weapon=main.findIndex(w=>w.name.toLowerCase()===(indirect?'exorcist missile launcher':'heavy bolter'));
  expect(main[weapon]?.range).toBeGreaterThan(gap);
  expect(defender.models[0].wounds).toBe(name==='Lictor'?6:10);
  const layout=wall?{...plain,terrain:[{name:'Непрозрачная стена',category:'dense' as const,height:12,
    polygon:rect(22,8,0.6,22),platforms:[]}]}:plain;
  const s=seed([exorcist],[defender],[13,33],{phase:2,layout,scores:{1:cp(0),2:cp(0)}});
  const [aModel,dModel]=s.models!;
  let lo=22,hi=52;
  for(let i=0;i<52;i++){
    const x=(lo+hi)/2;
    dModel.position!.x=x;
    if(baseDistance(aModel,dModel)>gap)hi=x;else lo=x;
  }
  expect(baseDistance(aModel,dModel)).toBeCloseTo(gap,7);
  expect(loneOperativeDistance(s,[dModel])).toBe(name==='Lictor'?12:15);
  expect(visibleToShooter(s,aModel,dModel)).toBe(!wall&&allowed);
  const shot={type:'proposeShot',attacker:aModel.id,target:dModel.id,weapon,...(indirect?{indirect:true}:{})};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    if(!allowed){
      await liveBlocked(a,live,shot,gap>(name==='Lictor'?12:15)?/Lone Operative/i:/видим|обнаружен/i);
      expect(read().lastShot).toBeUndefined();
      return;
    }
    await liveOK(a,live,shot);
    await confirmAuditShotD(b);
    await expect.poll(()=>!!read().attackRollWindow||!!read().lastShot).toBe(true);
    await finishAllocationsU(a,b,live);
    expect(read().lastShot!.dicePools![0].weapon).toBe(main[weapon].name);
    if(indirect)expect(read().lastShot!.dicePools![0].hit.threshold).toBe(6);
    for(const p of [a,b]){
      await expect(p.getByRole('dialog',{name:'Результат атаки',exact:true})).toBeVisible();
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      expect((await replay.json()).events.at(-1).after.lastShot.dicePools[0].weapon).toBe(main[weapon].name);
    }
    console.log('LONE58',JSON.stringify({name,gap,wall,indirect,hit:read().lastShot!.dicePools![0].hit.threshold}));
  });
});

for (const mode of ['same','at 6','past 6','occupied','Raider'] as const)
test('БАЗА-59 [18.02 FAQ] каталожный Venom · '+mode,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {proximityPassengers,whollyNear}=await import('@techlab/protocol');
  const get=async(name:string,parts:readonly (readonly [string,number,string])[])=>(await prepareRoster({
    armyData:{card:{name,models:{models:Object.fromEntries(parts.map(([name,number,weapon],i)=>['a'+i,{name,number,
      weapons:[{name:weapon,number}]}]))}}}
  }))[0];
  const [venom,kabal,second,enemy]=await Promise.all([
    get('Venom',[['Venom',1,'Splinter cannon']]),
    get('Kabalite Warriors',[['Sybarite',1,'Splinter rifle'],['Kabalite Warrior',9,'Splinter rifle']]),
    mode==='Raider'?get('Raider',[['Raider',1,'Dark lance']]):get('Venom',[['Venom',1,'Splinter cannon']]),
    get('Lictor',[['Lictor',1,'Lictor claws and talons']]),
  ]);
  expect(venom.models[0].rules).toContain('Aerialists');
  expect(venom.models[0].transport).toMatchObject({capacity:6,splitUnits:expect.arrayContaining(['KABALITE WARRIORS'])});
  expect(kabal.models.reduce((n,m)=>n+m.count,0)).toBe(10);
  let s=seed([venom,kabal,second],[enemy],Array(13).fill(0),{firstPlayer:undefined,phase:0,
    layout:reserveBoard,missions:{pack:{...vitalPack,stagedSelection:false},queued:[]},
    setup:{sideWinner:1,defender:1,ready:[]}});
  s.models!.forEach(m=>{m.position=null;});
  const unitModels=(unit:number)=>s.models!.filter(m=>m.id.startsWith('1-'+unit+'-'));
  const ids=unitModels(1).slice(0,5).map(m=>m.id);
  s=applyAction(s,[],1,{type:'splitFormationUnit',unit:1,transport:'1-0-0-0',models:ids}).state;
  expect(s.transportFormationSplits?.['1-0-0-0']).toEqual([1,3]);
  expect([unitModels(1).length,unitModels(3).length]).toEqual([5,5]);
  // Formations are public by round two; the pre-game split action seals them until declarations finish.
  s={...s,privateFormationSplits:undefined,missions:undefined,layout:plain,firstPlayer:1,active:1,phase:1,round:2,
    armyFactions:{1:'Drukhari',2:'Tyranids'},setup:auditVSetup([
      {unit:3,transport:'1-0-0-0'},...(mode==='occupied'?[{unit:1,transport:'1-2-0-0'}]:[]),
    ]),scores:{1:cp(0),2:cp(0)}};
  const carrier=unitModels(0)[0],receiving=unitModels(2)[0],witnesses=unitModels(3);
  carrier.position={x:20,y:19};
  receiving.position={x:16,y:19};
  s.models!.find(m=>m.owner===2)!.position={x:30,y:19};
  if(mode!=='occupied')unitModels(1).forEach((m,i)=>{m.position={x:7+i*1.2,y:9};});
  const placements=witnesses.map((m,i)=>({id:m.id, position:{x:i<3?22:23.15,y:19+(i<3?(i-1)*1.1:(i-3.5)*1.1)}}));
  const placed=placements.map((p,i)=>({...witnesses[i],position:p.position}));
  expect(placed.every(m=>whollyNear(m,m.position,m.angle??0,carrier,3))).toBe(true);
  if(mode==='at 6'||mode==='past 6'){
    let lo=14,hi=18;
    const near=()=>placed.every(m=>whollyNear(m,m.position,m.angle??0,receiving,6));
    for(let i=0;i<46;i++){
      receiving.position.x=(lo+hi)/2;
      if(near())hi=receiving.position.x;else lo=receiving.position.x;
    }
    receiving.position.x=hi-(mode==='past 6'?.05:0);
    expect(near()).toBe(mode==='at 6');
    expect(placed.every(m=>baseDistance(m,receiving)<6)).toBe(true);
  }
  if(mode==='occupied'||mode==='Raider'){
    receiving.position={x:20,y:15.8};
    expect(placed.every(m=>whollyNear(m,m.position,m.angle??0,receiving,6))).toBe(true);
  }
  const destination=mode==='same'?carrier:receiving;
  const permitted=mode==='same'||mode==='at 6';
  const action={type:'reactiveEmbark',unit:'1-3',transport:destination.id};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const embarked=()=>now().setup!.formations![1].passengers;
    await liveBlocked(a,live,action,/реактивной посадки/);
    const landing=placements.map(p=>({...p,position:{...p.position,y:p.position.y-.15}}));
    await liveOK(a,live,{type:'arriveUnit',id:witnesses[0].id,mode:'tactical',placements:landing});
    expect(now().arrivals?.['1-3']).toMatchObject({method:'transport',transport:carrier.id});
    for(const p of [a,b])for(const model of witnesses)await expect(p.locator('[data-board-model="'+model.id+'"]')).toBeVisible();
    expect(proximityPassengers(now(),1,carrier.id)).not.toContain('1-3');
    await liveOK(a,live,{type:'reformUnit',id:witnesses[0].id,moves:placements});
    expect(now().lastMovement?.units).toContain('1-3');
    await liveBlocked(a,live,{type:'embarkUnit',id:witnesses[0].id,transport:carrier.id},/посадка/i);
    for(let i=0;i<3;i++)await advanceAuditPhase(a,b,live);
    expect(now()).toMatchObject({active:1,phase:4});
    await liveBlocked(a,live,action,/реактивной посадки/);
    await liveOK(a,live,{type:'request'});
    expect(now().pending?.type).toBe('transition');
    await liveBlocked(b,live,action,/реактивной посадки/);
    if(permitted){
      await a.getByRole('dialog',{name:'Завершение фазы'}).getByRole('button',{name:'Свернуть',exact:true}).click();
      await a.locator('[data-board-model="'+destination.id+'"]').click();
      await a.getByRole('button',{name:/^Aerialists · Kabalite Warriors/}).click();
      await expect.poll(()=>proximityPassengers(now(),1,destination.id)).toContain('1-3');
      expect(embarked()).toContainEqual({unit:3,transport:destination.id});
      await liveBlocked(a,live,action,/реактивной посадки/);
    }else{
      await liveBlocked(a,live,action,/реактивной посадки/);
      expect(proximityPassengers(now(),1,carrier.id)).not.toContain('1-3');
    }
    for(const p of [a,b]){
      for(const model of witnesses){
        const piece=p.locator('[data-board-model="'+model.id+'"]');
        if(permitted)await expect(piece).not.toBeVisible();else await expect(piece).toBeVisible();
      }
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      const after=(await replay.json()).events.at(-1).after;
      expect(!after.arrivals?.['1-3'] && after.setup.formations[1].passengers.some((entry:{unit:number;transport:string})=>
        entry.unit===3&&entry.transport===destination.id)).toBe(permitted);
      expect(after.models.filter((m:{id:string})=>m.id.startsWith('1-3-')).every((m:{position:unknown})=>!m.position)).toBe(permitted);
    }
    console.log('AERIALISTS59',JSON.stringify({mode,allowed:permitted,origin:carrier.id,destination:destination.id,models:witnesses.length}));
  });
});

for(const variant of ['1.95','2.00','2.05','hull-only','infantry','ui-1.95'] as const)
test('БАЗА-60 [13.05 FAQ,13.06] плотный террейн · '+variant,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const catalog=async(name:string,model:string,weapon:string)=>(await prepareRoster({armyData:{card:{
    name,models:{models:{a:{name:model,number:1,weapons:[{name:weapon,number:1}]}}}
  }}}))[0];
  const [rhino,lictor]=await Promise.all([catalog('Rhino','Rhino','Storm bolter'),
    catalog('Lictor','Lictor','Lictor claws and talons')]);
  expect(rhino.models[0]).toMatchObject({movement:12,footprint:{shape:'hull',width:75,length:115},
    keywords:expect.arrayContaining(['VEHICLE','FRAME'])});
  expect(rhino.models[0].keywords).not.toEqual(expect.arrayContaining(['MOBILE']));
  expect(lictor.models[0].keywords).toContain('INFANTRY');
  const isInfantry=variant==='infantry';
  const low=variant==='ui-1.95'?1.95:variant==='hull-only'?2:isInfantry?2.05:Number(variant);
  // Width of the high section only clips the Rhino's swept hull in hull-only,
  // not the line between its starting and final center points.
  const highStart=variant==='hull-only'?19.85:23;
  const dense={name:'Низкий проезд и высокая часть',category:'dense' as const,height:7,
    polygon:rect(23.6,18.2,.3,9.8),platforms:[],solids:[
      {polygon:rect(23.6,18.2,.3,1.55),bottom:0,top:low},
      {polygon:rect(23.6,highStart,.3,28-highStart),bottom:0,top:7}
    ]};
  const start={x:20,y:19},end={x:isInfantry?27:27.3,y:19};
  const state=seed([isInfantry?lictor:rhino],[lictor],[start.x,46],{
    phase:1,round:2,layout:{...plain,terrain:[dense]},
    armyFactions:{1:isInfantry?'Tyranids':'Grey Knights',2:'Tyranids'}});
  if(!isInfantry)state.models![0].angle=90; // 75 mm across the lane, 115 mm along it.
  const id=state.models![0].id;
  const cmd=(waypoints?:{x:number;y:number}[])=>({type:'reformUnit',id,
    moves:[{id,position:end,...(waypoints?{waypoints}:{})}]});
  const detour=variant==='2.05'||variant==='hull-only';
  const bypass=[{x:start.x,y:16.7},{x:end.x,y:16.7}];
  const expectedDistance=end.x-start.x+(detour?2*(start.y-bypass[0].y):0);
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const targets=[a,b].map(p=>p.getByLabel('Игровое поле').locator('[data-board-model="'+id+'"]'));
    const priorStyles=await Promise.all(targets.map(token=>token.getAttribute('style')));
    const now=()=>live.current().snapshot;
    if(detour){
      await liveBlocked(a,live,cmd(),/пересекает твёрдое препятствие|маршрут/i);
      expect(now().models![0].position).toEqual(start);
      for(const [i,token] of targets.entries())await expect(token).toHaveAttribute('style',priorStyles[i]!);
      await liveOK(a,live,cmd(bypass));
    }else if(variant==='ui-1.95'){
      await drag(a,id,end.x,end.y);
      await expect.poll(()=>now().models![0].position?.x).toBeCloseTo(end.x,0);
    }else{
      await liveOK(a,live,cmd());
    }
    const actual=now().models![0];
    const ui=variant==='ui-1.95';
    if(ui){
      expect(actual.position?.y).toBeCloseTo(end.y,0);
      expect(actual.position?.z??0).toBe(0);
    }else{
      expect(actual.position).toEqual(end);
      expect(actual.movementUsed?.distance).toBeCloseTo(expectedDistance,5);
      expect(now().lastMovement?.units).toContain('1-0');
    }
    for(const [i,p] of [a,b].entries()){
      await expect(targets[i]).not.toHaveAttribute('style',priorStyles[i]!);
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      const after=(await replay.json()).events.at(-1).after;
      expect(after.models[0].position).toEqual(actual.position);
      if(!ui){
        expect(after.models[0].movementUsed.distance).toBeCloseTo(expectedDistance,5);
        expect(after.lastMovement.units).toContain('1-0');
      }
    }
    await advanceAuditPhase(a,b,live);
    expect(now().phase).toBe(2);
    console.log('DENSE60',JSON.stringify({variant,model:actual.name,low,highStart,
      directAccepted:!detour,acceptedRoute:detour?bypass:[],distance:actual.movementUsed!.distance,
      end:actual.position}));
  });
});

for(const [kind,mode] of [
  ['vehicle','fallback'],['vehicle','charge'],
  ['monster','fallback'],['monster','charge'],
  ['vehicle','enemy-charge'],
] as const)test('БАЗА-61 [17.01 FAQ] '+kind+' · '+mode,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const catalog=async(name:string,model:string,weapon:string)=>(await prepareRoster({armyData:{card:{
    name,models:{models:{a:{name:model,number:1,weapons:[{name:weapon,number:1}]}}}
  }}}))[0];
  const truck=kind==='vehicle', retreat=mode==='fallback', enemyScreen=mode==='enemy-charge';
  const [ramp,friend,foe]=await Promise.all([
    truck?catalog('Rhino','Rhino','Storm bolter'):catalog('Carnifexes','Carnifex','Carnifex scything talons'),
    truck?catalog('Brotherhood Techmarine','Brotherhood Techmarine','Omnissian power axe'):catalog('Ripper Swarms','Ripper Swarm','Chitinous claws and teeth'),
    catalog('Lictor','Lictor','Lictor claws and talons'),
  ]);
  expect(ramp.models[0].keywords).toContain(truck?'VEHICLE':'MONSTER');
  expect(ramp.models[0].keywords).not.toContain('FLY');
  expect(friend.models[0].footprint).toBeDefined();
  const endX=enemyScreen?28.7:26.85;
  const state=seed([ramp,...(enemyScreen?[]:[friend])],[foe],
    enemyScreen?[20,25.4]:[20,23.6,retreat?16.6:30.1],{
      phase:retreat?1:3,round:2,scores:{1:cp(0),2:cp(0)},
      armyFactions:{1:truck?'Grey Knights':'Tyranids',2:'Tyranids'}});
  const unit=state.models![0],id=unit.id,start=unit.position!;
  if(truck)unit.angle=90;
  const other=state.models![1], foeModel=state.models![enemyScreen?1:2];
  expect(baseDistance(unit,other)).toBeGreaterThan(0);
  expect(baseDistance(unit,other)).toBeLessThanOrEqual(3.9);
  expect(inMeleeRange(unit,[foeModel])).toBe(retreat);
  if(enemyScreen)expect(baseDistance(unit,foeModel)).toBeGreaterThan(2);
  const move=(x:number,path?:{x:number;y:number}[])=>{
    const draft={id,position:{x,y:19},...(path?{waypoints:path}:{})};
    return retreat?{type:'finishFallBack',unit:'1-0',moves:[draft]}:{type:'reformUnit',id,moves:[draft]};
  };
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const tokens=[a,b].map(p=>p.getByLabel('Игровое поле').locator('[data-board-model="'+id+'"]'));
    const originalStyles=await Promise.all(tokens.map(t=>t.getAttribute('style')));
    if(retreat){
      await tokens[0].click();
      await a.getByRole('button',{name:'Fall Back · Ordered Retreat',exact:true}).click();
      await expect.poll(()=>now().fallBacks?.['1-0']?.mode).toBe('ordered');
      await liveBlocked(a,live,move(20.1),/выйти из боя|зон.*боя/);
      await liveBlocked(a,live,move(34),/лимит|превышает/);
    }else{
      await liveOK(a,live,{type:'rollCharge',id,targets:['2-0']});
      const c=now().charges!['1-0'];
      expect(c.dice).toHaveLength(2);
      expect(chargeLimit(c)).toBeGreaterThanOrEqual(endX-20);
      expect(c.failed??false).toBe(false);
      expect(c.targets).toEqual(['2-0']);
    }
    const overlaps=/пересеч|пересека|наклад|занят|другой модел|другими модел|налож|позици/i;
    if(enemyScreen){
      await liveBlocked(a,live,move(endX),/чардж.*(противник|сквозь)|путь.*противник/i);
      const alternative=[{x:20,y:22.2},{x:endX,y:22.2}];
      // Straight route rejected: positions and both views are unchanged.
      for(const [i,t] of tokens.entries())await expect(t).toHaveAttribute('style',originalStyles[i]!);
      await liveBlocked(a,live,move(endX,alternative),/лимит|превышает/i);
      expect(now().models![0].position).toEqual(start);
      expect(now().charges!['1-0'].successful??false).toBe(false);
    }else{
      await liveBlocked(a,live,move(other.position!.x),overlaps);
      for(const [i,t] of tokens.entries())await expect(t).toHaveAttribute('style',originalStyles[i]!);
      await liveOK(a,live,move(endX));
      const final=now().models!.find(m=>m.id===id)!;
      expect(final.position).toEqual({x:endX,y:19});
      expect(inMeleeRange(final,[foeModel])).toBe(!retreat);
      if(retreat){
        expect(now().fallBacks?.['1-0']).toMatchObject({mode:'ordered',moved:true});
        expect(now().diceStats?.[1]?.d6?.count??0).toBe(0);
      }else expect(now().charges?.['1-0']).toMatchObject({moved:true,successful:true});
    }
    for(const [i,p] of [a,b].entries()){
      if(!enemyScreen)await expect(tokens[i]).not.toHaveAttribute('style',originalStyles[i]!);
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      const after=(await replay.json()).events.at(-1).after;
      expect(after.models.find((m:{id:string})=>m.id===id).position).toEqual(enemyScreen?start:{x:endX,y:19});
      expect(after.models.find((m:{id:string})=>m.id===other.id).position).toEqual(other.position);
      if(retreat)expect(after.fallBacks['1-0'].moved).toBe(true);
      else expect(after.charges['1-0'].successful??false).toBe(!enemyScreen);
    }
    if(enemyScreen)await liveOK(a,live,{type:'finishCharge',id});
    await advanceAuditPhase(a,b,live);
    expect(now().phase).toBe(retreat?2:4);
    console.log('PASSAGE61',JSON.stringify({kind,mode,model:unit.name,friend:other.name,target:foeModel.name,
      before:start,after:now().models!.find(m=>m.id===id)!.position}));
  });
});

for(const variant of ['cross-wire','cross-ui','tangent','stop'] as const)
test('БАЗА-62 [03.04 FAQ] транзит через зону боя · '+variant,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const catalog=async(name:string,weapon:string)=>(await prepareRoster({armyData:{card:{
    name,models:{models:{a:{name,number:1,weapons:[{name:weapon,number:1}]}}}
  }}}))[0];
  const [lictor,tech]=await Promise.all([catalog('Lictor','Lictor claws and talons'),
    catalog('Brotherhood Techmarine','Omnissian power axe')]);
  const s=seed([lictor],[tech],[20,23.3],{phase:1,round:2,armyFactions:{1:'Tyranids',2:'Grey Knights'},scores:{1:cp(0),2:cp(0)}});
  const [m,f]=s.models!; const id=m.id;
  expect(m.keywords).toContain('INFANTRY');
  expect(m.keywords).not.toContain('FLY');
  expect([m.shape,f.shape]).toEqual(['round','round']);
  expect(m.movement).toBeGreaterThanOrEqual(6.6);
  const radius=(m.diameter+f.diameter)/50.8;
  const line=variant==='tangent'?radius+2:2.7;
  f.position={x:23.3,y:19+line};
  const end={x:26.6,y:19}, mid={x:23.3,y:19};
  const boundary={x:23.3,y:f.position.y-radius-2};
  const gap=(position:typeof end)=>baseDistance({...m,position},f);
  expect(gap(m.position!)).toBeGreaterThan(2);
  expect(gap(end)).toBeGreaterThan(2);
  expect(gap(mid)).toBeGreaterThan(0);
  expect(gap(mid)).toBeCloseTo(line-radius,8);
  expect(inMeleeRange({...m,position:mid},[f])).toBe(true);
  expect(gap(boundary)).toBeCloseTo(2,8);
  const move=(position:typeof end)=>({type:'reformUnit',id,moves:[{id,position}]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const tokens=[a,b].map(p=>p.getByLabel('Игровое поле').locator('[data-board-model="'+id+'"]'));
    const before=await Promise.all(tokens.map(t=>t.getAttribute('style')));
    if(variant==='stop'){
      // Drafts are applied during Movement; the phase cannot commit an engaged endpoint.
      await liveOK(a,live,move(boundary));
      expect(inMeleeRange(now().models![0],[now().models![1]])).toBe(true);
      for(const [i,p] of [a,b].entries()){
        await expect(tokens[i]).not.toHaveAttribute('style',before[i]!);
        const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
        expect(rr.ok()).toBeTruthy();
        expect((await rr.json()).events.at(-1).after.models[0].position).toEqual(boundary);
      }
      await liveBlocked(a,live,{type:'request'},/Конечная позиция в зоне боя/);
      expect(now().phase).toBe(1);
      console.log('ENGAGE62_STOP',JSON.stringify({gap:gap(boundary),phase:now().phase}));
      return;
    }
    if(variant==='cross-ui'){
      await drag(a,id,end.x,end.y);
      await expect.poll(()=>now().models![0].position?.x).toBeCloseTo(end.x,2);
    }else await liveOK(a,live,move(end));
    const moved=now().models![0],actual=moved.position!;
    expect(actual.y).toBeCloseTo(end.y,2);
    expect(moved.movementUsed?.distance).toBeCloseTo(6.6,2);
    expect(inMeleeRange(moved,[now().models![1]])).toBe(false);
    expect(now().models![1].position).toEqual(f.position);
    for(const [i,p] of [a,b].entries()){
      await expect(tokens[i]).not.toHaveAttribute('style',before[i]!);
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBeTruthy();
      const after=(await rr.json()).events.at(-1).after;
      expect(after.models[0].position).toEqual(actual);
      expect(after.models[1].position).toEqual(f.position);
    }
    await advanceAuditPhase(a,b,live);
    expect(now().phase).toBe(2);
    await advanceAuditPhase(a,b,live);
    expect(now().phase).toBe(3);
    await liveOK(a,live,{type:'rollCharge',id,targets:['2-0']});
    expect(now().charges?.['1-0']?.dice).toHaveLength(2);
    console.log('ENGAGE62',JSON.stringify({variant,midGap:gap(mid),endGap:gap(actual),limit:m.movement,charge:now().charges!['1-0'].dice}));
  });
});

for(const mode of ['straight-limit','waypoint-limit','ui','second-move'] as const)
test('БАЗА-63 [09.05 FAQ] бюджет Normal Move · '+mode,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const unit=(name:string,weapon:string)=>prepareRoster({armyData:{card:{name,
    models:{models:{a:{name,number:1,weapons:[{name:weapon,number:1}]}}}}}});
  const [[lictor],[tech]]=await Promise.all([unit('Lictor','Lictor claws and talons'),unit('Brotherhood Techmarine','Omnissian power axe')]);
  const s=seed([lictor],[tech],[20,46],{round:2,phase:1,armyFactions:{1:'Tyranids',2:'Grey Knights'}});
  const [m,opponent]=s.models!,id=m.id,start=m.position!;
  expect(m.movement).toBe(8);
  expect(m.keywords).toContain('INFANTRY');
  expect(m.keywords).not.toContain('FLY');
  const bend=mode==='waypoint-limit', ui=mode==='ui', second=mode==='second-move';
  const end=bend?{x:24,y:23}:second?{x:24,y:19}:ui?{x:27.8,y:19}:{x:28,y:19};
  const waypoint={x:24,y:19};
  const fastEnd={x:27.4,y:19}, fastVia={x:23,y:21};
  const dist=(a:typeof end,b:typeof end)=>Math.hypot(a.x-b.x,a.y-b.y);
  expect(dist(start,fastEnd)).toBeLessThan(m.movement);
  expect(dist(start,fastVia)+dist(fastVia,fastEnd)).toBeCloseTo(8.44,2);
  const move=(position:typeof end,via?:typeof end)=>({type:'reformUnit',id,
    moves:[{id,position,...(via?{waypoints:[via]}:{})}]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const tokens=[a,b].map(p=>p.getByLabel('Игровое поле').locator('[data-board-model="'+id+'"]'));
    const before=await Promise.all(tokens.map(t=>t.getAttribute('style')));
    if(!ui&&!second){
      await liveBlocked(a,live,bend?move(fastEnd,fastVia):move({x:28.05,y:19}),/8\.(05|44).*лимит|лимит|превыша/i);
      expect(now().models![0].position).toEqual(start);
      for(const [i,t] of tokens.entries())await expect(t).toHaveAttribute('style',before[i]!);
    }
    if(ui){
      await drag(a,id,end.x,end.y);
      await expect.poll(()=>now().models![0].position?.x).toBeCloseTo(end.x,2);
    }else await liveOK(a,live,move(end,bend?waypoint:undefined));
    const model=now().models![0],actual=model.position!;
    if(!ui)expect(actual).toEqual(end);
    expect(model.movementUsed?.distance).toBeCloseTo(ui?7.8:second?4:8,2);
    expect(now().advances?.['1-0']).toBeUndefined();
    expect(now().lastMovement?.units).toContain('1-0');
    if(second){
      await liveBlocked(a,live,move({x:25,y:19}),/уже завершил Normal Move|уже двигался/i);
      expect(now().models![0].position).toEqual(actual);
      expect(now().models![0].movementUsed?.distance).toBe(4);
    }
    for(const [i,p] of [a,b].entries()){
      await expect(tokens[i]).not.toHaveAttribute('style',before[i]!);
      const rr=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rr.ok()).toBe(true);
      const after=(await rr.json()).events.at(-1).after;
      expect(after.models[0].position).toEqual(actual);
      expect(after.models[0].movementUsed.distance).toBeCloseTo(model.movementUsed!.distance,6);
      expect(after.models[1].position).toEqual(opponent.position);
    }
    await advanceAuditPhase(a,b,live);
    expect(now().phase).toBe(2);
    console.log('MOVE63',JSON.stringify({mode,position:actual,distance:model.movementUsed!.distance,limit:m.movement}));
  });
});

for(const route of ['straight','detour','limit','no-contact-in-budget'] as const)
test('БАЗА-64 [21.01 FAQ] каталожный Blood Surge · '+route,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const card=(name:string,model:string,number:number,weapons:string[])=>({name,models:{models:{c:{name:model,number,
    weapons:weapons.map(name=>({name,number}))}}}});
  const [[shooting],[screen],[berzerkers]]=await Promise.all([
    prepareRoster({armyData:{c:card('Brotherhood Techmarine','Brotherhood Techmarine',1,['Grav-pistol','Forge bolter','Omnissiah power axe','Servo-arm'])}}),
    prepareRoster({armyData:{c:card('Brotherhood Techmarine','Brotherhood Techmarine',1,['Grav-pistol','Forge bolter','Omnissiah power axe','Servo-arm'])}}),
    prepareRoster({armyData:{c:card('Khorne Berzerkers','Khorne Berzerker',10,['Bolt pistol','Chainblade'])}}),
  ]);
  const remote=route==='no-contact-in-budget';
  const s=seed([shooting,screen],[berzerkers],[32,remote?28:25,21.3,20,...Array(8).fill(21.3)],
    {round:2,phase:2,armyFactions:{1:'Grey Knights',2:'World Eaters'},scores:{1:cp(0),2:cp(0)}});
  const [gun,near,casualty,survivor,...previous]=s.models!;
  casualty.position!.y=21;
  previous.forEach(m=>{m.wounds=0;m.position=null;});
  expect(casualty.wounds).toBe(2);
  expect(survivor.wounds).toBe(2);
  const range=baseDistance(survivor,near);
  const direct={x:survivor.position!.x+Math.min(range,6),y:19};
  if(remote)expect(range).toBeGreaterThan(6);
  else{ expect(range).toBeGreaterThan(2); expect(range).toBeLessThan(4); }
  const w=shooting.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='grav-pistol');
  expect(w).toBeGreaterThanOrEqual(0);
  const unit='2-0';
  const pick=(surgeTarget:string)=>({type:'acceptProximityMove',unit,surgeTarget});
  const path=(position:typeof direct,waypoints?:Array<typeof direct>)=>({type:'finishProximityMove',unit,moves:[
    {id:survivor.id,position,...(waypoints?{waypoints}:{})}]});
  const via=(y:number)=>({x:(direct.x+survivor.position!.x)/2,y});
  const h=(len:number)=>Math.sqrt((len/2)**2-(range/2)**2);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const model=()=>now().models!.find(m=>m.id===survivor.id)!;
    await liveOK(a,live,auditShotW(w,casualty.id,gun.id));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    expect(now().models!.find(m=>m.id===casualty.id)?.wounds).toBe(0);
    expect(model().wounds).toBe(2);
    await liveBlocked(b,live,pick('1-0'),/ближайш/i);
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+survivor.id+'"]')).toBeVisible();
      await expect(p.locator('[data-board-model="'+casualty.id+'"]')).toHaveCount(0);
    }
    await liveOK(b,live,pick('1-1'));
    expect(now().proximityMove?.options[0]).toMatchObject({unit,rule:'Blood Surge',limit:6,surgeTarget:'1-1'});
    const cut=()=>expect(model().position).toEqual(survivor.position);
    if(route==='straight'){
      for(const gap of [0.15,0.05,0.02]){
        await liveBlocked(b,live,path({x:direct.x-gap,y:19}),/более близк|ближе|контакт/i);
        cut();
      }
    }
    if(route==='limit'){
      await liveBlocked(b,live,path(direct,[via(19+h(6.05))]),/лимит|дальн|6|дистанц/i);
      cut();
    }
    const length=route==='straight'?range:route==='detour'?5.4:6;
    const waypoint=route==='straight'||remote?undefined:[via(19+h(length))];
    const tokens=[a,b].map(p=>p.getByLabel('Игровое поле').locator('[data-board-model="'+survivor.id+'"]'));
    const before=await Promise.all(tokens.map(t=>t.getAttribute('style')));
    await liveOK(b,live,path(direct,waypoint));
    expect(model().position).toEqual(direct);
    expect(baseDistance(model(),near)).toBeCloseTo(Math.max(0,range-6),5);
    expect(now().proximityMove).toBeUndefined();
    for(const [i,p] of [a,b].entries()){
      await expect(tokens[i]).not.toHaveAttribute('style',before[i]!);
      const r=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(r.ok()).toBeTruthy();
      const after=(await r.json()).events.at(-1).after;
      expect(after.models.find((m:{id:string})=>m.id===survivor.id).position).toEqual(direct);
      expect(after.models.find((m:{id:string})=>m.id===casualty.id).wounds).toBe(0);
    }
    console.log('SURGE64',JSON.stringify({route,length,range,target:near.id,position:direct}));
  });
});

for(const path of ['tactical','emergency'] as const)
test('БАЗА-65 [18.03 FAQ] высадка считается за текущий ход · '+path,async({browser,baseURL})=>{
  test.setTimeout(95000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {unitSetUpThisTurn,embarkOptions,whollyNear,proximityPassengers,phaseDefenceOption,commandBattleShockTests}=await import('@techlab/protocol');
  const card=(name:string,weapons:string[])=>({name,models:{models:{c:{name,number:1,weapons:weapons.map(name=>({name,number:1}))}}}});
  const [[rhino],[canoness],[tech]]=await Promise.all([
    prepareRoster({armyData:{c:card('Sororitas Rhino',['Storm bolter','Armoured tracks'])}}),
    prepareRoster({armyData:{c:card('Canoness',['Bolt pistol','Chainsword'])}}),
    prepareRoster({armyData:{c:card('Brotherhood Techmarine',['Grav-pistol','Forge bolter','Omnissiah power axe','Servo-arm'])}}),
  ]);
  expect(rhino.models[0].transport?.capacity).toBeGreaterThan(0);
  expect(canoness.models[0].keywords).toContain('INFANTRY');
  const emergency=path==='emergency';
  const s=seed([tech],[rhino,canoness,rhino],[11,20,0,26],{round:2,active:emergency?1:2,phase:emergency?2:1,
    armyFactions:{1:'Grey Knights',2:'Adepta Sororitas'},scores:{1:cp(0),2:cp(0)},
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},
      2:{reserves:[],passengers:[{unit:1,transport:'2-0-0-0'}]}}}});
  const [shooter,origin,passenger,destination]=s.models!;
  passenger.position=null;
  if(emergency)origin.wounds=1; // existing damage before the real attack
  const unit='2-1',landing={x:22.5,y:19},close={x:23.3,y:19};
  const embark={type:'embarkUnit',id:passenger.id,transport:destination.id};
  const arrive=(position:typeof landing)=>({type:'arriveUnit',id:passenger.id,
    ...(!emergency?{mode:'tactical'}:{}),placements:[{id:passenger.id,position}]});
  expect(whollyNear(passenger,landing,0,origin,3)).toBe(true);
  expect(baseDistance({...passenger,position:close},destination)).toBeLessThan(3);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const model=(id:string)=>now().models!.find(m=>m.id===id)!;
    expect(unitSetUpThisTurn(now(),unit)).toBe(false);
    if(emergency){
      const w=tech.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='grav-pistol');
      expect(w).toBeGreaterThanOrEqual(0);
      await liveOK(a,live,auditShotW(w,origin.id,shooter.id));
      await liveOK(b,live,{type:'approve'});
      await finishAllocationsU(a,b,live);
      expect(model(origin.id).wounds).toBe(0);
      await liveBlocked(b,live,arrive(landing),/опасност|брос/i);
      await liveOK(b,live,{type:'rollEmergencyDisembark',id:passenger.id});
      await liveBlocked(b,live,arrive({x:21,y:28}),/6″|6"|расстояни/i);
    }
    await liveOK(b,live,arrive(landing));
    expect(now().arrivals?.[unit]).toMatchObject({method:'transport',active:s.active,round:2,phase:s.phase,transport:origin.id});
    expect(unitSetUpThisTurn(now(),unit)).toBe(true);
    expect(model(passenger.id)).toMatchObject({position:landing,wounds:passenger.wounds});
    expect(!!model(passenger.id).battleShocked).toBe(emergency);
    expect(proximityPassengers(now(),2,origin.id)).not.toContain(unit);
    for(const page of [a,b]){
      await expect(page.locator('[data-board-model="'+passenger.id+'"]')).toBeVisible();
      const replay=await page.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(replay.ok()).toBe(true);
      const turn=(await replay.json()).events.at(-1).after;
      expect(turn.arrivals[unit]).toMatchObject({method:'transport',active:s.active,round:2,transport:origin.id});
      expect(turn.models.find((m:{id:string})=>m.id===passenger.id).position).toEqual(landing);
    }
    if(!emergency){
      await liveOK(b,live,{type:'reformUnit',id:passenger.id,moves:[{id:passenger.id,position:close}]});
      expect(now().lastMovement?.units).toContain(unit);
      expect(embarkOptions(now(),2,passenger.id).size).toBe(0);
      await liveBlocked(b,live,embark,/посадка/i);
      const control=structuredClone(now());
      control.arrivals![unit].round--;
      expect(embarkOptions(control,2,passenger.id).has(destination.id)).toBe(true);
    }else{
      if(model(origin.id).position)await liveOK(b,live,{type:'resolveDeadlyDemise',id:origin.id});
      for(let i=0;i<8&&!(now().active===2&&now().phase===1);i++){
        if(phaseDefenceOption(now(),2,passenger.id))await liveOK(b,live,{type:'resolvePhaseDefence',id:passenger.id,use:false});
        if(now().phase===0&&now().active===2){
          expect(unitSetUpThisTurn(now(),unit)).toBe(false);
          const tests=commandBattleShockTests(now(),2);
          if(tests.length&&!now().commandBattleShockStep)await liveOK(b,live,{type:'request'});
          for(const test of tests) {
            await liveOK(b,live,{type:'rollBattleShock',id:test.id,dice:Array(test.dice).fill(6)});
          }
          expect(!!model(passenger.id).battleShocked).toBe(false);
        }
        await advanceAuditPhase(a,b,live);
      }
      expect(now()).toMatchObject({round:2,active:2,phase:1});
      expect(unitSetUpThisTurn(now(),unit)).toBe(false);
      if(phaseDefenceOption(now(),2,passenger.id))await liveOK(b,live,{type:'resolvePhaseDefence',id:passenger.id,use:false});
      await liveOK(b,live,{type:'reformUnit',id:passenger.id,moves:[{id:passenger.id,position:close}]});
      expect(embarkOptions(now(),2,passenger.id).has(destination.id)).toBe(true);
      await liveOK(b,live,embark);
      expect(proximityPassengers(now(),2,destination.id)).toContain(unit);
      for(const page of [a,b]){
        await expect(page.locator('[data-board-model="'+passenger.id+'"]')).toHaveCount(0);
        const replay=await page.request.get('/api/rooms/'+live.current().code+'/replay');
        expect(replay.ok()).toBe(true);
        const after=(await replay.json()).events.at(-1).after;
        expect(after.active).toBe(2);
        expect(proximityPassengers(after,2,destination.id)).toContain(unit);
      }
    }
    console.log('DISEMBARK65',JSON.stringify({path,landing,turn:now().active,embarked:!model(passenger.id).position}));
  });
});

test('БАЗА-66 [05.03 FAQ] уничтоженный телохранитель · два выстрела',async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const cat=async(name:string,model:string,number:number,weapon:string[])=>(await prepareRoster({armyData:{c:{name,
    models:{models:{c:{name:model,number,weapons:weapon.map(name=>({name,number}))}}}
  }}}))[0];
  const [tech,guards,hero]=await Promise.all([
    cat('Brotherhood Techmarine','Brotherhood Techmarine',1,['Grav-pistol','Forge bolter','Omnissiah power axe','Servo-arm']),
    cat('Khorne Berzerkers','Khorne Berzerker',10,['Bolt pistol','Chainblade']),
    cat('Khârn the Betrayer','Khârn the Betrayer',1,['Plasma pistol','Gorechild']),
  ]);
  const s=seed([tech,tech],[guards,{...hero,attachedTo:0}],[17,18,...Array(10).fill(25),27],
    {phase:2,armyFactions:{1:'Grey Knights',2:'World Eaters'},scores:{1:cp(0),2:cp(0)}});
  const [gun,next,dead,live1,live2,...tail]=s.models!;
  const character=tail.at(-1)!;
  expect(character.keywords).toContain('CHARACTER');
  expect(dead.wounds).toBe(2);
  next.position!.y=22;
  live1.position!.y=20.4; live2.position!.y=21.8;
  tail.slice(0,-1).forEach(m=>{m.wounds=0;m.position=null;});
  const w=tech.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='grav-pistol');
  expect(w).toBeGreaterThanOrEqual(0);
  const select=(id:string)=>({type:'resolveAttackRoll',choice:{casualtyTarget:id}});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const hp=(id:string)=>now().models!.find(m=>m.id===id)!.wounds;
    await liveOK(a,live,auditShotW(w,dead.id,gun.id));
    await liveOK(b,live,{type:'approve'});
    await expect.poll(()=>now().attackRollWindow?.stage).toBe('casualty');
    expect(now().attackRollWindow?.casualtyTargets).toContain(dead.id);
    await liveOK(b,live,select(dead.id));
    await expect.poll(()=>now().lastShot?.sequence).toBe(1);
    expect(hp(dead.id)).toBe(0);
    for(const p of [a,b])await expect(p.locator('[data-board-model="'+dead.id+'"]')).toHaveCount(0);
    await clearAttackResults(a,b);
    if(now().proximityMove?.options.some(o=>o.unit==='2-0'))await liveOK(b,live,{type:'skipProximityMove',unit:'2-0'});
    await liveBlocked(a,live,auditShotW(w,dead.id,next.id),/выставленный вражеский отряд/i);
    await liveOK(a,live,auditShotW(w,live1.id,next.id));
    const p=now().pending;
    expect(p?.type).toBe('shot');
    const ids=p?.type==='shot'?p.defenceGroups!.map(g=>g.id):[];
    expect(ids).toHaveLength(2);
    expect(ids).toContain(character.id);
    expect(ids).not.toContain(dead.id);
    await liveBlocked(b,live,{type:'approve',allocationOrder:[dead.id,character.id]},/приоритет распределения/i);
    const group=b.getByRole('group',{name:'Порядок групп защиты'});
    await expect(group.getByRole('listitem')).toHaveCount(2);
    await liveOK(b,live,{type:'approve',allocationOrder:ids});
    await expect.poll(()=>now().attackRollWindow?.stage).toBe('casualty');
    expect(now().attackRollWindow?.casualtyTargets).toEqual(expect.arrayContaining([live1.id,live2.id]));
    expect(now().attackRollWindow?.casualtyTargets).not.toContain(dead.id);
    await liveBlocked(b,live,select(dead.id),/предложенного списка/);
    await liveBlocked(b,live,select(character.id),/предложенного списка/);
    const choice=b.getByRole('button',{name:new RegExp('(?:^|\\s)'+live2.id+'(?:\\s|$)')});
    if(await choice.count()===1)await choice.click();else await liveOK(b,live,select(live2.id));
    await expect.poll(()=>now().lastShot?.sequence).toBe(2);
    expect(now().lastShot?.losses.map(x=>x.id)).toEqual([live2.id]);
    expect(hp(live1.id)).toBe(2);
    expect(hp(character.id)).toBe(character.wounds);
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+live2.id+'"]')).toHaveCount(0);
      await expect(p.locator('[data-board-model="'+live1.id+'"]')).toBeVisible();
      const r=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(r.ok()).toBe(true);
      const rows=(await r.json()).events;
      const result=(seq:number)=>rows.find((e:{after:Snapshot})=>e.after.lastShot?.sequence===seq).after.lastShot;
      expect(result(1).losses.map((x:{id:string})=>x.id)).toEqual([dead.id]);
      expect(result(2).losses.map((x:{id:string})=>x.id)).toEqual([live2.id]);
    }
    console.log('ALLOCATION66',JSON.stringify({dead:dead.id,ids,chosen:live2.id,surviving:live1.id,character:character.id}));
  });
});

test('БАЗА-66 [05.03 FAQ] Sv 7+ у телохранителя и InSv лидера',async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const cat=async(name:string,model:string,number:number,weapon:string[])=>(await prepareRoster({armyData:{c:{name,
    models:{models:{c:{name:model,number,weapons:weapon.map(name=>({name,number}))}}}
  }}}))[0];
  const [prism,guards,hero]=await Promise.all([
    cat('Fire Prism','Fire Prism',1,['Prism cannon – Focused lances']),
    cat('Khorne Berzerkers','Khorne Berzerker',10,['Bolt pistol','Chainblade']),
    cat('Khârn the Betrayer','Khârn the Betrayer',1,['Plasma pistol','Gorechild']),
  ]);
  const w=prism.models[0].weapons!.findIndex(w=>/focused lances/i.test(w.name));
  expect(prism.models[0].weapons![w]).toMatchObject({attacks:2,ap:-4,damage:6});
  expect(guards.models[0]).toMatchObject({save:3,wounds:2});
  expect(hero.models[0].invulnerable).toBe(4);
  const s=seed([prism],[guards,{...hero,attachedTo:0}],[15,...Array(10).fill(26),28],
    {phase:2,armyFactions:{1:'Asuryani',2:'World Eaters'},scores:{1:cp(0),2:cp(0)}});
  const [tank,guard,...rest]=s.models!;
  const character=rest.at(-1)!;
  rest.slice(0,-1).forEach(m=>{m.wounds=0;m.position=null;});
  const fail=process.env.QA_CORE66_DICE==='fail';
  await room(browser,baseURL!,s,async(a,b,live)=>{
    await liveOK(a,live,auditShotW(w,guard.id,tank.id));
    await liveOK(b,live,{type:'approve'});
    await finishAllocationsU(a,b,live);
    const state=live.current().snapshot;
    const pool=state.lastShot!.dicePools![0];
    expect(pool.hit.rolls).toHaveLength(2);
    expect(pool.wound.rolls).toHaveLength(2);
    expect(pool.saves.map(d=>[d.id,d.threshold,d.final,d.saved])).toEqual([
      [guard.id,7,fail?2:5,false],[character.id,4,fail?3:6,!fail],
    ]);
    expect(state.models!.find(m=>m.id===guard.id)!.wounds).toBe(0);
    expect(state.models!.find(m=>m.id===character.id)!.wounds).toBe(fail?0:character.wounds);
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+guard.id+'"]')).toHaveCount(0);
      if(fail)await expect(p.locator('[data-board-model="'+character.id+'"]')).toHaveCount(0);
      else await expect(p.locator('[data-board-model="'+character.id+'"]')).toBeVisible();
      const r=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(r.ok()).toBe(true);
      expect((await r.json()).events.at(-1).after.lastShot.dicePools[0].saves).toEqual(pool.saves);
    }
    console.log('SAVES66',JSON.stringify({fail,saveRolls:state.lastShot!.saveRolls,saves:pool.saves}));
  });
});

for (const first of ['jackal','quad'] as const)
test('БАЗА-66 [05.03 FAQ] две раненые группы Atalan · '+first,async({browser,baseURL})=>{
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const [tech]=await prepareRoster({armyData:{c:{name:'Brotherhood Techmarine',models:{models:{m:{name:'Brotherhood Techmarine',number:1,
    weapons:['Grav-pistol','Forge bolter','Omnissiah power axe','Servo-arm'].map(name=>({name,number:1}))}}}}}});
  const [jackals]=await prepareRoster({armyData:{c:{name:'Atalan Jackals',models:{models:{
    m:{name:'Atalan Jackal',number:4,weapons:['Atalan small arms','Close combat weapon'].map(name=>({name,number:4}))},
    q:{name:'Atalan Wolfquad',number:1,weapons:['Atalan small arms','Heavy stubber','Close combat weapon'].map(name=>({name,number:1}))},
  }}}}});
  expect(jackals.models.map(m=>[m.count,m.wounds,m.save])).toEqual([[4,2,5],[1,4,5]]);
  const s=seed([tech],[jackals],[17,25,25,25,25,27],{phase:2,armyFactions:{1:'Grey Knights',2:'Genestealer Cults'},
    scores:{1:cp(0),2:cp(0)}});
  const [gun,j,...others]=s.models!;
  const q=others.at(-1)!;
  const healthy=others.slice(0,-1);
  healthy.forEach((m,i)=>{m.position!.y=20.7+i*1.7;});
  j.wounds=1; q.wounds=1;
  const picked=first==='jackal'?j:q, other=first==='jackal'?q:j;
  const w=tech.models[0].weapons!.findIndex(w=>w.name.toLowerCase()==='grav-pistol');
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    await liveOK(a,live,auditShotW(w,j.id,gun.id));
    expect(now().pending?.type).toBe('shot');
    const p=now().pending;
    const groups=p?.type==='shot'?p.defenceGroups:[];
    expect(groups!.map(g=>[g.id,g.priority])).toEqual([[j.id,0],[q.id,0]]);
    const group=b.getByRole('group',{name:'Порядок групп защиты'});
    await expect(group.getByRole('listitem')).toHaveCount(2);
    if(first==='quad')await group.getByRole('button',{name:'Выше',exact:true}).click();
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live);
    expect(now().lastShot!.allocationOrder).toEqual([picked.id,other.id]);
    expect(now().lastShot!.losses.map(x=>x.id)).toEqual([picked.id]);
    expect(now().models!.find(m=>m.id===picked.id)?.wounds).toBe(0);
    expect(now().models!.find(m=>m.id===other.id)?.wounds).toBe(1);
    expect(now().models!.filter(m=>healthy.some(h=>h.id===m.id)).map(m=>m.wounds)).toEqual([2,2,2]);
    for(const page of [a,b]){
      await expect(page.locator('[data-board-model="'+picked.id+'"]')).toHaveCount(0);
      await expect(page.locator('[data-board-model="'+other.id+'"]')).toBeVisible();
      const r=await page.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(r.ok()).toBe(true);
      expect((await r.json()).events.at(-1).after.lastShot.allocationOrder).toEqual([picked.id,other.id]);
    }
    console.log('ATALAN66',JSON.stringify({first,order:now().lastShot!.allocationOrder,loss:picked.id}));
  });
});

for(const explicit of [false,true])test('БАЗА-66 Wolfquad · JSON '+(explicit?'явная подставка':'из каталога'),async({browser,baseURL})=>{
  const old=process.env.QA_WOLFQUAD_OLD==='1';
  const rosterJson={detachments:['Host of Ascension'],armyData:{c:{name:'Atalan Jackals',points:80,models:{models:{
    m:{name:'Atalan Jackal',number:4,weapons:['Atalan small arms','Close combat weapon'].map(name=>({name,number:4}))},
    q:{name:'Atalan Wolfquad',number:1,weapons:['Atalan small arms','Heavy stubber','Close combat weapon'].map(name=>({name,number:1})),
      ...(explicit?{base:{shape:'round',w:62,h:62}}:{})},
  }}}}};
  const saved=explicit?62:60;
  await room(browser,baseURL!,initial,async(a,b,live)=>{
    const response=a.waitForResponse(r=>r.url().endsWith('/roster-file'));
    await a.getByLabel('Открыть JSON ростера').setInputFiles({name:'atalan.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(rosterJson))});
    const r=await response; expect(r.ok()).toBe(true);
    const unit=(await r.json()).roster[0];
    expect(unit.models[0].footprint).toEqual({shape:'oval',width:35.5,length:60});
    if(old&&!explicit){
      expect(unit.models[1].footprint).toBeNull();
      await expect.poll(()=>a.locator('.roster-form :invalid').count()).toBeGreaterThan(0);
      expect(live.current().snapshot.armies?.[1]?.length??0).toBe(0);
      console.log('WOLFQUAD66 missing footprint before fix');
      return;
    }
    expect(unit.models[1].footprint).toEqual({shape:'round',diameter:saved});
    await expect(a.getByLabel('Диаметр, мм',{exact:true})).toHaveValue(String(saved));
    await a.getByRole('button',{name:'Подтвердить ростер',exact:true}).click();
    await expect.poll(()=>live.current().snapshot.armies?.[1]?.[0]?.models[1].footprint).toEqual({shape:'round',diameter:saved});
    await b.reload();
    await expect(b.getByText('На связи',{exact:true})).toBeVisible();
    const replay=await b.request.get('/api/rooms/'+live.current().code+'/replay');
    expect(replay.ok()).toBe(true);
    expect((await replay.json()).events.at(-1).after.armies[1][0].models[1].footprint.diameter).toBe(saved);
    console.log('WOLFQUAD66',JSON.stringify({explicit,diameter:saved,old}));
  });
});

for(const mode of ['guide at 12','guide outside 12','failed trigger'] as const)
test('FAQ-67 [05.04] Malevolent Souls · '+mode,async({browser,baseURL})=>{
  const plan=process.env.QA_CORE55_PLAN;
  test.skip(!plan,'Изолированный сервер с заданными гранями');
  const {writeFileSync}=await import('node:fs');
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {fightGeometryModels,engagedFightUnits,hasKeyword}=await import('@techlab/protocol');
  const make=async(name:string,model:string,count:number,weapons:string[])=>(await prepareRoster({armyData:{card:{
    name,models:{models:{bearer:{name:model,number:count,weapons:weapons.map(name=>({name,number:count}))}}},
  }}}))[0];
  const [blade,guide,rival]=await Promise.all([
    make('Wraithblades','Wraithblades',5,['Ghostaxe']),make('Spiritseer','Spiritseer',1,['Witch staff']),
    make('Screamer-Killer','Screamer-Killer',1,['Scream-Killer talons','Bio-plasmic scream']),
  ]);
  expect(blade.models[0].count).toBe(5);
  expect(blade.models[0].rules).toEqual(expect.arrayContaining(['Malevolent Souls','Psychic Guidance']));
  expect(guide.models[0].keywords.map(k=>k.toUpperCase())).toContain('PSYKER');
  const sword=blade.models[0].weapons!.findIndex(w=>w.name==='Ghostaxe');
  const talons=rival.models[0].weapons!.findIndex(w=>/talons/i.test(w.name)&&w.range===null);
  expect(blade.models[0].weapons![sword]).toMatchObject({hit:4,attacks:3});
  const s=seed([blade,guide],[rival],[23,25,25,25,25,23,26.25],{
    phase:4,active:2,firstPlayer:2,fightMovement:{...fightSteps,phase:'1:2:4'},
    armyFactions:{1:'Asuryani',2:'Tyranids'},scores:{1:cp(0),2:cp(0)},
  });
  const [hero,...rest]=s.models!;
  const enemy=rest.at(-1)!; const psyker=rest.at(-2)!;
  for(const other of rest.slice(0,-2)){other.wounds=0; other.position=null;}
  hero.wounds=1;
  const distance=mode==='guide outside 12'?12.05:12;
  const d0=baseDistance(hero,{...psyker,position:{x:hero.position!.x,y:hero.position!.y-4}});
  psyker.position!.y=hero.position!.y-(distance+4-d0);
  expect(baseDistance(hero,psyker)).toBeCloseTo(distance,6);
  expect(inMeleeRange(hero,[hero,enemy])).toBe(true);
  const succeeds=mode!=='failed trigger';
  const dice=(step:string,faces:number[])=>writeFileSync(plan!,JSON.stringify({mode,step,faces}));
  dice('incoming',[...Array(20).fill(6),1,...Array(9).fill(6),succeeds?3:2]);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const read=()=>live.current().snapshot;
    await liveOK(b,live,{type:'proposeShot',mode:'melee',attacker:enemy.id,target:hero.id,weapon:talons});
    await confirmAuditShotD(a);
    await finishAllocationsU(a,b,live);
    const candidate=(x:Snapshot)=>x.models!.find(m=>m.id===hero.id)!;
    expect(candidate(read()).wounds).toBe(0);
    expect(live.current().events.at(-1)?.label).toContain('Malevolent Souls · '+hero.id+' · D6: '+(succeeds?3:2));
    const answer={type:'proposeShot',mode:'melee',attacker:hero.id,target:enemy.id,weapon:sword};
    const tokens=[a,b].map(p=>p.getByLabel('Игровое поле').locator('[data-board-model="'+hero.id+'"]'));
    await clearAttackResults(a,b);
    if(!succeeds){
      expect(read().retainedFighters?.[hero.id]).toBeUndefined();
      for(const t of tokens) await expect(t).toHaveCount(0);
      expect(engagedFightUnits(read()).has('2-0')).toBe(false);
      await liveBlocked(a,live,answer,/атак|бой|доступ|погиб/i);
      return;
    }
    expect(read().retainedFighters?.[hero.id]).toBe('Malevolent Souls');
    for(const t of tokens) await expect(t).toBeVisible();
    expect(hasKeyword(candidate(read()).keywords,'WRAITH CONSTRUCT')).toBe(true);
    expect(fightGeometryModels(read()).find(m=>m.id===hero.id)?.wounds).toBe(1);
    expect(engagedFightUnits(read()).has('2-0')).toBe(true);
    dice('answer',[3,3,3,6,6,6,6,6,6]);
    await liveOK(a,live,answer);
    await confirmAuditShotD(b);
    await finishAllocationsU(a,b,live,2);
    const pool=read().lastShot?.dicePools?.[0];
    const hits=mode==='guide at 12'&&process.env.QA_CORE67_OLD!=='1'?3:0;
    expect(pool?.hits).toBe(hits);
    expect(read().retainedFighters?.[hero.id]).toBeUndefined();
    expect(engagedFightUnits(read()).has('2-0')).toBe(false);
    await clearAttackResults(a,b);
    for(const [i,t] of tokens.entries()){
      await expect(t).toHaveCount(0);
      const replay=await [a,b][i].request.get('/api/rooms/'+live.current().code+'/replay');
      const events=(await replay.json()).events as {after:Snapshot}[];
      const waiting=events.find(e=>e.after.retainedFighters?.[hero.id])!.after;
      expect(candidate(waiting).wounds).toBe(0);
      expect(candidate(waiting).position).toEqual(hero.position);
      expect(engagedFightUnits(waiting).has('2-0')).toBe(true);
      expect(events.at(-1)?.after.lastShot?.dicePools?.[0].hits).toBe(hits);
      expect(events.at(-1)?.after.retainedFighters?.[hero.id]).toBeUndefined();
    }
    console.log('CORE67',JSON.stringify({mode,distance,keyword:'WRAITH CONSTRUCT',kept:true,engagedBefore:true,hits,removed:true}));
  });
});
