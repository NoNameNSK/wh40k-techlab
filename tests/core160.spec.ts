import { writeFileSync } from "node:fs";
import pg from 'pg';
import { expect, test, type Page, type Browser } from '@playwright/test';
import { initial, type Roster, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { connect } from './room-client';

test.skip(process.env.TECHLAB_CORE_BROWSER_AUDIT !== '1', 'Requires isolated browser audit configuration and database');

const plain = { id:'core-audit', name:'Core rules board', terrain:[],objectives:[] };

function seed(one:Roster,two:Roster, positions:number[], patch:Partial<Snapshot> = {}, registerDetachments=false) {
  let state=applyAction(initial,[],1,{type:'setRoster',roster:one,
    ...(registerDetachments?{detachments:patch.rosterDetachments?.[1],armyFaction:patch.armyFactions?.[1]}:{})}).state;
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
async function clearAttackResults(a:Page,b:Page){
  for(const p of [a,b]){
    const report=p.getByRole('dialog',{name:'Результат атаки',exact:true});
    if(await report.isVisible())await report.getByRole('button',{name:'Закрыть',exact:true}).click();
  }
}
async function confirmAuditShotD(defender:Page) {
  const dialog=defender.getByRole('dialog');
  const reroll=dialog.getByRole('checkbox',{name:/Предлагать Command Re-roll/});
  if(await reroll.isVisible())await reroll.uncheck();
  await dialog.getByRole('button',{name:'Подтвердить',exact:true}).click();
}
async function confirmAuditTwinLinked(page:Page,live:Awaited<ReturnType<typeof connect>>){
  const window=live.current().snapshot.attackRollWindow!;
  const indices=window.rerollDice!.filter(d=>d.failed).map(d=>d.index);
  await liveOK(page,live,{type:'resolveAttackRoll',choice:indices.length?{rerollIndices:indices}:'keep'});
}
async function finishAllocationsU(a:Page,b:Page,live:Awaited<ReturnType<typeof connect>>,sequence=1){
  // The browser confirmation click can resolve before the observer receives the new snapshot.
  await expect.poll(()=>!!live.current().snapshot.attackRollWindow ||
    (live.current().snapshot.lastShot?.sequence??0)>=sequence).toBe(true);
  for(let i=0;i<18&&(live.current().snapshot.lastShot?.sequence??0)<sequence;i++){
    const w=live.current().snapshot.attackRollWindow;
    if(w?.stage==='casualty')await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:{casualtyTarget:w.casualtyTargets![0]}});
    else if(w?.stage==='lethalHits')await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:{lethalAutoWounds:w.lethalCriticalHits}});
    else if(w?.rule==='Twin-linked')await confirmAuditTwinLinked(w.owner===1?a:b,live);
    else if(w)await liveOK(w.owner===1?a:b,live,{type:'resolveAttackRoll',choice:'pass'});
    else break;
  }
  await expect.poll(()=>live.current().snapshot.lastShot?.sequence).toBe(sequence);
}

const modes=['sees first','sees second','sees both','neither sees','decline allocation','other pool only','mixed precision sees'] as const;
for(const mode of modes)test('КОР-160 [04.03.01, 24.28] Precision · '+mode,async({browser,baseURL})=>{
  test.setTimeout(90000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {boardModelProfile,openingRosterStratagemOptions,shootingPowerOptions,visibleToShooter}=await import('@techlab/protocol');
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const card=async(name:string,...models:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];
  const mixed=mode==='other pool only'||mode==='mixed precision sees';
  const [magus,garg,prime,rat]=await Promise.all([
    card('Magus',row('Magus',1,'Autopistol','Force stave')),
    card('Gargoyles',row('Gargoyles',10,'Fleshborer','Blinding venom')),
    card('Winged Tyranid Prime',row('Winged Tyranid Prime',1,'Prime talons')),
    mixed?card('Eliminator Squad',row('Eliminator Sergeant',1,...(mode==='other pool only'?['Las fusil','Ceramite fists']:['Bolt sniper rifle','Ceramite fists'])),
      row('Eliminator',1,...(mode==='other pool only'?['Bolt sniper rifle','Ceramite fists']:['Las fusil','Ceramite fists'])),row('Eliminator',1,'Las fusil','Ceramite fists')):
      card('Ratlings',row('Ratling Sniper',5,'Sniper rifle','Close combat weapon')),
  ]);
  const s=seed([magus,garg,{...prime,attachedTo:1}],[rat],[],{
    phase:2,active:2,round:2,phaseOpening:'2:2:2',armyFactions:{1:'Genestealer Cults',2:mixed?'Adeptus Astartes':'Astra Militarum'},
    rosterDetachments:{1:['Final Day'],2:[]},scores:{1:{primary:0,secondary:0,cp:3},2:{primary:0,secondary:0,cp:0}},
  },true);
  const hero=s.models!.find(m=>m.name==='Winged Tyranid Prime')!;
  const body=s.models!.filter(m=>m.name==='Gargoyles'), guard=body[0];
  const rats=s.models!.filter(m=>m.owner===2), A=rats[0], B=rats[1];
  const place=(m:typeof A,x:number,y:number)=>{m.position={x,y};m.angle=0;};
  place(hero,22,22);hero.wounds=1;
  place(guard,22,19.25);guard.wounds=1;
  body.slice(1).forEach(m=>{m.wounds=0;m.position=null;});
  place(s.models!.find(m=>m.name==='Magus')!,38,12);
  rats.forEach((m,i)=>place(m,10,[15.6,22.1,17.25,18.9,20.55][i]));
  if(mixed){place(B,10,22.65);place(rats[2],10,18.9);}
  if(mode==='neither sees'){place(A,11.5,22.1);place(rats[2],9.1,20.6);place(rats[3],11,20.4);place(rats[4],10,19.1);}
  const lip=mixed?21.05:21.22;
  const outline=[{x:17.2,y:lip},{x:18.1,y:lip},{x:18.1,y:25.5},{x:17.2,y:25.5}];
  if(mode!=='sees both')
    s.layout={...plain,terrainAreas:[outline],terrain:[{name:'QA opaque screen',category:'light',height:6,polygon:outline,platforms:[]}]};
  const shotOrder=mode==='sees second'||mode==='other pool only'?[B,A]:[A,B];
  const sight=shotOrder.map(m=>({by:m.id,guard:visibleToShooter(s,m,guard),prime:visibleToShooter(s,m,hero)}));
  console.log('CORE160_SIGHT',mode,JSON.stringify(sight));
  expect(sight.map(x=>x.guard)).toEqual([true,true]);
  expect(sight.map(x=>x.prime)).toEqual(mode==='neither sees'?[false,false]:mode==='sees both'?[true,true]:
    mode==='sees second'||mode==='other pool only'?[false,true]:[true,false]);
  const weapon=(m:typeof A,n?:string)=>boardModelProfile(s,m)!.weapons!.findIndex(w=>w.name.toLowerCase()===(n??'Sniper rifle').toLowerCase());
  const [first,second]=shotOrder;
  const firstW=mixed?weapon(first,'Bolt sniper rifle'):weapon(first);
  const secondW=mixed?weapon(second,'Las fusil'):weapon(second);
  expect(boardModelProfile(s,first)!.weapons![firstW]).toMatchObject({hit:3,strength:mixed?6:4,damage:mixed?3:2});
  expect(secondW).toBeGreaterThanOrEqual(0);
  const available=mode!=='neither sees'&&mode!=='other pool only';
  const picked=available&&mode!=='decline allocation';
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const model=(id:string)=>now().models!.find(m=>m.id===id)!;
    for(const seat of [1,2] as const)for(const o of openingRosterStratagemOptions(now(),seat))
      await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
    for(const seat of [1,2] as const)for(const o of shootingPowerOptions(now(),seat,true))
      await liveOK(seat===1?a:b,live,{type:'useShootingPower',id:o.source.id,rule:o.rule.name});
    writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'Core160',mode,faces:mixed?[5,4,1,1,...Array(20).fill(1)]:[5,5,4,2,1,...Array(20).fill(1)]}));
    await liveOK(b,live,{type:'proposeShot',attacker:first.id,target:guard.id,weapon:firstW,weaponCount:1,allocatePrecision:true,
      additionalWeapons:[{attacker:second.id,target:guard.id,weapon:secondW,weaponCount:1}]});
    await confirmAuditShotD(a);
    if(available){
      await expect.poll(()=>now().attackRollWindow?.precisionTargets).toEqual([hero.id]);
      expect(now().attackRollWindow?.precisionWounds).toBe(1);
      if(mode==='sees second'){
        const choice=b.getByRole('button',{name:/Winged Tyranid Prime.*видимая модель/});
        await expect(choice).toBeVisible();
        await choice.click();
        await expect.poll(()=>now().attackRollWindow?.stage).not.toBe("precision");
      } else if(picked)await liveOK(b,live,{type:'resolveAttackRoll',choice:{precisionTarget:hero.id}});
      else await liveOK(b,live,{type:'resolveAttackRoll',choice:'pass'});
    }else{
      await expect.poll(()=>!!now().attackRollWindow||now().lastShot?.sequence===1).toBe(true);
      expect(now().attackRollWindow?.precisionTargets).toBeUndefined();
    }
    await finishAllocationsU(a,b,live);
    const pools=now().lastShot?.dicePools??[];
    if(mixed){
      expect(pools[0]?.weapon).toMatch(/Bolt sniper rifle/i);
      expect(pools[0]?.damage).toMatchObject([{id:picked?hero.id:guard.id,rolled:3,lost:1,mortal:false}]);
      if(picked){expect(pools).toHaveLength(2);expect(pools[1]?.weapon).toMatch(/Las fusil/i);
        expect(pools[1]?.hit).toMatchObject({rolls:[1],successes:[false]});}
    }else{
      expect(pools).toHaveLength(1);
      expect(pools[0]).toMatchObject({weapon:'Sniper rifle',attackCounts:[1,1],
        wound:{threshold:3,rolls:[4,2],successes:[true,false]},
        damage:[{id:picked?hero.id:guard.id,rolled:2,lost:1,mortal:false}]});
    }
    expect([model(hero.id).wounds,model(guard.id).wounds]).toEqual(picked?[0,1]:[1,0]);
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+(picked?guard.id:hero.id)+'"]')).toBeVisible();
      const res=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(res.ok()).toBe(true);
      const events=(await res.json()).events;
      expect(events.some((e:any)=>e.after.attackRollWindow?.precisionTargets?.includes(hero.id))).toBe(available);
      expect(events.at(-1).after.models.find((m:any)=>m.id===(picked?hero.id:guard.id)).wounds).toBe(0);
    }
    console.log('CORE160_RESULT',JSON.stringify({mode,sight,picked,ordered:shotOrder.map(m=>m.id),hit:now().lastShot?.dicePools?.[0]?.hit,
      prime:model(hero.id).wounds,guard:model(guard.id).wounds}));
  });
});
