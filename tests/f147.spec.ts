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

for(const mode of ['shoot near','shoot far','shoot near no enhancement','split near first','split far first','Overwatch near','Overwatch far','Overwatch near misses'] as const)
test('F147 Inhuman Integration · '+mode,async({browser,baseURL})=>{
 test.setTimeout(60000);
 const {prepareRoster}=await import('../apps/server/roster.ts');
 const {baseDistance,boardModelProfile,openingRosterStratagemOptions,shootingPowerOptions,manualOverwatchTargets}=await import('@techlab/protocol');
 const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number}))});
 const card=async(name:string,...models:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];
 const [neo,magus,lictor,tank,chim]=await Promise.all([
  card('Neophyte Hybrids',row('Neophyte Hybrid',1,'Autopistol','Chainsword'),row('Neophyte Hybrid',9,'Hybrid firearm','Close combat weapon')),
  card('Magus',row('Magus',1,'Autopistol','Force stave')),
  card('Lictor',row('Lictor',1,'Lictor claws and talons')),
  card('Leman Russ Battle Tank',row('Leman Russ Battle Tank',1,'Leman Russ battle cannon','Lascannon','Armoured tracks')),
  card('Chimera',row('Chimera',1,'Multi-laser','Armoured tracks')),
 ]);
 const ow=mode.startsWith('Overwatch'), split=mode.startsWith('split'), far=mode.includes('far'), enhanced=!mode.includes('no enhancement'), miss=mode.endsWith('misses');
 const active=ow?2:1, phase=ow?1:2, key='2:'+active+':'+phase;
 const s=seed([neo,{...magus,attachedTo:0,...(enhanced?{enhancements:['Inhuman Integration']}:{})},lictor],[tank,chim],[],{
  phase,round:2,active,phaseOpening:key,armyFactions:{1:'Genestealer Cults',2:'Astra Militarum'},
  rosterDetachments:{1:['Final Day'],2:[]},
  setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}}},
  scores:{1:{primary:0,secondary:0,cp:2},2:{primary:0,secondary:0,cp:0}}
 },true);
 const cult=s.models!.filter(m=>m.id.startsWith('1-0-'));
 const ally=s.models!.find(m=>m.name==='Lictor')!, [nearTarget,farTarget]=s.models!.filter(m=>m.owner===2);
 const wd=(m:typeof ally)=>boardModelProfile(s,m)?.weapons?.findIndex(w=>w.name==='Hybrid firearm')??-1;
 const [source,next]=cult.filter(m=>wd(m)>=0);
 expect(cult).toHaveLength(11);
 cult.forEach((m,i)=>{m.position={x:11-(i%3)*1.16,y:17.15+Math.floor(i/3)*1.16};m.angle=0;});
 ally.position={x:28,y:21};ally.angle=0;
 for(const [t,sign,dist] of [[nearTarget,-1,6],[farTarget,1,6.05]] as const){
  t.angle=0;let low=0,high=18;
  for(let i=0;i<50;i++){const y=(low+high)/2;t.position={x:28,y:21+sign*y}; if(baseDistance(ally,t)>dist)high=y;else low=y;}
  t.position={x:28,y:21+sign*low};expect(baseDistance(ally,t)).toBeCloseTo(dist,7);
  for(const p of [source,next]){
   expect(baseDistance(p,t)).toBeGreaterThan(12);
   expect(baseDistance(p,t)).toBeLessThan(24);
  }
 }
 expect(boardModelProfile(s,source)!.weapons![wd(source)]).toMatchObject({range:24,hit:4,attacks:1,strength:3,damage:1});
 const main=far?farTarget:nearTarget, alt=far?nearTarget:farTarget;
 const units=(m:typeof ally)=>m.id.split('-').slice(0,2).join('-');
 const attack=(m:typeof source,t=main)=>({attacker:m.id,target:t.id,weapon:wd(m),weaponCount:1});
 const faces=miss?[5]:split?(far?[6,6,1,6,6,6,1,1]:[6,6,6,1,1,6,6,1]):[6,6,6,...Array(12).fill(1)];
 // For a single attacking firearm, no extra Rapid Fire die enters this tape.
 if(!split&&!miss&&!(enhanced&&!ow&&!far))faces.splice(2,1);
 await room(browser,baseURL!,s,async(a,b,live)=>{
  const now=()=>live.current().snapshot;
  const hp=(m:typeof ally)=>now().models!.find(x=>x.id===m.id)!.wounds;
  const start=[hp(main),hp(alt)];
  for(const seat of [1,2] as const)for(const o of openingRosterStratagemOptions(now(),seat))
    await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
  if(ow){
   const declare={type:'declareOverwatch',id:source.id,externalTarget:units(main)};
   await liveBlocked(a,live,declare,/Fire Overwatch|недоступ/i);
   await liveOK(b,live,{type:'request'});
   await liveOK(a,live,{type:'react'});
   expect(manualOverwatchTargets(now(),now().models!.find(m=>m.id===source.id)!).map(m=>units(m))).toContain(units(main));
  }else for(const o of shootingPowerOptions(now(),1,true))
    await liveOK(a,live,{type:'useShootingPower',id:o.source.id,rule:o.rule.name});
  writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'F147',mode,faces}));
  const exp=split?(far?[1,2]:[2,1]):[miss?0:enhanced&&!ow&&!far?2:1];
  await liveOK(a,live,{type:'proposeShot',...attack(source),...(ow?{overwatch:true}:split?{additionalWeapons:[attack(next,alt)]}:{})});
  await confirmAuditShotD(b); await finishAllocationsU(a,b,live,1);
  const last=now().lastShot!, pools=last.dicePools!;
  console.log('F147',mode,JSON.stringify({pools,hp:[hp(main),hp(alt)],cp:now().scores?.[1]?.cp}));
  expect(pools).toHaveLength(exp.length);
  for(const [i,p] of pools.entries()){
    expect(p).toMatchObject({weapon:'Hybrid firearm',attackCounts:[1],hit:{rolls:[miss?5:6],threshold:ow?6:p.target==='Leman Russ Battle Tank'?3:4,successes:[!miss]},
      extraHits:Math.max(0,exp[i]-1)});
    expect(p.wound.rolls).toEqual(Array(exp[i]).fill(6));
    expect(p.damage.map(x=>x.lost)).toEqual(Array(exp[i]).fill(1));
  }
  expect([hp(main),hp(alt)]).toEqual([start[0]-exp[0],start[1]-(exp[1]??0)]);
  expect(now().scores?.[1]?.cp).toBe(ow?1:2);
  for(const page of [a,b]){
   const r=await page.request.get('/api/rooms/'+live.current().code+'/replay');expect(r.ok()).toBe(true);
   const events=(await r.json()).events;
   expect(events.find((e:any)=>e.after.lastShot?.sequence===1)?.after.lastShot.dicePools).toEqual(pools);
  }
 });
});
