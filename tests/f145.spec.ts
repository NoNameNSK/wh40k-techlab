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

const modes=['ordinary control','enhanced unit','all protected','bearer destroyed','outside window','nanosaturation control','nanosaturation enhanced','nanosaturation no CP'] as const;
for(const mode of modes)test('ФРАКЦИЯ-145 Enraptured Damnation · '+mode,async({browser,baseURL})=>{
  test.setTimeout(100000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {writeFileSync}=await import('node:fs');
  const {boardModelProfile,openingRosterStratagemOptions,shootingPowerOptions,overwatchTargetProtection,
    manualOverwatchTargets,visibleToShooter,distanceToUnit}=await import('@techlab/protocol');
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const card=async(name:string,...ms:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,
    models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
  const snap=mode.startsWith('nanosaturation');
  const life=mode==='bearer destroyed';
  const protectedUnit=['enhanced unit','all protected','bearer destroyed','nanosaturation enhanced'].includes(mode);
  const [magus,neo,russ,rat,imm]=await Promise.all([
    card('Magus',row('Magus',1,'Autopistol','Force stave')),
    card('Neophyte Hybrids',row('Neophyte Hybrid',1,'Autopistol','Chainsword'),row('Neophyte Hybrid',9,'Hybrid firearm','Close combat weapon')),
    card('Leman Russ Battle Tank',row('Leman Russ Battle Tank',1,'Leman Russ battle cannon','Lascannon','Armoured tracks')),
    card('Ratlings',row('Ratling Sniper',5,'Sniper rifle','Close combat weapon')),
    card('Immortals',row('Immortal',5,'Gauss blaster','Close combat weapon')),
  ]);
  const det='Enraptured Damnation', nanos='Nanosaturation';
  const s=seed([neo,{...magus,attachedTo:0,enhancements:protectedUnit?[det]:[]},...(mode==='all protected'?[]:[neo])],
    snap?[imm]:life?[russ,rat]:[russ],[],{
    active:life?2:1,phase:life||snap?2:mode==='outside window'?3:1,round:2,phaseOpening:life?'2:2:2':snap?'2:1:2':mode==='outside window'?'2:1:3':'2:1:1',
    armyFactions:{1:'Genestealer Cults',2:snap?'Necrons':'Astra Militarum'},rosterDetachments:{1:['Final Day'],2:snap?['Hand of the Dynasty']:[]},
    scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:mode==='nanosaturation no CP'?0:3}},
  },true);
  const key=(id:string)=>id.split('-').slice(0,2).join('-');
  const models=s.models!,hero=models.find(m=>m.name==='Magus')!;
  const group=models.filter(m=>key(m.id)==='1-0'&&m.id!==hero.id),guard=group[1];
  const diff=models.filter(m=>key(m.id)==='1-1');
  const foes=models.filter(m=>key(m.id)==='2-0'),tank=foes[0];
  const set=(m:typeof hero,x:number,y:number)=>{m.position={x,y};m.angle=0;};
  group.forEach((m,i)=>set(m,(snap?23:30)+1.31*(i%5),17+1.31*Math.floor(i/5)));
  set(hero,snap?24:31,20.6);
  if(life)hero.wounds=1;
  diff.forEach((m,i)=>set(m,24+1.31*(i%5),27+1.31*Math.floor(i/5)));
  foes.forEach((m,i)=>set(m,10+1.4*(i%2),17+1.4*Math.floor(i/2)));
  const ratlings=models.filter(m=>key(m.id)==='2-1');ratlings.forEach((m,i)=>set(m,14+1.15*(i%2),21+1.15*Math.floor(i/2)));
  if(!snap){expect(distanceToUnit(tank,group)).toBeGreaterThan(12);expect(distanceToUnit(tank,group)).toBeLessThan(24);}
  expect(visibleToShooter(s,tank,guard)).toBe(true);
  const weapon=(m:typeof hero,name:string)=>boardModelProfile(s,m)!.weapons!.findIndex(w=>w.name.toLowerCase()===name.toLowerCase());
  const shot=(m:typeof hero,t:typeof hero,name:string,more={})=>({type:'proposeShot',attacker:m.id,target:t.id,weapon:weapon(m,name),weaponCount:1,...more});
  const dice=(step:string,faces:number[])=>writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'F145',mode,step,faces:[...faces,...Array(22).fill(1)]}));
  const hp=(now:()=>Snapshot,id:string)=>now().models!.find(m=>m.id===id)!.wounds;
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const closeOpening=async()=>{for(const seat of [1,2] as const)for(const r of openingRosterStratagemOptions(now(),seat))await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:r.rule});};
    const advance=async()=>{
      for(let i=0;i<10&&now().proximityMove?.options.length;i++){
        const offer=now().proximityMove!;
        await liveOK(offer.owner===1?a:b,live,{type:'skipProximityMove',unit:offer.options[0].unit});
      }
      await closeOpening();if(!now().pending)await liveOK(now().active===1?a:b,live,{type:'request'});
      for(const [i,p] of [a,b].entries())if(now().pending?.type==='transition'&&!now().pending!.approvals.includes((i+1) as Seat))await liveOK(p,live,{type:'approve'});
    };
    const repay=async(page:Page,fn:(e:any[])=>void)=>{
      const r=await page.request.get('/api/rooms/'+live.current().code+'/replay');expect(r.ok()).toBe(true);fn((await r.json()).events);
    };
    expect(overwatchTargetProtection(now(),guard.id)).toBe(protectedUnit?det:undefined);
    await closeOpening();
    if(snap){
      dice('trigger',[1]);
      await liveOK(a,live,shot(guard,tank,'Hybrid firearm'));
      await confirmAuditShotD(b);await finishAllocationsU(a,b,live,1);
      const offer=()=>now().postShotChoice?.find(x=>x.rule===nanos);
      console.log('F145_SNAP_OFFER',mode,JSON.stringify({offers:now().postShotChoice,cp:now().scores?.[2]?.cp}));
      expect(now().lastShot?.dicePools?.[0]?.hit).toMatchObject({rolls:[1,1],successes:[false,false]});
      if((process.env.QA_F145_BASELINE==='1'&&protectedUnit)||mode==='nanosaturation no CP'){
        expect(offer()).toBeUndefined();
        await liveBlocked(b,live,{type:'resolvePostShotImpact',id:tank.id,target:'1-0'},/допустимую цель|недоступ/i);
        return;
      }
      expect(offer()?.targets).toEqual(['1-0']);
      await clearAttackResults(a,b);
      const pay={type:'resolvePostShotImpact',id:offer()!.source,target:'1-0'};
      if(protectedUnit){
        const control=b.getByRole('dialog',{name:nanos,exact:true}).getByRole('button',{name:/Neophyte Hybrids.*1 CP/});
        await expect(control).toBeVisible();await control.click();
        await expect.poll(()=>now().scores?.[2]?.cp).toBe(2);
      }else await liveOK(b,live,pay);
      expect(now().scores?.[2]?.cp).toBe(2);
      await liveBlocked(b,live,pay,/допустимую цель|реакци/i);
      expect(now().proximityMove?.options[0]).toMatchObject({rule:nanos,snapShooting:true});
      await liveBlocked(b,live,shot(tank,diff[0],'Gauss blaster'),/реакци|цель|отряд/i);
      dice('snap',[6,1,6,1,1]);
      await liveOK(b,live,shot(tank,guard,'Gauss blaster'));
      if(protectedUnit)await liveOK(a,live,{type:'approve',allocationOrder:[group[0].id,hero.id]});
      else await confirmAuditShotD(a);
      await finishAllocationsU(a,b,live,2);
      expect(now().lastShot?.dicePools?.[0]?.hit).toMatchObject({threshold:6,rolls:[6,1],successes:[true,false]});
      expect(now().lastShot?.dicePools?.[0]?.damage).toHaveLength(1);
      for(const p of [a,b])await repay(p,events=>{
        expect(events.some(e=>e.label?.includes(nanos)&&e.after.scores?.[2]?.cp===2)).toBe(true);
        expect(events.at(-1).after.lastShot.dicePools[0].hit.rolls).toEqual([6,1]);
      });
      return;
    }
    if(life){
      for(const seat of [1,2] as const)for(const option of shootingPowerOptions(now(),seat,true))
        await liveOK(seat===1?a:b,live,{type:'useShootingPower',id:option.source.id,rule:option.rule.name});
      const source=ratlings[0];
      dice('precision',[5,5,1]);
      await liveOK(b,live,shot(source,guard,'Sniper rifle',{allocatePrecision:true}));
      await confirmAuditShotD(a);await expect.poll(()=>now().attackRollWindow?.precisionTargets).toEqual([hero.id]);
      await liveOK(b,live,{type:'resolveAttackRoll',choice:{precisionTarget:hero.id}});
      await finishAllocationsU(a,b,live,1);await clearAttackResults(a,b);
      expect(hp(now,hero.id)).toBe(0);expect(group.every(m=>hp(now,m.id)===1)).toBe(true);
      expect(overwatchTargetProtection(now(),guard.id)).toBeUndefined();
      for(let i=0;i<12&&(now().active!==1||now().phase!==1);i++)await advance();
      expect([now().active,now().phase]).toEqual([1,1]);
      await closeOpening();
    }
    const ow=(t=guard)=>shot(tank,t,'Lascannon',{overwatch:true});
    const declare=(t=guard)=>({type:'declareOverwatch',id:tank.id,externalTarget:key(t.id)});
    await liveBlocked(b,live,declare(),/Fire Overwatch|недоступ/i);
    await liveOK(a,live,{type:'request'});
    await liveBlocked(b,live,declare(),/Fire Overwatch|недоступ/i);
    await liveOK(b,live,{type:'react'});
    if(mode==='outside window'){expect(now().phase).toBe(3);await liveBlocked(b,live,declare(),/Fire Overwatch/);return;}
    const targets=()=>manualOverwatchTargets(now(),now().models!.find(m=>m.id===tank.id)!).map(m=>key(m.id));
    const protectedNow=protectedUnit&&!life;
    expect(targets().includes('1-0')).toBe(!protectedNow);
    if(diff.length)expect(targets()).toContain('1-1');
    if(protectedNow){
      await liveBlocked(b,live,ow(),/Enraptured Damnation/);
      await liveBlocked(b,live,declare(),/допустимую цель Fire Overwatch/);
      expect(now().scores?.[2]?.cp).toBe(3);expect(now().overwatchTurn).toBeUndefined();
      if(!diff.length)return;
    }
    const target=protectedNow?diff[1]:guard;
    dice('overwatch',[6,6,1,4]);
    await liveOK(b,live,ow(target));await confirmAuditShotD(a);await finishAllocationsU(a,b,live,life?2:1);
    const p=now().lastShot?.dicePools?.[0];
    expect(p).toMatchObject({weapon:'Lascannon',hit:{threshold:6,rolls:[6],successes:[true]}});
    expect(p?.damage).toHaveLength(1);
    expect(now().scores?.[2]?.cp).toBe(life?3:2);
    expect(now().models!.filter(m=>key(m.id)===key(target.id)&&m.id!==hero.id&&m.wounds===0)).toHaveLength(1);
    for(const page of [a,b])await repay(page,events=>{
      expect(events.at(-1).after.lastShot.dicePools[0].hit.rolls).toEqual([6]);
      if(life)expect(events.some(e=>e.after.attackRollWindow?.precisionTargets?.includes(hero.id))).toBe(true);
    });
    console.log('F145_OW',JSON.stringify({mode,targets:targets(),cp:now().scores?.[2]?.cp,pool:p,hero:hp(now,hero.id)}));
  });
});
