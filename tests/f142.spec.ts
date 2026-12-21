import pg from 'pg';
import { expect, test, type Page, type Browser } from '@playwright/test';
import { cultAmbushIngressMarkers, objectiveControlForState, initial, type Roster, type Snapshot, type Seat } from '@techlab/protocol';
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
const isEndTurn=(pending:Snapshot["pending"])=>pending?.type==="transition" && pending.endTurn;
const fightSteps={phase:'1:1:4',pileIn:{passes:[1,2] as Seat[],moved:[]},consolidate:{passes:[] as Seat[],moved:[]}};
const reserveForms=(reserves:number[],deepStrike?:number[])=>({
  sideWinner:1 as const,defender:1 as const,ready:[1,2] as Seat[],
  formations:{1:{reserves,deepStrike,passengers:[]},2:{reserves:[],passengers:[]}},
});
const rect=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const reserveBoard={...plain,zones:{defender:rect(0,0,12,44),attacker:rect(48,0,12,44)}};
const cp=(cp:number)=>({primary:0,secondary:0,cp});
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

for(const mode of ['late return','gap 2.00','gap 2.05','Tyranid group','0 CP','Battle-shock','own Fight','wrong detachment','Shooting','declined'] as const)
test('ФРАКЦИЯ-142 Resistance Tunnels · '+mode,async({browser,baseURL})=>{
  test.setTimeout(100000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {registeredReserveExitTargets,hasDeepStrike,baseDistance,inMeleeRange,withinTableEdge,openingRosterStratagemOptions}=await import('@techlab/protocol');
  const model=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const card=async(name:string,m:ReturnType<typeof model>)=>(await prepareRoster({armyData:{card:{name,models:{models:{0:m}}}}}))[0];
  const [alphus,garg,magus,lictor]=await Promise.all([
    card('Jackal Alphus',model('Jackal Alphus',1,'Cult sniper rifle','Autopistol','Close combat weapon')),
    card('Gargoyles',model('Gargoyles',10,'Fleshborer','Blinding venom')),
    card('Magus',model('Magus',1,'Autopistol','Force stave')),
    card('Lictor',model('Lictor',1,'Lictor claws and talons')),
  ]);
  const isLate=mode==='late return', groupCase=mode==='Tyranid group', actor=mode==='own Fight'?1:2;
  const phase=mode==='Shooting'?2:4;
  const rule='Resistance Tunnels', target=groupCase?'1-1':'1-0';
  const cpStart=mode==='0 CP'?0:3;
  const catchWindow=['gap 2.00','0 CP','Battle-shock','own Fight','wrong detachment'].includes(mode);
  const s=seed([alphus,garg,magus],[lictor],[],{active:actor,round:3,phase,firstPlayer:1,phaseOpening:'3:'+actor+':'+phase,
    armyFactions:{1:'Genestealer Cults',2:'Tyranids'},scores:{1:cp(cpStart),2:cp(0)},layout:reserveBoard,setup:reserveForms(isLate?[2]:[],[]),
    startingReserves:isLate?['1-2']:[],rosterDetachments:{1:[mode==='wrong detachment'?'Host of Ascension':'Final Day'],2:[]},
    fightMovement:{...fightSteps,phase:'3:'+actor+':4',consolidate:{passes:[1,2],moved:[]}},
    ...(catchWindow?{pending:{type:'transition',approvals:[],reaction:null,endTurn:true}}:{}),
  });
  const own=s.models!.find(m=>m.name==='Jackal Alphus')!, foe=s.models!.find(m=>m.owner===2)!;
  const members=s.models!.filter(m=>m.id.startsWith(target+'-'));
  expect(hasDeepStrike(alphus,['Final Day'])).toBe(false);
  console.log('F142_BASE',mode,JSON.stringify({name:own.name,width:own.width,length:own.length,maxW:own.maxWounds}));
  own.angle=0;own.position={x:22,y:30};
  if(mode==='Battle-shock')own.battleShocked=true;
  const g=s.models!.filter(m=>m.name==='Gargoyles');
  g.forEach((m,i)=>{m.position={x:40+1.45*(i%2),y:10+1.45*Math.floor(i/2)};m.angle=0;});
  const m=s.models!.find(m=>m.name==='Magus')!;
  m.position=isLate?null:{x:44,y:32};
  const half=own.width/50.8, enemyHalf=foe.width/50.8;
  const near=mode.startsWith('gap');
  const gap=mode==='gap 2.00'?2:2.05;
  foe.angle=0;foe.position=near?{x:own.position.x+half+enemyHalf+gap,y:own.position.y}:{x:14+enemyHalf,y:18};
  if(near){expect(baseDistance(own,foe)).toBeCloseTo(gap,6);expect(inMeleeRange(own,[foe])).toBe(gap===2);}
  if(isLate)s.layout={...reserveBoard,objectives:[{name:'Цель Alphus',marker:{x:own.position.x+2.5,y:own.position.y}}]};
  const legal=!catchWindow&&phase===4;
  const use=(...units:string[])=>({type:'useRegisteredReserveExit',rule,units:units.length?units:[target]});
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const offered=()=>registeredReserveExitTargets(now(),1,rule).map(t=>t.unit);
    const currentMembers=()=>now().models!.filter(m=>m.id.startsWith(target+'-'));
    const next=async()=>{
      for(const seat of [1,2] as const)for(const o of openingRosterStratagemOptions(now(),seat))await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
      await advanceAuditPhase(a,b,live);
    };
    if(!s.pending){
      for(const seat of [1,2] as const)for(const o of openingRosterStratagemOptions(now(),seat))await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
      expect(offered()).toEqual([]);
      await liveBlocked(a,live,use(),/Resistance Tunnels/);
      if(phase===2)return;
      if(isLate)expect(objectiveControlForState(now())[0]?.controller).toBe(1);
      await next();
    }
    expect(isEndTurn(now().pending)).toBe(true);
    expect(offered().includes(target)).toBe(legal);
    await liveBlocked(b,live,use('2-0'),/Resistance Tunnels/);
    if(!legal){
      await liveBlocked(a,live,use(),/Resistance Tunnels/);
      expect(now().scores?.[1]?.cp).toBe(cpStart);
      expect(currentMembers().every(m=>!!m.position)).toBe(true);
      return;
    }
    await liveBlocked(a,live,use('2-0'),/Resistance Tunnels/);
    await liveBlocked(a,live,use('1-0','1-1'),/Resistance Tunnels/);
    if(mode==='declined'){
      await next();
      for(const o of openingRosterStratagemOptions(now(),1))await liveOK(a,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
      expect(offered()).toEqual([]);
      await liveBlocked(a,live,use(),/Resistance Tunnels/);
      expect(currentMembers()[0].position).not.toBeNull();
      expect(now().scores?.[1]?.cp).toBeGreaterThanOrEqual(cpStart);
      return;
    }
    if(isLate){
      await a.getByRole('dialog',{name:/^(Конец хода|Завершение фазы|Эффекты конца хода)$/}).getByRole('button',{name:'Свернуть',exact:true}).click();
      await a.getByRole('button',{name:'Resistance Tunnels · 1 CP',exact:true}).click();
      await a.locator('[data-board-model="'+own.id+'"]').click();
      await a.getByRole('button',{name:'В стратегический резерв · 1 CP',exact:true}).click();
      await expect.poll(()=>now().setup?.formations?.[1]?.reserves).toContain(0);
    }else await liveOK(a,live,use());
    expect(currentMembers().every((m,i)=>m.wounds===members[i].wounds&&m.position===null)).toBe(true);
    expect(now().setup?.formations?.[1]?.reserves).toContain(groupCase?1:0);
    expect(now().setup?.formations?.[1]?.deepStrike).toEqual([]);
    expect(now().scores?.[1]?.cp).toBe(cpStart-1);
    expect(now().requiredReserveIngress?.[target]).toBeUndefined();
    if(isLate)expect(now().previousPhaseObjectiveOwners?.[0]).toBe(1);
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+members[0].id+'"]')).toHaveCount(0);
      const r=await p.request.get('/api/rooms/'+live.current().code+'/replay');expect(r.ok()).toBe(true);
      const events=(await r.json()).events;
      expect(events.at(-1).label).toContain(rule);
      expect(events.at(-1).after.scores[1].cp).toBe(cpStart-1);
      expect(events.at(-1).after.models.find((x:any)=>x.id===members[0].id).position).toBe(null);
    }
    await liveBlocked(a,live,use(groupCase?'1-0':'1-1'),/Resistance Tunnels/);
    if(!isLate)return;
    for(let i=0;i<7&&!(now().active===1&&now().phase===1);i++)await next();
    expect([now().round,now().active,now().phase]).toEqual([4,1,1]);
    expect(now().models!.find(x=>x.id===m.id)?.wounds).toBe(0);
    expect(currentMembers()[0]).toMatchObject({position:null,wounds:own.wounds});
    expect(objectiveControlForState(now())[0]?.controller).toBe(null);
    for(const o of openingRosterStratagemOptions(now(),1))await liveOK(a,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
    const placing=(edge:number,y=18)=>({type:'arriveUnit',id:own.id,placements:[{id:own.id,angle:0,position:{x:edge-half,y}}]});
    expect(baseDistance({...own,position:{x:6-half,y:18}},foe)).toBeCloseTo(8,6);
    expect(baseDistance({...own,position:{x:5.95-half,y:18}},foe)).toBeCloseTo(8.05,6);
    await liveBlocked(a,live,placing(6),/8″|8"|дистанц|расстояни/i);
    await liveBlocked(a,live,placing(6.05,26),/6″|6"|края/i);
    await liveOK(a,live,placing(5.95));
    expect(now().arrivals?.['1-0']).toMatchObject({method:'reserve',round:4});
    expect(now().arrivals?.['1-0']?.deepStrike).toBeFalsy();
    const returned=currentMembers()[0];
    expect(withinTableEdge(returned,returned.position!,returned.angle??0,6)).toBe(true);
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+own.id+'"]')).toHaveCount(1);
      const res=await p.request.get('/api/rooms/'+live.current().code+'/replay');expect(res.ok()).toBe(true);
      expect((await res.json()).events.at(-1).after.arrivals['1-0'].round).toBe(4);
    }
    console.log('F142_WITNESS',JSON.stringify({round:now().round,cp:now().scores?.[1]?.cp,arrival:now().arrivals?.['1-0'],oc:objectiveControlForState(now())[0]?.controller}));
  });
});
