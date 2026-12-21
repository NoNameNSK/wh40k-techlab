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
    await expect(p.getByText('На связи',{exact:true})).toBeVisible({timeout:15000});
    await expect(q.getByText('На связи',{exact:true})).toBeVisible({timeout:15000});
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

for(const mode of ['strength on','strength off','AP on','AP off','wrong detachment','ranged strength exclusion','ranged AP exclusion','extra on','extra off'])
test('F146 Vanguard Tyrant · '+mode,async({browser,baseURL})=>{
 test.setTimeout(50000);
 const {prepareRoster}=await import('../apps/server/roster.ts');
 const {baseDistance,boardModelProfile,openingRosterStratagemOptions,shootingPowerOptions}=await import('@techlab/protocol');
 const ranged=mode.startsWith('ranged'), extra=mode.startsWith('extra'), wrong=mode==='wrong detachment';
 const enhanced=!mode.endsWith('off'), boost=enhanced&&!wrong&&!ranged;
 const atk=extra?'Monstrous Scything Talons':ranged?'Stranglethorn Cannon':'Tyrant Talons';
 const card=async(name:string,model:string,weapons:string[])=>(await prepareRoster({armyData:{card:{name,models:{models:{m:{name:model,number:1,weapons:weapons.map(name=>({name,number:1}))}}}}}}))[0];
 const [wing, sentinel, magus]=await Promise.all([
   card('Winged Hive Tyrant','Winged Hive Tyrant',['Tyrant Talons',extra?'Monstrous Scything Talons':'Stranglethorn Cannon']),
   card('Armoured Sentinels','Armoured Sentinel',['Multi-laser','Close combat weapon']),
   card('Magus','Magus',['Autopistol','Force stave'])
 ]);
 const phase=ranged?2:4, active=1, key='2:'+active+':'+phase;
 const s=seed([{...wing,...(enhanced?{enhancements:['Vanguard Tyrant']}:{})},magus],[sentinel],[20,7,ranged?34:23.35],{
  phase,active,round:2,phaseOpening:key,armyFactions:{1:'Genestealer Cults',2:'Astra Militarum'},
  rosterDetachments:{1:[wrong?'Host of Ascension':'Final Day'],2:[]},
  scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:0}},
  setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}}},
  fightMovement:{phase:key,pileIn:{passes:[1,2],moved:[]},consolidate:{passes:[],moved:[]}}
 },true);
 const [a0,,b0]=s.models!;
 expect(baseDistance(a0,b0)).toBeCloseTo(ranged?11.244:0.594,2);
 expect(boardModelProfile(s,b0)).toMatchObject({toughness:8,save:2,wounds:7});
 const w=boardModelProfile(s,a0)!.weapons!, index=(n:string)=>w.findIndex(x=>x.name===n);
 const wi=index(atk), p=w[wi], n=p.attacks as number;
 expect(p).toMatchObject({attacks:ranged||extra?4:5,hit:2,strength:ranged||boost?8:7,ap:boost?-3:-2,damage:2});
 if(extra)expect(p.keywords).toContain('Extra Attacks');
 const isAP=mode.startsWith('AP')||mode.includes('ranged AP');
 const die=isAP?6:ranged?3:4, save=isAP?4:1, hp=boost?5:7;
 await room(browser,baseURL!,s,async(a,b,live)=>{
  const now=()=>live.current().snapshot;
  for(const seat of [1,2] as const)for(const o of openingRosterStratagemOptions(now(),seat))
    await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
  if(!ranged)await liveOK(a,live,{type:'markForTimedEffect',id:a0.id,rule:'Paroxysm',});
  else for(const o of shootingPowerOptions(now(),1,true))
    await liveOK(a,live,{type:'useShootingPower',id:o.source.id,rule:o.rule.name});
  // Extra Attacks travel with the separately equipped primary melee profile.
  const faces=[...(extra?Array(5).fill(1):[]),2,...Array(n-1).fill(1),die,...(ranged&&!isAP?[3,3]:[save]),...Array(15).fill(1)];
  writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'F146',mode,faces}));
  const action={type:'proposeShot',mode:ranged?'shooting':'melee',attacker:a0.id,target:b0.id,weapon:extra?index('Tyrant Talons'):wi};
  await liveOK(a,live,{...action,...(ranged?{mode:undefined,weaponCount:1}:extra?{additionalWeapons:[{attacker:a0.id,target:b0.id,weapon:wi}]}:{})});
  await confirmAuditShotD(b); await finishAllocationsU(a,b,live,1);
  const pools=now().lastShot?.dicePools!, pool=pools[0];
  console.log('F146',mode,JSON.stringify({pools,hp:now().models!.find(m=>m.id===b0.id)!.wounds}));
  expect(pools).toHaveLength(1);
  expect(pool.attackCounts).toEqual(extra?[5,4]:[n]);
  expect(pool.hit.rolls).toEqual(faces.slice(0,n+(extra?5:0)));
  expect(pool.weapon).toBe(extra?'Tyrant Talons':atk);
  expect(pool.damage.map(x=>x.lost)).toEqual(boost?[2]:[]);
  expect(pool.wound).toMatchObject({threshold:ranged||boost?4:5,rolls:[die],successes:[isAP||boost]});
  expect(pool.saves?.map(x=>[x.original,x.threshold,x.saved])??[]).toEqual(isAP||boost?[[save,boost?5:4,isAP&&!boost]]:[]);
  expect(now().models!.find(m=>m.id===b0.id)!.wounds).toBe(hp);
  for(const reader of [a,b]){
   const r=await reader.request.get('/api/rooms/'+live.current().code+'/replay');expect(r.ok()).toBe(true);
   expect((await r.json()).events.some((e:any)=>e.after.lastShot?.sequence===1&&
      e.after.models.find((m:any)=>m.id===b0.id).wounds===hp)).toBe(true);
  }
 });
});
