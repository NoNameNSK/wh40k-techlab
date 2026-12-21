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

for(const mode of ['healthy Support selected','wounded Leader selected','no Precision','no Precision single bodyguard'] as const)
test('КОР-163 [05.03, 05.04, 19.01, 24.28] Leader and Support · '+mode,async({browser,baseURL})=>{
  test.setTimeout(65000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {boardModelProfile,openingRosterStratagemOptions,shootingPowerOptions}=await import('@techlab/protocol');
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number}))});
  const card=async(name:string,...ms:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
  const [snipers,inter,captain,apothecary]=await Promise.all([
    card('Eliminator Squad',row('Eliminator Sergeant',1,'Bolt sniper rifle','Ceramite fists'),row('Eliminator',2,'Bolt sniper rifle','Ceramite fists')),
    card('Intercessor Squad',row('Intercessor Sergeant',1,'Bolt rifle','Close combat weapon'),row('Intercessor',4,'Bolt rifle','Close combat weapon')),
    card('Captain',row('Captain',1,'Bolt pistol','Master-crafted bolter','Master-crafted power weapon')),
    card('Apothecary',row('Apothecary',1,'Absolvor bolt pistol','Reductor pistol','Close combat weapon')),
  ]);
  expect(captain.models[0].rules).toContain('Leader');
  expect(apothecary.models[0].rules).toContain('Support');
  const s=seed([snipers],[inter,{...apothecary,attachedTo:0},{...captain,attachedTo:0}],[],{
    phase:2,active:1,round:2,phaseOpening:'2:1:2',armyFactions:{1:'Adeptus Astartes',2:'Adeptus Astartes'},
    scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:0}},
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}}},
  });
  const shooters=s.models!.filter(m=>m.owner===1);
  const guard=s.models!.filter(m=>m.owner===2&&m.name.startsWith('Intercessor'));
  const [g1,g2,g3]=guard;
  const doc=s.models!.find(m=>m.name==='Apothecary')!, boss=s.models!.find(m=>m.name==='Captain')!;
  expect(guard).toHaveLength(5);
  const unit=(id:string)=>id.split('-').slice(0,2).join('-');
  expect([unit(boss.id),unit(doc.id)]).toEqual([unit(g1.id),unit(g1.id)]);
  expect([doc.maxWounds,boss.maxWounds]).toEqual([4,5]);
  shooters.forEach((m,i)=>{m.position={x:9+1.8*(i%2),y:18+1.8*Math.floor(i/2)};m.angle=0;});
  [g1,g2,g3,doc,boss].forEach((m,i)=>{m.position={x:23+1.8*(i%2),y:17+1.8*Math.floor(i/2)};m.angle=0;});
  const oneGuard=mode.endsWith('single bodyguard');
  guard.slice(oneGuard?1:3).forEach(m=>{m.position=null;m.wounds=0;});
  boss.wounds=1;
  const docFirst=mode.startsWith('healthy'), no=mode.startsWith('no');
  const n=mode.startsWith('wounded')?2:3;
  const wi=(m:typeof g1)=>boardModelProfile(s,m)!.weapons!.findIndex(w=>w.name==='Bolt sniper rifle');
  expect(boardModelProfile(s,shooters[0])!.weapons![wi(shooters[0])]).toMatchObject({strength:6,damage:3,ap:-2});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    for(const seat of [1,2] as const)for(const o of openingRosterStratagemOptions(now(),seat))
      await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
    for(const o of shootingPowerOptions(now(),1,true))
      await liveOK(a,live,{type:'useShootingPower',id:o.source.id,rule:o.rule.name});
    writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'Core163',mode,faces:[...Array(n).fill(5),...Array(n).fill(6),...Array(15).fill(1)]}));
    const select=(m:typeof g1)=>({attacker:m.id,target:g1.id,weapon:wi(m),weaponCount:1});
    await liveOK(a,live,{type:'proposeShot',...select(shooters[0]),allocatePrecision:true,additionalWeapons:shooters.slice(1,n).map(select)});
    const p=now().pending;
    expect(p?.type).toBe('shot');
    const groups=p?.type==='shot'?p.defenceGroups!:[], gid=groups[0].id;
    expect(groups.map(g=>[g.id,g.priority])).toEqual([[gid,1],[boss.id,2],[doc.id,3]]);
    await expect(b.getByRole('group',{name:'Порядок групп защиты'}).getByRole('listitem')).toHaveCount(3);
    await liveBlocked(b,live,{type:'approve',allocationOrder:[gid,doc.id,boss.id]},/приоритет распределения/i);
    await confirmAuditShotD(b);
    await expect.poll(()=>[...(now().attackRollWindow?.precisionTargets??[])].sort()).toEqual([boss.id,doc.id].sort());
    if(no)await liveOK(a,live,{type:'resolveAttackRoll',choice:'pass'});
    else {
      const option=a.getByRole('button',{name:docFirst?/Apothecary.*видимая модель/:/Captain.*видимая модель/});
      await expect(option).toBeVisible();await option.click();await expect.poll(()=>now().attackRollWindow?.stage).not.toBe('precision');
    }
    await finishAllocationsU(a,b,live,1);
    const last=now().lastShot!,pool=last.dicePools![0];
    const hp=(id:string)=>now().models!.find(m=>m.id===id)!.wounds;
    const saveIDs=pool.saves.map(x=>x.id);
    const lost=pool.damage.map(x=>x.lost);
    console.log('CORE163',JSON.stringify({mode,groups,order:last.allocationOrder,saves:pool.saves,damage:pool.damage,hp:[hp(boss.id),hp(doc.id),...guard.slice(0,3).map(m=>hp(m.id))]}));
    expect(last.allocationOrder).toEqual([gid,boss.id,doc.id]);
    expect(last.dicePools).toHaveLength(1);
    expect(pool.wound).toMatchObject({threshold:3,rolls:Array(n).fill(6),successes:Array(n).fill(true)});
    expect(pool.saves.map(x=>x.threshold)).toEqual(oneGuard?[5,4,5]:no?[5,5,5]:docFirst?[5,5,5]:[4,5]);
    if(oneGuard)expect(saveIDs).toEqual([g1.id,boss.id,doc.id]);
    else expect(saveIDs.slice(0,no?0:docFirst?2:1)).toEqual(no?[]:docFirst?[doc.id,doc.id]:[boss.id]);
    if(!oneGuard)expect(saveIDs.slice(no?0:docFirst?2:1).every(id=>[g1.id,g2.id,g3.id].includes(id))).toBe(true);
    expect(lost).toEqual(oneGuard?[2,1,3]:no?[2,2,2]:docFirst?[3,1,2]:[1,2]);
    expect([hp(boss.id),hp(doc.id)]).toEqual(oneGuard?[0,1]:no?[1,4]:docFirst?[1,0]:[0,4]);
    for(const page of [a,b]){
      const r=await page.request.get('/api/rooms/'+live.current().code+'/replay');expect(r.ok()).toBe(true);
      const e=(await r.json()).events.find((entry:any)=>entry.after.lastShot?.sequence===1);
      expect(e.after.lastShot.dicePools[0].saves).toEqual(pool.saves);
      expect(e.after.models.find((m:any)=>m.id===doc.id).wounds).toBe(hp(doc.id));
    }
  });
});
