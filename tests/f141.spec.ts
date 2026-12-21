import { readFileSync } from "node:fs";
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

for(const mode of ['Precision leader only','solo Prime','zero CP','wrong killer','Movement Overwatch','marked hit','unmarked hit','marked wound','unmarked wound'] as const)
test('ФРАКЦИЯ-141 Avenge · '+mode,async({browser,baseURL})=>{
  const attached=mode==='Precision leader only';
  const ow=mode==='Movement Overwatch';
  const markedTest=/(marked|unmarked)/.test(mode);
  test.setTimeout(95000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {writeFileSync}=await import('node:fs');
  const {boardModelProfile,openingRosterStratagemOptions,shootingPowerOptions,postShotStratagemPayments}=await import('@techlab/protocol');
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const card=async(name:string,...ms:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,
    models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
  const [magus,garg,prime,rat]=await Promise.all([
    card('Magus',row('Magus',1,'Autopistol','Force stave')),card('Gargoyles',row('Gargoyles',10,'Fleshborer','Blinding venom')),
    card('Winged Tyranid Prime',row('Winged Tyranid Prime',1,'Prime talons')),card('Ratlings',row('Ratling Sniper',5,'Sniper rifle','Close combat weapon')),
  ]);
  const rule='Avenge the Star Children';
  const s=seed([magus,garg,attached?{...prime,attachedTo:1}:prime],markedTest?[rat,rat]:[rat],[],{
    phase:ow?1:2,active:ow?1:2,round:2,phaseOpening:ow?'2:1:1':'2:2:2',armyFactions:{1:'Genestealer Cults',2:'Astra Militarum'},
    rosterDetachments:{1:['Final Day'],2:[]},scores:{1:{primary:0,secondary:0,cp:mode==='zero CP'?0:3},2:{primary:0,secondary:0,cp:ow?2:0}},
  },true);
  const victim=s.models!.find(m=>m.name==='Winged Tyranid Prime')!;
  const body=s.models!.filter(m=>m.name==='Gargoyles');
  const rats=s.models!.filter(m=>m.owner===2), shooter=rats[0];
  body.forEach((m,i)=>{m.position={x:(attached?24:38)+1.4*(i%2),y:19+1.4*Math.floor(i/2)};m.angle=0;});
  rats.forEach((m,i)=>{m.position={x:10+1.4*(i%2),y:(i<5?19:26)+1.4*Math.floor(i%5/2)};m.angle=0;});
  victim.position={x:21,y:19};victim.angle=0;victim.wounds=1; // identical controlled starting HP
  const mag=s.models!.find(m=>m.name==='Magus')!;mag.position=markedTest?{x:18,y:23}:{x:29,y:15};
  const weapon=boardModelProfile(s,shooter)!.weapons!.findIndex(w=>w.name==='Sniper rifle');
  expect(boardModelProfile(s,shooter)!.weapons![weapon]).toMatchObject({hit:3,strength:4,damage:2});
  expect(boardModelProfile(s,victim)?.sourceUnit).toBe(attached?'Winged Tyranid Prime':undefined);
  const use={type:'resolvePostShotImpact',id:victim.id,target:'2-0'};
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    for(const o of openingRosterStratagemOptions(now(),1))await liveOK(a,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
    for(const o of shootingPowerOptions(now(),1,true))await liveOK(a,live,{type:'useShootingPower',id:o.source.id,rule:o.rule.name});
    if(ow){await liveOK(a,live,{type:'request'});await liveOK(b,live,{type:'react'});}
    writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'F141-killing-shot',mode,attached,faces:[ow?6:5,5,1,...Array(20).fill(1)]}));
    await liveOK(b,live,{type:'proposeShot',attacker:shooter.id,target:attached?body[0].id:victim.id,weapon,weaponCount:1,
      ...(attached?{allocatePrecision:true}:{}),...(ow?{overwatch:true}:{})});
    await confirmAuditShotD(a);
    if(attached){
      await expect.poll(()=>now().attackRollWindow?.precisionTargets).toEqual([victim.id]);
      await liveOK(b,live,{type:'resolveAttackRoll',choice:{precisionTarget:victim.id}});
    }
    await finishAllocationsU(a,b,live);
    expect(now().lastShot?.dicePools?.[0]?.wound).toMatchObject({rolls:[5],threshold:attached?3:5});
    expect(now().models?.find(m=>m.id===victim.id)?.wounds).toBe(0);
    expect(now().models?.filter(m=>m.name==='Gargoyles'&&m.wounds>0)).toHaveLength(10);
    await clearAttackResults(a,b);
    if(ow){
      expect(now().scores?.[2]?.cp).toBe(1);
      expect(now().lastShot?.dicePools?.[0]?.hit).toMatchObject({rolls:[6],threshold:6});
      console.log('F141_OW',JSON.stringify({phase:now().phase,active:now().active,primeW:now().models!.find(m=>m.id===victim.id)?.wounds,choice:now().postShotChoice,cpA:now().scores?.[1]?.cp,cpB:now().scores?.[2]?.cp}));
      if(process.env.QA_F141_PHASE_BASE==='1'){
        await liveOK(a,live,use);expect(now().scores?.[1]?.cp).toBe(2);return;
      }
    }
    if(attached||mode==='zero CP'||ow){
      expect(now().postShotChoice?.some(o=>o.rule===rule)??false).toBe(false);
      expect(postShotStratagemPayments(now(),1,victim.id,rule)).toEqual([]);
      await liveBlocked(a,live,use,/допустимую цель|после стрельбы|недоступ/i);
      expect(now().scores?.[1]?.cp).toBe(mode==='zero CP'?0:3);
      for(const p of [a,b]){
        const res=await p.request.get('/api/rooms/'+live.current().code+'/replay');expect(res.ok()).toBe(true);
        const es=(await res.json()).events;
        expect(es.at(-1).after.models.filter((m:any)=>m.name==='Gargoyles'&&m.wounds>0)).toHaveLength(10);
        expect(es.at(-1).after.postShotChoice?.some((o:any)=>o.rule===rule)??false).toBe(false);
      }
      console.log('F141_FIXED',JSON.stringify({attached,mode,paid:false,primeW:0,liveBodyguards:10,cp:now().scores?.[1]?.cp}));
      return;
    }
    expect(postShotStratagemPayments(now(),1,victim.id,rule)).toEqual([{discount:undefined,label:'1 CP'}]);
    if(mode==='wrong killer') {
      await liveBlocked(a,live,{...use,target:'1-0'},/цель|выберите|недоступ/i);
      expect(now().scores?.[1]?.cp).toBe(3);
      await liveOK(a,live,{type:'resolvePostShotImpact',id:victim.id});
      expect(now().scores?.[1]?.cp).toBe(3);
      return;
    }
    await liveOK(a,live,use);
    expect(now().scores?.[1]?.cp).toBe(2);
    for(const p of [a,b]){
      const res=await p.request.get('/api/rooms/'+live.current().code+'/replay');expect(res.ok()).toBe(true);
      const es=(await res.json()).events;
      expect(es.at(-1).after.scores[1].cp).toBe(2);
      expect(es.at(-1).after.models.filter((m:any)=>m.name==='Gargoyles'&&m.wounds>0)).toHaveLength(10);
      expect(es.at(-1).label).toContain(rule);
    }
    if(markedTest) {
      for(let i=0;now().proximityMove&&i<6;i++){
        const x=now().proximityMove!;
        await liveOK(x.owner===1?a:b,live,{type:'skipProximityMove',unit:x.options[0].unit});
      }
      for(let i=0;i<10&&!(now().phase===2&&now().active===1);i++){
        const first=now().active===1?a:b;
        for(const seat of [1,2] as const)for(const o of openingRosterStratagemOptions(now(),seat))await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
        if(!now().pending)await liveOK(first,live,{type:'request'});
        for(const [index,page] of [a,b].entries()){
          const pending=now().pending;
          if(pending?.type==='transition'&&!pending.approvals.includes((index+1) as Seat))await liveOK(page,live,{type:'approve'});
        }
      }
      expect([now().active,now().phase]).toEqual([1,2]);
      for(const o of openingRosterStratagemOptions(now(),1))await liveOK(a,live,{type:'declineOpeningRosterStratagem',rule:o.rule});
      for(const o of shootingPowerOptions(now(),1,true))await liveOK(a,live,{type:'useShootingPower',id:o.source.id,rule:o.rule.name});
      const marked=mode.startsWith('marked');
      const checkHit=mode.endsWith('hit');
      const target=marked?rats[0]:rats[5];
      const pistol=boardModelProfile(now(),mag)!.weapons!.findIndex(w=>w.name==='Autopistol');
      writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:mode,faces:[checkHit?3:5,checkHit?5:2,1,...Array(20).fill(1)]}));
      await liveOK(a,live,{type:'proposeShot',attacker:mag.id,target:target.id,weapon:pistol,weaponCount:1});
      await confirmAuditShotD(b);await finishAllocationsU(a,b,live,2);
      const pool=now().lastShot?.dicePools?.[0];
      console.log('F141_DAMAGE',mode,JSON.stringify(pool));
      expect(pool).toMatchObject({hits:checkHit?Number(marked):1,wounds:Number(marked)});
      expect(now().models!.filter(m=>m.id.startsWith(target.id.split('-').slice(0,2).join('-')+'-')&&m.wounds>0)).toHaveLength(marked?4:5);
    }
    console.log('F141_FIXED',JSON.stringify({attached,paid:true,primeW:0,liveBodyguards:10,cp:now().scores?.[1]?.cp}));
  });
});
