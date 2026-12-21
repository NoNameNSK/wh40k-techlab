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

for(const mode of ['switch on death','reversed saves','keep wounded Prime','second wound kills Prime','only one wound','decline Precision','both saves pass'] as const)
test('КОР-161 [05.03, 05.04, 24.28] Precision allocation · '+mode,async({browser,baseURL})=>{
  test.setTimeout(100000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {boardModelProfile,openingRosterStratagemOptions,shootingPowerOptions,postShotStratagemPayments}=await import('@techlab/protocol');
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const card=async(name:string,...models:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];
  const [magus,garg,prime,rat]=await Promise.all([
    card('Magus',row('Magus',1,'Autopistol','Force stave')),
    card('Gargoyles',row('Gargoyles',10,'Fleshborer','Blinding venom')),
    card('Winged Tyranid Prime',row('Winged Tyranid Prime',1,'Prime talons')),
    card('Ratlings',row('Ratling Sniper',5,'Sniper rifle','Close combat weapon')),
  ]);
  const pack=missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
  const mission='no-prisoners', avenge='Avenge the Star Children';
  expect(pack.secondary.find(c=>c.id===mission)).toMatchObject({name:'No Prisoners',fixed:false});
  const common={mode:'tactical' as const,primary:'Battlefield Dominance',active:[] as string[],spent:[] as string[],earned:{},replaced:false};
  const s=seed([magus,garg,{...prime,attachedTo:1}],[rat],[],{
    phase:0,active:2,round:2,phaseOpening:'2:2:0',armyFactions:{1:'Genestealer Cults',2:'Astra Militarum'},
    rosterDetachments:{1:['Final Day'],2:[]},scores:{1:{primary:0,secondary:0,cp:3},2:{primary:0,secondary:0,cp:0}},
    missions:{pack,queued:[],players:{1:common,2:{...common,active:[mission]}}},
  },true);
  const hero=s.models!.find(m=>m.name==='Winged Tyranid Prime')!;
  const body=s.models!.filter(m=>m.name==='Gargoyles'), guard=body[0];
  const rats=s.models!.filter(m=>m.owner===2), sniper=rats[0], otherSniper=rats[1];
  const durable=mode==='keep wounded Prime'||mode==='second wound kills Prime'||mode==='both saves pass';
  const switchGroup=mode==='switch on death'||mode==='reversed saves';
  const single=mode==='only one wound', declined=mode==='decline Precision', savedBoth=mode==='both saves pass';
  const usedGuards=body.slice(0,3);
  hero.position={x:21,y:19};hero.wounds=durable?3:1;hero.angle=0;
  usedGuards.forEach((m,i)=>{m.position={x:23+i%2*1.2,y:19+Math.floor(i/2)*1.15};m.angle=0;});
  body.slice(3).forEach(m=>{m.wounds=0;m.position=null;});
  s.models!.find(m=>m.name==='Magus')!.position={x:39,y:16};
  rats.forEach((m,i)=>{m.position={x:10+1.4*(i%2),y:19+1.4*Math.floor(i/2)};m.angle=0;});
  expect(hero.id.split('-').slice(0,2)).toEqual(guard.id.split('-').slice(0,2));
  expect(boardModelProfile(s,sniper)!.weapons!.find(w=>w.name==='Sniper rifle')).toMatchObject({hit:3,strength:4,damage:2});
  expect(boardModelProfile(s,hero)).toMatchObject({save:4});
  expect(boardModelProfile(s,guard)).toMatchObject({save:6});
  const pair=mode==='reversed saves'?[6,1]:mode==='second wound kills Prime'?[1,1]:savedBoth?[6,6]:[1,6];
  const expectedHero=declined||mode==='keep wounded Prime'?1:savedBoth?3:0;
  const guardLoss=switchGroup?1:declined?2:0;
  const weapon=(m:typeof sniper)=>boardModelProfile(s,m)!.weapons!.findIndex(w=>w.name==='Sniper rifle');
  expect(weapon(otherSniper)).toBeGreaterThanOrEqual(0);
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const hp=(id:string)=>now().models!.find(m=>m.id===id)!.wounds;
    const ackOpen=async()=>{
      for(const seat of [1,2] as const)for(const o of openingRosterStratagemOptions(now(),seat))
        await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
    };
    const advance=async()=>{
      await ackOpen();
      const active=now().active===1?a:b;
      if(!now().pending)await liveOK(active,live,{type:'request'});
      for(const [i,p] of [a,b].entries()){
        const next=now().pending;
        if(next?.type==='transition'&&!next.approvals.includes((i+1) as Seat))await liveOK(p,live,{type:'approve'});
      }
    };
    await advance();await advance();
    expect([now().active,now().phase]).toEqual([2,2]);
    await ackOpen();
    for(const seat of [1,2] as const)for(const o of shootingPowerOptions(now(),seat,true))
      await liveOK(seat===1?a:b,live,{type:'useShootingPower',id:o.source.id,rule:o.rule.name});
    const skipMoves=async()=>{
      for(let i=0;i<6&&now().proximityMove?.options.length;i++){
        const x=now().proximityMove!;
        await liveOK(x.owner===1?a:b,live,{type:'skipProximityMove',unit:x.options[0].unit});
      }
    };
    writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'Core161',mode,faces:[5,5,4,single?2:4,...(single?[1]:pair),...Array(24).fill(1)]}));
    await liveOK(b,live,{type:'proposeShot',attacker:sniper.id,target:guard.id,weapon:weapon(sniper),weaponCount:1,allocatePrecision:true,
      additionalWeapons:[{attacker:otherSniper.id,target:guard.id,weapon:weapon(otherSniper),weaponCount:1}]});
    await confirmAuditShotD(a);
    await expect.poll(()=>now().attackRollWindow?.precisionTargets).toEqual([hero.id]);
    expect(now().attackRollWindow?.precisionWounds).toBe(single?1:2);
    if(mode==='switch on death'){
      const choice=b.getByRole('button',{name:/Winged Tyranid Prime.*видимая модель/});
      await expect(choice).toBeVisible();await choice.click();
      await expect.poll(()=>now().attackRollWindow?.stage).not.toBe('precision');
    }else await liveOK(b,live,{type:'resolveAttackRoll',choice:declined?'pass':{precisionTarget:hero.id}});
    await finishAllocationsU(a,b,live,1);
    const report=now().lastShot!;
    const pool=report.dicePools?.[0]!;
    console.log('CORE161_RESOLUTION',JSON.stringify({mode,losses:report.losses,saves:pool.saves,damage:pool.damage,prime:hp(hero.id),guards:usedGuards.map(m=>hp(m.id))}));
    expect(report.dicePools).toHaveLength(1);
    expect(pool).toMatchObject({weapon:'Sniper rifle',attackCounts:[1,1],wound:{threshold:3,rolls:[4,single?2:4],successes:[true,!single]}});
    expect(pool.saves?.map(x=>x.original)).toEqual(single?[1]:[...pair].sort((a,b)=>a-b));
    expect(pool.saves?.map(x=>x.threshold)).toEqual(declined?[7,7]:single?[6]:switchGroup?[6,7]:[6,6]);
    expect(pool.saves?.map(x=>x.saved)).toEqual(savedBoth?[true,true]:single?[false]:mode==='keep wounded Prime'?[false,true]:[false,false]);
    if(!declined){
      expect(pool.saves?.[0]?.id).toBe(hero.id);
      if(switchGroup){
        expect(usedGuards.map(m=>m.id)).toContain(pool.saves?.[1]?.id);
        expect(pool.damage?.map(x=>x.lost)).toEqual([1,1]);
      }else if(!single)expect(pool.saves?.[1]?.id).toBe(hero.id);
    }
    expect(hp(hero.id)).toBe(expectedHero);
    expect(usedGuards.filter(m=>hp(m.id)===0)).toHaveLength(guardLoss);
    expect(now().scores?.[2]?.secondary).toBe(0);
    await clearAttackResults(a,b);
    expect(now().postShotChoice?.some(o=>o.rule===avenge)??false).toBe(false);
    expect(postShotStratagemPayments(now(),1,hero.id,avenge)).toEqual([]);
    await skipMoves();
    for(let i=0;i<4&&now().phase!==4;i++)await advance();
    expect(now().phase).toBe(4);
    const score=await b.request.get('/api/rooms/'+live.current().code+'/secondary-scoring');
    expect(score.ok()).toBe(true);
    const calculation=(await score.json()).options.filter((x:any)=>x.card===mission);
    expect(calculation.map((x:any)=>x.points)).toEqual([]);
    expect(now().scores?.[2]?.secondary).toBe(0);
    await advance();
    for(let i=0;i<4&&now().active===2;i++)await advance();
    expect(now().active).toBe(1);
    expect(now().scores?.[2]?.secondary).toBe(0);
    expect(now().missions?.players?.[2]?.earned[mission]??0).toBe(0);
    for(const p of [a,b]){
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');expect(replay.ok()).toBe(true);
      const events=(await replay.json()).events;
      expect(events.some((e:any)=>e.after.phase===0&&e.after.active===2&&e.after.models.find((m:any)=>m.id===hero.id).wounds===(durable?3:1))).toBe(true);
      expect(events.some((e:any)=>e.after.lastShot?.sequence===1&&e.after.lastShot?.dicePools?.length===1)).toBe(true);
      expect(events.some((e:any)=>e.after.attackRollWindow?.precisionTargets?.includes(hero.id))).toBe(true);
      expect(events.at(-1).after.scores[2].secondary).toBe(0);
      expect(events.some((e:any)=>e.label.includes('Авто VP')&&e.label.includes('No Prisoners')&&e.label.includes('+2 VP'))).toBe(false);
    }
    console.log('CORE161_LAST_MODEL',JSON.stringify({mode,primeHP:hp(hero.id),guardHP:hp(guard.id),vp:now().scores![2]!.secondary,paid:false}));
  });
});
