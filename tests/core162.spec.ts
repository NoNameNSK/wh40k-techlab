import { readFileSync, writeFileSync } from "node:fs";
import pg from 'pg';
import { expect, test, type Page, type Browser } from '@playwright/test';
import { initial, missionPack, type Roster, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { connect } from './room-client';

test.skip(process.env.TECHLAB_CORE_BROWSER_AUDIT !== '1', 'Requires isolated browser audit configuration and database');

const profile = (name: string, keywords: string[], extras: Partial<Roster[number]['models'][number]> = {}): Roster[number] =>
  ({name, models:[{name,count:1,movement:8,wounds:8,oc:2,save:3,toughness:5,leadership:7,keywords,footprint:{shape:'round',diameter:25.4},...extras}]});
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

for(const mode of ['bike first','quad first','injured quad first','no Precision quad first','two healthy bikes three wounds'] as const)
test('КОР-162 [05.03, 05.04, 24.28] Precision порядок телохранителей · '+mode,async({browser,baseURL})=>{
  test.setTimeout(65000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {boardModelProfile,openingRosterStratagemOptions,shootingPowerOptions}=await import('@techlab/protocol');
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number}))});
  const card=async(name:string,...models:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];
  const [rat,bikes,alphus]=await Promise.all([
    card('Ratlings',row('Ratling Sniper',5,'Sniper rifle','Close combat weapon')),
    card('Atalan Jackals',row('Atalan Jackal',4,'Atalan small arms','Close combat weapon'),row('Atalan Wolfquad',1,'Atalan small arms','Heavy stubber','Close combat weapon')),
    card('Jackal Alphus',row('Jackal Alphus',1,'Autopistol','Cult sniper rifle','Close combat weapon')),
  ]);
  expect(bikes.models.map(m=>[m.count,m.toughness,m.wounds,m.save])).toEqual([[4,4,2,5],[1,4,4,5]]);
  expect(alphus.models[0].keywords).toContain('CHARACTER');
  const injured=mode==='injured quad first', no=mode.startsWith('no Precision'), three=mode.startsWith('two healthy'), quadFirst=injured||no||mode==='quad first';
  const s=seed([rat],[bikes,{...alphus,attachedTo:0}],[],{
    phase:2,active:1,round:2,phaseOpening:'2:1:2',armyFactions:{1:'Astra Militarum',2:'Genestealer Cults'},
    scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:0}},
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}}},
  });
  const rats=s.models!.filter(m=>m.owner===1);
  const body=s.models!.filter(m=>m.name==='Atalan Jackal'), [bike,bike2]=body;
  const quad=s.models!.find(m=>m.name==='Atalan Wolfquad')!, head=s.models!.find(m=>m.name==='Jackal Alphus')!;
  expect(body).toHaveLength(4);
  expect(head.id.split('-').slice(0,2)).toEqual(bike.id.split('-').slice(0,2));
  expect(quad.id.split('-').slice(0,2)).toEqual(bike.id.split('-').slice(0,2));
  expect(boardModelProfile(s,head)).toMatchObject({save:5});
  rats.forEach((m,i)=>{m.position={x:9+1.4*(i%2),y:18+1.4*Math.floor(i/2)};m.angle=0;});
  bike.position={x:23,y:19};bike.angle=0;
  body.slice(1).forEach(m=>{m.position=null;m.wounds=0;});
  if(three){bike2.position={x:23,y:22};bike2.wounds=2;bike2.angle=0;}
  quad.position={x:25.6,y:19};quad.angle=0;quad.wounds=injured?3:4;
  head.position={x:25.6,y:22};head.wounds=1;head.angle=0;
  const n=three?3:2;
  const wi=(m:typeof bike)=>boardModelProfile(s,m)!.weapons!.findIndex(w=>w.name==='Sniper rifle');
  expect(boardModelProfile(s,rats[0])!.weapons![wi(rats[0])]).toMatchObject({strength:4,damage:2,ap:-2});
  const expectedOrder=quadFirst?[quad.id,bike.id,head.id]:[bike.id,quad.id,head.id];
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    for(const seat of [1,2] as const)for(const o of openingRosterStratagemOptions(now(),seat))
      await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
    for(const o of shootingPowerOptions(now(),1,true))
      await liveOK(a,live,{type:'useShootingPower',id:o.source.id,rule:o.rule.name});
    writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'Core162',mode,
      faces:[...Array(n).fill(5),...Array(n).fill(6),...Array(n).fill(1),...Array(10).fill(1)]}));
    const selection=(m:typeof bike)=>({attacker:m.id,target:bike.id,weapon:wi(m),weaponCount:1});
    await liveOK(a,live,{type:'proposeShot',...selection(rats[0]),allocatePrecision:true,additionalWeapons:rats.slice(1,n).map(selection)});
    const pending=now().pending;
    expect(pending?.type).toBe('shot');
    const groups=pending?.type==='shot'?pending.defenceGroups!:[];
    expect(groups.map(g=>[g.id,g.priority])).toEqual(injured?[[quad.id,0],[bike.id,1],[head.id,2]]:
      [[bike.id,1],[quad.id,1],[head.id,2]]);
    const chosen=b.getByRole('group',{name:'Порядок групп защиты'});
    await expect(chosen.getByRole('listitem')).toHaveCount(3);
    if(injured) await liveBlocked(b,live,{type:'approve',allocationOrder:[bike.id,quad.id,head.id]},/приоритет распределения/i);
    if(quadFirst&&!injured)await chosen.getByRole('button',{name:'Выше',exact:true}).click();
    await confirmAuditShotD(b);
    await expect.poll(()=>now().attackRollWindow?.precisionTargets).toEqual([head.id]);
    const option=a.getByRole('button',{name:/Jackal Alphus.*видимая модель/});
    if(no)await liveOK(a,live,{type:'resolveAttackRoll',choice:'pass'});
    else {await expect(option).toBeVisible();await option.click();await expect.poll(()=>now().attackRollWindow?.stage).not.toBe('precision');}
    await finishAllocationsU(a,b,live,1);
    const last=now().lastShot!, pool=last.dicePools![0];
    const hp=(id:string)=>now().models!.find(m=>m.id===id)!.wounds;
    const losses=no?[quad.id,quad.id]:quadFirst?[head.id,quad.id]:three?[head.id,bike.id,bike2.id]:[head.id,bike.id];
    console.log('CORE162',JSON.stringify({mode,groups,order:last.allocationOrder,saves:pool.saves,damage:pool.damage,hp:[hp(head.id),hp(bike.id),hp(quad.id)]}));
    expect(last.allocationOrder).toEqual(expectedOrder);
    expect(last.dicePools).toHaveLength(1);
    expect(pool.wound).toMatchObject({threshold:4,rolls:Array(n).fill(6),successes:Array(n).fill(true)});
    expect(pool.saves.map(x=>x.id)).toEqual(losses);
    expect(pool.saves.map(x=>[x.original,x.threshold,x.saved])).toEqual(Array(n).fill([1,7,false]));
    expect(pool.damage.map(x=>x.lost)).toEqual(no?[2,2]:three?[1,2,2]:[1,2]);
    expect([hp(head.id),hp(bike.id),hp(quad.id)]).toEqual([no?1:0,quadFirst?2:0,no?0:injured?1:quadFirst?2:4]);
    if(three)expect(hp(bike2.id)).toBe(0);
    for(const p of [a,b]){
      const r=await p.request.get('/api/rooms/'+live.current().code+'/replay');expect(r.ok()).toBe(true);
      const events=(await r.json()).events;
      const e=events.find((entry:any)=>entry.after.lastShot?.sequence===1);
      expect(e.after.lastShot.allocationOrder).toEqual(expectedOrder);
      expect(e.after.lastShot.dicePools[0].saves).toEqual(pool.saves);
      expect(e.after.models.find((m:any)=>m.id===quad.id).wounds).toBe(hp(quad.id));
    }
  });
});
