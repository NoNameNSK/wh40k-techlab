import { writeFileSync } from "node:fs";
import pg from 'pg';
import { expect, test, type Page, type Browser } from '@playwright/test';
import { initial, type Roster, type Snapshot, type Seat } from '@techlab/protocol';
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

for(const mode of ['24.00 hit and wound','24.00 diagonal hit and wound','24.00 hit not critical','24.00 five misses','24.05','24.05 diagonal','mixed weapon ranges','flayer obscured','not targeted'] as const)
test('F148 Nanosaturation Warriors · '+mode,async({browser,baseURL})=>{
  test.setTimeout(85000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {boardModelProfile,openingRosterStratagemOptions,baseDistance,visibleToShooter}=await import('@techlab/protocol');
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number}))});
  const card=async(name:string,...ms:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,
    models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
  const [rat,nw]=await Promise.all([
    card('Ratlings',row('Ratling Sniper',5,'Sniper rifle','Close combat weapon')),
    card('Necron Warriors',row('Necron Warrior',9,'Gauss flayer','Close combat weapon'),row('Necron Warrior',1,'Gauss reaper','Close combat weapon')),
  ]);
  expect(nw.models.map(m=>m.count)).toEqual([9,1]);
  const nanos='Nanosaturation', obscured=mode==='flayer obscured', mixed=mode==='mixed weapon ranges', untargeted=mode==='not targeted';
  const no=mode.startsWith('24.05')||mixed||obscured||untargeted;
  const s=seed([rat,rat],[nw,...(untargeted?[nw]:[])],[],{
    active:1,phase:2,round:2,phaseOpening:'2:1:2',armyFactions:{1:'Astra Militarum',2:'Necrons'},
    rosterDetachments:{1:[],2:['Hand of the Dynasty']},
    scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:3}},
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}}},
  },true);
  const g=(k:string)=>s.models!.filter(m=>m.id.startsWith(k+'-'));
  const [r]=g('1-0'),[otherRat]=g('1-1'),ws=g('2-0'),[f]=ws,q=ws.at(-1)!;
  const w=(m:typeof r,name:string)=>boardModelProfile(s,m)!.weapons!.findIndex(w=>w.name===name);
  expect(boardModelProfile(s,r)!.weapons![w(r,'Sniper rifle')]).toMatchObject({range:36,attacks:1});
  expect(boardModelProfile(s,f)!.weapons![w(f,'Gauss flayer')]).toMatchObject({range:24,attacks:1,keywords:expect.arrayContaining(['Lethal Hits'])});
  expect(boardModelProfile(s,q)!.weapons![w(q,'Gauss reaper')]).toMatchObject({range:12});
  const pos=(m:typeof r,x:number,y:number)=>{m.position={x,y};m.angle=0;};
  const rad=(m:typeof r)=>(boardModelProfile(s,m)!.footprint as {diameter:number}).diameter/50.8;
  const kill=(m:typeof r)=>{m.position=null;m.wounds=0;};
  s.models!.forEach(m=>{if(![r,otherRat,f,...(mixed||obscured?[q]:[]),...(untargeted?[g('2-1')[0]]:[])].includes(m))kill(m);});
  pos(r,8,19);pos(otherRat,9,21);
  const d=mode.startsWith('24.05')||mixed?24.05:obscured?23.95:24, fy=obscured||mode.includes('diagonal')?21.55:19;
  pos(f,8+Math.sqrt((d+rad(r)+rad(f))**2-(fy-19)**2),fy);
  if(mixed||obscured) pos(q,8+23+rad(r)+rad(q),19+(mixed?0.5:0));
  if(untargeted)pos(g('2-1')[0],35,13);
  if(obscured){
    const poly=[{x:19,y:19.45},{x:20.2,y:19.45},{x:20.2,y:25.5},{x:19,y:25.5}];
    s.layout={...plain,terrainAreas:[poly],terrain:[{name:'QA opaque screen',category:'light',height:6,polygon:poly,platforms:[]}]};
  }
  const vis=visibleToShooter(s,f,r);
  expect(baseDistance(f,r)).toBeCloseTo(d,6);
  expect(vis).toBe(!obscured);
  if(mixed||obscured){
    expect(visibleToShooter(s,r,q)).toBe(true);expect(visibleToShooter(s,q,r)).toBe(true);
    expect(baseDistance(q,r)).toBeGreaterThan(12);expect(baseDistance(q,r)).toBeLessThan(24);
    expect(baseDistance(f,q)).toBeLessThan(2);
  }
  const target=untargeted?g('2-1')[0]:obscured?q:f;
  const shot=(m:typeof r,t:typeof r,weapon:string)=>({type:'proposeShot',attacker:m.id,target:t.id,weapon:w(m,weapon),weaponCount:1});
  const dice=(step:string,faces:number[])=>writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'F148',mode,step,faces:[...faces,...Array(22).fill(1)]}));
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const hp=(id:string)=>now().models!.find(m=>m.id===id)!.wounds;
    const offer=()=>now().postShotChoice?.find(x=>x.rule===nanos);
    for(const seat of [1,2] as const)for(const o of openingRosterStratagemOptions(now(),seat))
      await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
    await liveBlocked(b,live,{type:'resolvePostShotImpact',id:f.id,target:'1-0'},/допустимую цель|недоступ/i);
    dice('trigger',[1]);
    await liveOK(a,live,shot(r,target,'Sniper rifle'));
    await confirmAuditShotD(b);await finishAllocationsU(a,b,live,1);
    expect(now().lastShot?.dicePools?.[0]?.hit).toMatchObject({rolls:[1],successes:[false]});
    const dialog=b.getByRole('dialog',{name:nanos,exact:true});
    console.log('F148_OFFER',JSON.stringify({mode,ranges:[baseDistance(f,r),q.position?baseDistance(q,r):null],vis,offer:offer()??null,cp:now().scores?.[2]?.cp}));
    if(no){
      expect(offer()).toBeUndefined();
      await expect(dialog).toHaveCount(0);
      await liveBlocked(b,live,{type:'resolvePostShotImpact',id:f.id,target:'1-0'},/допустимую цель|недоступ/i);
      expect(now().scores?.[2]?.cp).toBe(3);
    }else{
      expect(offer()?.targets).toEqual(['1-0']);await clearAttackResults(a,b);
      const pay={type:'resolvePostShotImpact',id:offer()!.source,target:'1-0'};
      await liveBlocked(b,live,{...pay,target:'1-1'},/допустимую цель|реакци/i);
      const buy=dialog.getByRole('button',{name:/Ratlings.*1 CP/});await expect(buy).toBeVisible();await buy.click();
      await expect.poll(()=>now().scores?.[2]?.cp).toBe(2);
      for(let i=0;i<5&&now().proximityMove?.options[0]?.rule==='Shoot Sharp and Scarper';i++){
        const reaction=now().proximityMove!;
        await liveOK(reaction.owner===1?a:b,live,{type:'skipProximityMove',unit:reaction.options[0].unit});
      }
      expect(now().proximityMove?.options[0]).toMatchObject({rule:nanos,snapShooting:true});
      await liveBlocked(b,live,pay,/допустимую цель|реакци/i);
      await liveBlocked(b,live,shot(f,otherRat,'Gauss flayer'),/реакци|цель|отряд/i);
      const five=mode.endsWith('five misses'), damage=mode.endsWith('and wound');
      dice('snap',five?[5]:[6,damage?6:1,1]);
      await liveOK(b,live,shot(f,r,'Gauss flayer'));
      expect(now().pending?.type).toBe('shot');
      await liveOK(a,live,{type:'approve'});await finishAllocationsU(a,b,live,2);
      const pool=now().lastShot?.dicePools?.[0]!;
      console.log('F148_SNAP',JSON.stringify({mode,pool,hp:hp(r.id),cp:now().scores?.[2]?.cp}));
      expect(pool.hit).toMatchObject({threshold:6,rolls:[five?5:6],successes:[!five]});
      if(!five)expect(pool.wound).toMatchObject({rolls:[damage?6:1],successes:[damage]});
      expect(pool.damage.map(d=>d.lost)).toEqual(damage?[1]:[]);
      expect(hp(r.id)).toBe(damage?0:1);
    }
    for(const p of [a,b]){
      const res=await p.request.get('/api/rooms/'+live.current().code+'/replay');expect(res.ok()).toBe(true);
      const es=(await res.json()).events;
      expect(es.some((e:any)=>e.label?.includes(nanos)&&e.after.scores?.[2]?.cp===2)).toBe(!no);
      const end=es.at(-1).after;
      expect(end.lastShot.sequence).toBe(no?1:2);
      expect(end.models.find((m:any)=>m.id===r.id).wounds).toBe(hp(r.id));
    }
  });
});
