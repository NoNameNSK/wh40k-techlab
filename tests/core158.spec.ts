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

for(const mode of ['sniper only','sniper then tankstopper','tankstopper then sniper','sniper then tankstopper rolls 2','tankstopper then sniper rolls 4'] as const)
test('КОР-158 [19.02] Single activation destroys attached unit · '+mode,async({browser,baseURL})=>{
  test.setTimeout(100000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {boardModelProfile,openingRosterStratagemOptions,shootingPowerOptions,postShotStratagemPayments}=await import('@techlab/protocol');
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const card=async(name:string,...models:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];
  const [magus,garg,prime,rat]=await Promise.all([
    card('Magus',row('Magus',1,'Autopistol','Force stave')),
    card('Gargoyles',row('Gargoyles',10,'Fleshborer','Blinding venom')),
    card('Winged Tyranid Prime',row('Winged Tyranid Prime',1,'Prime talons')),
    card('Ratlings',row('Ratling Sniper',9,'Sniper rifle','Close combat weapon'),row('Ratling Sniper',1,'Tankstopper rifle','Close combat weapon')),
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
  const rats=s.models!.filter(m=>m.owner===2), sniper=rats[0], tankstopper=rats.find(m=>boardModelProfile(s,m)?.weapons?.some(w=>w.name==='Tankstopper rifle'))!;
  hero.position={x:21,y:19};hero.wounds=1;hero.angle=0;
  guard.position={x:23.3,y:19};guard.angle=0;guard.wounds=1;
  body.slice(1).forEach(m=>{m.wounds=0;m.position=null;});
  s.models!.find(m=>m.name==='Magus')!.position={x:39,y:16};
  rats.forEach((m,i)=>{m.position={x:10+1.4*(i%2),y:19+1.4*Math.floor(i/2)};m.angle=0;});
  expect(hero.id.split('-').slice(0,2)).toEqual(guard.id.split('-').slice(0,2));
  expect(boardModelProfile(s,sniper)!.weapons!.find(w=>w.name==='Sniper rifle')).toMatchObject({hit:3,strength:4,damage:2});
  const two=mode!=='sniper only', whole=two&&!mode.includes('rolls');
  expect(tankstopper).toBeTruthy();
  const starting=mode.startsWith('tankstopper')?tankstopper:sniper;
  const ending=starting===sniper?tankstopper:sniper;
  const weapon=(m:typeof sniper)=>boardModelProfile(s,m)!.weapons!.findIndex(w=>w.name===(m===sniper?'Sniper rifle':'Tankstopper rifle'));
  console.log('CORE158_PROFILES',JSON.stringify([weapon(sniper),boardModelProfile(s,sniper)!.weapons![weapon(sniper)],weapon(tankstopper),boardModelProfile(s,tankstopper)!.weapons![weapon(tankstopper)]]));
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
    writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'Core158',mode,faces:starting===tankstopper?[5,5,1,3,5,whole?5:4,1,...Array(24).fill(1)]:[5,5,1,5,whole?5:2,1,3,...Array(24).fill(1)]}));
    await liveOK(b,live,{type:'proposeShot',attacker:starting.id,target:guard.id,weapon:weapon(starting),weaponCount:1,
      ...(two?{additionalWeapons:[{attacker:ending.id,target:guard.id,weapon:weapon(ending),weaponCount:1}]}:{})});
    await confirmAuditShotD(a);
    await finishAllocationsU(a,b,live,1);
    const report=now().lastShot!;
    console.log('CORE158_RESOLUTION',JSON.stringify({mode,losses:report.losses,destroyed:report.destroyed,pools:report.dicePools?.map(p=>({hit:p.hit,wound:p.wound,saves:p.saves,damage:p.damage})),windows:now().postShotChoice,prime:hp(hero.id),guard:hp(guard.id)}));
    expect(report.dicePools).toHaveLength(two?2:1);
    expect(report.dicePools?.map(p=>[p.weapon,p.wound.threshold])).toEqual(starting===sniper?
      [['Sniper rifle',3],...(two?[['Tankstopper rifle',3]]:[])]:[['Tankstopper rifle',2],['Sniper rifle',5]]);
    expect(now().scores?.[2]?.secondary).toBe(0);
    expect(hp(guard.id)).toBe(0);
    expect(hp(hero.id)).toBe(whole?0:1);
    expect(report.destroyed).toEqual(whole?[guard.id,hero.id]:[guard.id]);
    await clearAttackResults(a,b);
    if(whole){
      expect(now().postShotChoice?.find(o=>o.rule===avenge)).toMatchObject({source:hero.id,rule:avenge,targets:['2-0']});
      expect(postShotStratagemPayments(now(),1,hero.id,avenge)).toMatchObject([{label:'1 CP'}]);
      const before=now().scores![1]!.cp;
      await liveOK(a,live,{type:'resolvePostShotImpact',id:hero.id,target:'2-0'});
      expect(now().scores?.[1]?.cp).toBe(before-1);
    } else expect(now().postShotChoice?.some(o=>o.rule===avenge)??false).toBe(false);
    await skipMoves();
    for(let i=0;i<4&&now().phase!==4;i++)await advance();
    expect(now().phase).toBe(4);
    const score=await b.request.get('/api/rooms/'+live.current().code+'/secondary-scoring');
    expect(score.ok()).toBe(true);
    const calculation=(await score.json()).options.filter((x:any)=>x.card===mission);
    expect(calculation.map((x:any)=>x.points)).toEqual(whole?[2]:[]);
    expect(now().scores?.[2]?.secondary).toBe(0);
    await advance();
    for(let i=0;i<4&&now().active===2;i++)await advance();
    expect(now().active).toBe(1);
    expect(now().scores?.[2]?.secondary).toBe(whole?2:0);
    expect(now().missions?.players?.[2]?.earned[mission]??0).toBe(whole?2:0);
    for(const p of [a,b]){
      const replay=await p.request.get('/api/rooms/'+live.current().code+'/replay');expect(replay.ok()).toBe(true);
      const events=(await replay.json()).events;
      expect(events.some((e:any)=>e.after.phase===0&&e.after.active===2&&e.after.models.find((m:any)=>m.id===hero.id).wounds===1)).toBe(true);
      expect(events.some((e:any)=>e.after.lastShot?.sequence===1&&e.after.lastShot?.dicePools?.length===(two?2:1))).toBe(true);
      expect(events.at(-1).after.scores[2].secondary).toBe(whole?2:0);
      expect(events.some((e:any)=>e.label.includes('Авто VP')&&e.label.includes('No Prisoners')&&e.label.includes('+2 VP'))).toBe(whole);
    }
    console.log('CORE158_LAST_MODEL',JSON.stringify({mode,primeHP:hp(hero.id),guardHP:hp(guard.id),vp:now().scores![2]!.secondary,paid:whole}));
  });
});
