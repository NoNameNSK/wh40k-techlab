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
