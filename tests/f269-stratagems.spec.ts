import { readFileSync, writeFileSync } from "node:fs";
import pg from 'pg';
import { expect, test, type Page, type Browser } from '@playwright/test';
import { initial, missionPack, cultAmbushIngressMarkers, currentFightMovement, canPassFight, type Roster, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { connect } from './room-client';

test.skip(process.env.TECHLAB_CORE_BROWSER_AUDIT !== '1', 'Requires isolated browser audit configuration and database');

const profile = (name: string, keywords: string[], extras: Partial<Roster[number]['models'][number]> = {}): Roster[number] =>
  ({name, models:[{name,count:1,movement:8,wounds:8,oc:2,save:3,toughness:5,leadership:7,keywords,footprint:{shape:'round',diameter:25.4},...extras}]});
const plain = { id:'core-audit', name:'Core rules board', terrain:[],objectives:[] };

function seed(one:Roster,two:Roster, positions:number[], patch:Partial<Snapshot> = {}, registerDetachments=false) {
  let state=applyAction(initial,[],1,{type:'setRoster',roster:one,
    ...(registerDetachments?{detachments:patch.rosterDetachments?.[1],armyFaction:patch.armyFactions?.[1]}:{})}).state;
  state=applyAction(state,[],2,{type:'setRoster',roster:two,...(registerDetachments?{detachments:patch.rosterDetachments?.[2],armyFaction:patch.armyFactions?.[2]}:{})}).state;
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
  await expect.poll(()=>live.current().version).toBeGreaterThanOrEqual(ans.version!);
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
async function closeMorale(a:Page,b:Page){
 for(const p of [a,b]){
 const d=p.getByRole('dialog',{name:'Результат Battle-shock',exact:true});
 if(await d.isVisible())await d.getByRole('button',{name:'Продолжить',exact:true}).click();
 }
}
async function confirmAuditShotD(defender:Page) {
  const prior=defender.getByRole('dialog',{name:'Результат атаки',exact:true});
  const confirm=defender.getByRole('dialog').getByRole('button',{name:'Подтвердить',exact:true});
  for(let k=0;k<18&&!(await confirm.isVisible());k++){
    if(await prior.isVisible())await prior.getByRole('button',{name:'Закрыть',exact:true}).click();
    await defender.waitForTimeout(120);
  }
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




const P=await import('@techlab/protocol');
const {prepareRoster}=await import('../apps/server/roster.ts');
const gsc='Genestealer Cults',sm='Space Marines',ty='Tyranids';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,faction:string,...ms:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
const setupForm={reserves:[],deepStrike:[],passengers:[]};
const dice=(audit:string,faces:number[])=>writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit,faces,nonce:Date.now()}));


const necrons='Necrons',knights='Imperial Knights';
const nek=()=>card('Nekrosor Ammentar',necrons,row('Nekrosor Ammentar',1,'Enmitic disintegrators','Blade tail and whip coils','Unmaker Gauntlet','Nullstone field generator'));
const lok=(n=1)=>card('Lokhust Destroyers',necrons,row('Lokhust Destroyer',n,'Gauss cannon','Close combat weapon'));
const warrior=()=>card('Necron Warriors',necrons,row('Necron Warrior',10,'Gauss flayer','Close combat weapon'));
const army=()=>card('Armiger Warglaive',knights,row('Armiger Warglaive',1,'Thermal spear','Reaper chain-cleaver'));
const cp={primary:0,secondary:0,cp:0};
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
function atGap(origin:any,m:any,d:number,axis:'x'|'y',sign=1){
 m.angle=0;let l=0,h=40;
 for(let k=0;k<70;k++){const t=(l+h)/2;m.position={...origin.position,[axis]:origin.position[axis]+sign*t};if(P.baseDistance(origin,m)<d)l=t;else h=t;}
 m.position={...origin.position,[axis]:origin.position[axis]+sign*(l+h)/2};
 expect(P.baseDistance(origin,m)).toBeCloseTo(d,5);
}


const fresh=()=>({reserves:[],deepStrike:[],passengers:[]});
const stateFor=(owner:Seat,own:Roster,enemy:Roster,phase:number,active=owner,otherFaction=necrons,round=2,cpAmount=2)=>{
 const rival:Seat=owner===1?2:1;return seed(owner===1?own:enemy,owner===2?own:enemy,[],{round,active,firstPlayer:owner,phase,phaseOpening:round+':'+active+':'+phase,armyFactions:{[owner]:necrons,[rival]:otherFaction},rosterDetachments:{1:[],2:[]},setup:{defender:owner,sideWinner:owner,ready:[1,2],formations:{1:fresh(),2:fresh()}},scores:{1:{...cp,cp:cpAmount},2:{...cp,cp:cpAmount}}},true);
};
const settle=async(a:Page,b:Page,live:Awaited<ReturnType<typeof connect>>,skipMorale=false)=>{
 const now=()=>live.current().snapshot,side=(n:Seat)=>n===1?a:b;
 for(const n of [1,2] as const){
 if(skipMorale&&now().models?.some(m=>P.moraleAbilityOptions(now(),n,m.id).some(o=>o.recovery)))await liveOK(side(n),live,{type:'skipPhaseMoraleRecovery'});
 for(const o of P.openingRosterStratagemOptions(now(),n))await liveOK(side(n),live,{type:'declineOpeningRosterStratagem',rule:o.rule});
 for(const m of now().models??[])if(P.phaseDefenceOption(now(),n,m.id))await liveOK(side(n),live,{type:'resolvePhaseDefence',id:m.id,use:false});
 }
};
const phaseNext=async(a:Page,b:Page,live:Awaited<ReturnType<typeof connect>>)=>{
 const now=()=>live.current().snapshot,p=now().active===1?a:b;if(!now().pending)await liveOK(p,live,{type:'request'});
 const pending=now().pending;
 if(pending?.type==='transition'&&pending.reaction)await liveOK(pending.reaction===1?a:b,live,{type:'finishReaction'});
 for(const [n,page] of [[1,a],[2,b]] as const){const x=now().pending;if(x?.type==='transition'&&!x.approvals.includes(n))await liveOK(page,live,{type:'approve'});}
};


const scarabs=(n=3)=>card('Canoptek Scarab Swarms',necrons,row('Canoptek Scarab Swarm',n,'Feeder mandibles'));
const tech=()=>card('Techmarine','Adeptus Astartes',row('Techmarine',1,'Forge bolter','Grav-pistol','Omnissian Power Axe and Servo-arm'));
const psych=()=>card('Psychomancer',necrons,row('Psychomancer',1,'Abyssal lance – ranged','Abyssal lance – melee'));
const intercessors=()=>card('Intercessor Squad','Adeptus Astartes',row('Intercessor Sergeant',1,'Bolt Pistol','Bolt Rifle – Focused Fire','Knives and Fists'),row('Intercessor',4,'Bolt Pistol','Bolt Rifle – Focused Fire','Knives and Fists'));

const {enrichRegisteredRoster}=await import('../apps/server/roster.ts');


const name='Catacomb Command Barge',gauss='Gauss cannon',tesla='Tesla cannon',staff='Staff of light',fire='Staff of light – Ranged',fight='Staff of light – Melee',blade='Overlord’s blade',orb='Resurrection Orb';
const barge=async(withOrb=false,gun=gauss,leader=blade)=>(await enrichRegisteredRoster([await card(name,necrons,row(name,1,gun,leader,...(withOrb?[orb]:[])))]))[0];
const annihilation=async()=>(await enrichRegisteredRoster([await card('Annihilation Barge',necrons,row('Annihilation Barge',1,'Twin tesla destructor','Gauss cannon','Armoured bulk'))]))[0];
const wp=(s:Snapshot,m:any,n:string)=>P.boardModelProfile(s,m)!.weapons!.findIndex(w=>w.name===n);
const side=(a:Page,b:Page,n:Seat)=>n===1?a:b;
const finish=async(a:Page,b:Page,live:Awaited<ReturnType<typeof connect>>,owner:Seat,act:Record<string,unknown>,faces:number[],seq=1)=>{
 dice('actual profile '+seq,faces);await liveOK(side(a,b,owner),live,act);await confirmAuditShotD(side(a,b,owner===1?2:1));await finishAllocationsU(a,b,live,seq);await clearAttackResults(a,b);
};

const sis='Adepta Sororitas',det='Penitent Host',lash='Lash of Guilt';
const engine=()=>card('Penitent Engines',sis,row('Penitent Engines',1,'Penitent flamers','Twin penitent buzz-blades'));
const repentia=()=>card('Repentia Squad',sis,row('Repentia Superior',1,'Bolt pistol','Neural whips'),row('Sister Repentia',4,'Penitent eviscerator'));
const bss=()=>card('Battle Sisters Squad',sis,row('Sister Superior',1,'Bolt pistol','Boltgun','Close combat weapon'),row('Battle Sister',9,'Bolt pistol','Boltgun','Close combat weapon'));
const bad=/стратагем|доступ|допуст|цел|отряд|CP|выберите|фаз|ход|движ|Advance|Fall Back|уже|атак|бросок|Battle|чардж|Charge/i;
const vows=P.atonementVows, path=vows[0], absolution=vows[1], death=vows[2], verse='Verse of Holy Piety';
const priest=()=>card('Ministorum Priest',sis,row('Ministorum Priest',1,'Zealot’s vindictor – Ranged','Zealot’s vindictor – Melee'));
const arcos=()=>card('Arco-flagellants',sis,row('Arco-flagellants',3,'Arco-flails'));
const palatine=()=>card('Palatine',sis,row('Palatine',1,'Bolt pistol','Palatine blade'));
const vowBad=/Atonement|Vows|Verse|доступ|фаз|ход|допуст|перемещ|дюйм|движ|дистанц|Advance|нельзя/i;
const getModel=(s:Snapshot,id:string)=>s.models!.find(m=>m.id===id)!;
const moveVal=(s:Snapshot,m:any)=>P.movementCharacteristic(s,getModel(s,m.id));
const mkState=(owner:Seat,own:Roster,enemy:Roster,active:Seat,first:Seat,phase=0,patch:Partial<Snapshot>={},theirFaction=knights,detachment=det)=>{
 const rival:Seat=owner===1?2:1;
 return seed(owner===1?own:enemy,owner===2?own:enemy,[],{round:2,active,firstPlayer:first,phase,phaseOpening:'2:'+active+':'+phase,armyFactions:{[owner]:sis,[rival]:theirFaction},rosterDetachments:{[owner]:[detachment],[rival]:[]},setup:{defender:owner,sideWinner:owner,ready:[1,2],formations:{1:fresh(),2:fresh()}},scores:{1:{...cp,cp:2},2:{...cp,cp:2}},miracleDice:{},miracleSerial:0,...patch},true);
};
const mv=(models:any[],distance:number)=>({type:'reformUnit',id:models[0].id,moves:models.map(m=>({id:m.id,position:{x:m.position!.x+distance,y:m.position!.y},angle:0}))});
const activeVow=(s:Snapshot,n:Seat)=>P.activeAtonementVow(s,n);
const next=async(a:Page,b:Page,live:Awaited<ReturnType<typeof connect>>)=>{
 const now=()=>live.current().snapshot;await settle(a,b,live,true);
 if(now().phase===4)for(let i=0;i<14;i++){const f=P.currentFightMovement(now());if(f){await liveOK(side(a,b,f.next),live,{type:'passFightMovement',step:f.step});continue;}const n=([1,2] as const).find(n=>P.canPassFight(now(),n));if(n){await liveOK(side(a,b,n),live,{type:'passFight'});continue;}break;}
 if(!now().pending)await liveOK(side(a,b,now().active),live,{type:'request'});
 const pending=now().pending;
 if(pending?.type==='transition'&&pending.reaction)await liveOK(side(a,b,pending.reaction),live,{type:'finishReaction'});
 for(const n of [1,2] as const){for(const rule of P.closingObjectiveStratagemOptions(now(),n))await liveOK(side(a,b,n),live,{type:'declineOpeningObjectiveStratagem',rule});for(const opt of P.closingRosterStratagemOptions(now(),n))await liveOK(side(a,b,n),live,{type:'declineClosingRosterStratagem',rule:opt.rule});}
 for(const [n,page] of [[1,a],[2,b]] as const){const x=now().pending;if(x?.type==='transition'&&!x.approvals.includes(n))await liveOK(page,live,{type:'approve'});}
};
const pick=(vow:string)=>({type:'selectAtonementVow',vow});
function place(s:Snapshot,owner:Seat){
 const groups=new Map<string,any[]>();for(const m of s.models!.filter(m=>m.owner===owner)){const key=unit(m.id);groups.set(key,[...(groups.get(key)??[]),m]);}
 for(const [i,ms] of [...groups.values()].entries()){ms.forEach((m,j)=>{m.position={x:5+1.45*(j%3),y:4+i*9+1.45*Math.floor(j/3)};m.angle=0;});expect(P.coherence(ms)).toBe(true);}
 s.models!.filter(m=>m.owner!==owner).forEach((m,i)=>{m.position={x:46+1.4*(i%3),y:12+1.4*Math.floor(i/3)};m.angle=0;});
 return [...groups.values()];
}
const engineCombat=()=>card('Penitent Engines',sis,row('Penitent Engines',1,'Penitent flamers','Penitent buzz-blade','Penitent Flail'));
const catechism='Catechism of Divine Penitence',refrain='Refrain of Enduring Faith',psalm='Psalm of Righteous Judgement';
const canon=()=>card('Canoness',sis,row('Canoness',1,'Inferno pistol','Blessed blade'));
const enhance=(u:Roster[number],e:string,attachedTo?:number)=>({...u,enhancements:[e],...(attachedTo===undefined?{}:{attachedTo})});
const gm=(s:Snapshot,id:string)=>s.models!.find(m=>m.id===id)!;
const wb=(s:Snapshot,m:any)=>P.boardModelProfile(s,gm(s,m.id))!;
const zeal='Boundless Zeal',devout='Devout Fanaticism',redemption='Final Redemption';
const liveMembers=(s:Snapshot,owner:Seat,uid:string)=>s.models!.filter(m=>m.owner===owner&&m.id.startsWith(uid+'-')&&m.wounds>0);
const toward=(m:any,e:any,d:number)=>{const dx=e.position!.x-m.position!.x,dy=e.position!.y-m.position!.y,L=Math.hypot(dx,dy);return {x:m.position!.x+d*dx/L,y:m.position!.y+d*dy/L};};
const scopes=['nonpen shoot','nonpen charge','penitent both','mixed both','decline','no CP','wrong detachment'] as const;
for(const owner of [1,2] as const)for(const mode of scopes)test('F269 Boundless Zeal '+mode+' seat '+owner,async({browser,baseURL},info)=>{
 test.setTimeout(100000);const rival:Seat=owner===1?2:1,pen=mode==='penitent both',mixed=mode==='mixed both',paid=mode.includes('shoot')||mode.includes('charge')||mode.includes('both');
 const own=await enrichRegisteredRoster(pen?[await engineCombat()]:mixed?[await bss(),{...await priest(),attachedTo:0}]:[await bss()]);
 const enemy=await enrichRegisteredRoster([await tech()]);
 const s=mkState(owner,own,enemy,owner,owner,1,{scores:{[owner]:{...cp,cp:mode==='no CP'?0:2},[rival]:{...cp,cp:2}}},'Adeptus Astartes',mode==='wrong detachment'?'Army of Faith':det);
 const ours=s.models!.filter(m=>m.owner===owner),foe=s.models!.find(m=>m.owner===rival)!,src=ours[0];
 ours.forEach((m,i)=>{m.position={x:20+1.5*(i%3),y:18+1.5*Math.floor(i/3)};m.angle=0;});
 atGap(src,foe,.5,'x',-1);expect(P.coherence(ours)).toBe(true);
 await room(browser,baseURL!,s,async(a,b,live)=>{
 const p=side(a,b,owner),q=side(a,b,rival),now=()=>live.current().snapshot,uid=unit(src.id);
 const use={type:'useRosterStratagem',rule:zeal,units:[uid],...(mode==='nonpen shoot'?{weaponMode:'fallBackShoot'}:mode==='nonpen charge'?{weaponMode:'fallBackCharge'}:{})};
 await liveBlocked(p,live,use,bad);
 await liveOK(p,live,{type:'declareFallBack',id:src.id,mode:'ordered'});
 expect(P.recentFallBackStratagemOptions(now(),owner).some(o=>o.rule===zeal)).toBe(false);
 await liveBlocked(p,live,use,bad);
 const moves=ours.map(m=>({id:m.id,position:{x:m.position!.x+4,y:m.position!.y}}));
 await liveOK(p,live,{type:'finishFallBack',unit:uid,moves});
 const opts=P.recentFallBackStratagemOptions(now(),owner).filter(o=>o.rule===zeal);
 console.log('F269 ZEAL',mode,owner,JSON.stringify(opts));
 if(mode==='no CP'||mode==='wrong detachment'){expect(opts).toHaveLength(0);await liveBlocked(p,live,use,bad);}
 else {expect(opts.length).toBeGreaterThan(0);await liveBlocked(q,live,use,bad);
 if(paid){await liveOK(p,live,use);expect(now().scores?.[owner]?.cp).toBe(1);await liveBlocked(p,live,use,bad);}
 else {await liveOK(p,live,{type:'declineFallBackStratagem'});await liveBlocked(p,live,use,bad);}}
 const shooting=paid&&mode!=='nonpen charge',charging=paid&&mode!=='nonpen shoot';
 expect(!!P.fallBackFor(now(),uid)?.shootAfter).toBe(shooting);expect(!!P.fallBackFor(now(),uid)?.chargeAfter).toBe(charging);
 await settle(a,b,live,true);await phaseNext(a,b,live);expect(now().phase).toBe(2);
 const shot={type:'proposeShot',attacker:src.id,target:foe.id,weapon:wp(now(),src,pen?'Penitent flamers':'Bolt pistol')};
 if(shooting){await finish(a,b,live,owner,shot,Array(80).fill(1));expect(now().lastShot).toBeDefined();}
 else await liveBlocked(p,live,shot,/Fall Back|стрельб|отступ|доступ/i);
 await settle(a,b,live,true);await phaseNext(a,b,live);expect(now().phase).toBe(3);
 const charge={type:'rollCharge',id:src.id,targets:[unit(foe.id)]};
 if(charging){dice('F269 charge',[6,6]);await liveOK(p,live,charge);expect(P.chargeFor(now(),uid)?.failed).toBeFalsy();}
 else await liveBlocked(p,live,charge,/Fall Back|чардж|отступ|Charge/i);
 await p.screenshot({path:info.outputPath('zeal.png')});
 });
});
for(const owner of [1,2] as const)for(const mode of ['miss','saved','loss','decline repeat','nonpen','no CP','wrong detachment'] as const)test('F269 Devout Fanaticism '+mode+' seat '+owner,async({browser,baseURL},info)=>{
 test.setTimeout(100000);const rival:Seat=owner===1?2:1,non=mode==='nonpen';
 const own=await enrichRegisteredRoster([non?await bss():await arcos()]);
 const enemy=await enrichRegisteredRoster([await tech(),await tech()]);
 const s=mkState(owner,own,enemy,rival,rival,2,{scores:{[owner]:{...cp,cp:mode==='no CP'?0:2},[rival]:{...cp,cp:0}}},'Adeptus Astartes',mode==='wrong detachment'?'Army of Faith':det);
 const ours=s.models!.filter(m=>m.owner===owner),[far,near]=s.models!.filter(m=>m.owner===rival);
 ours.forEach((m,i)=>{m.position={x:20,y:16.7+2.3*i};m.angle=0;});far.position={x:31,y:19};near.position={x:28,y:19};
 await room(browser,baseURL!,s,async(a,b,live)=>{
 const p=side(a,b,owner),q=side(a,b,rival),now=()=>live.current().snapshot,uid=unit(ours[0].id);
 const choice=()=>now().proximityMove?.options.find(o=>o.rule===devout),pick={type:'acceptProximityMove',unit:uid,reactionRule:devout,surgeTarget:unit(near.id)};
 const shot=(m:any,t:any)=>({type:'proposeShot',attacker:m.id,target:t.id,weapon:wp(now(),m,'Grav-pistol')});
 await liveBlocked(p,live,pick,bad);await liveOK(q,live,shot(far,ours[0]));expect(choice()).toBeUndefined();
 dice('F269 Devout shot',mode==='saved'?[5,5,6,...Array(40).fill(6)]:mode==='loss'?[5,1,6,1,...Array(60).fill(1)]:Array(60).fill(1));
 await confirmAuditShotD(p);await finishAllocationsU(a,b,live);await clearAttackResults(a,b);
 console.log('F269 DEVOUT',mode,owner,JSON.stringify({choice:choice(),last:now().lastShot?.dicePools,alive:liveMembers(now(),owner,uid).length}));if(mode==='loss')expect(liveMembers(now(),owner,uid)).toHaveLength(2);if(mode==='saved')expect(now().lastShot?.dicePools?.[0].saves.every(x=>x.saved)).toBe(true);
 if(non||mode==='no CP'||mode==='wrong detachment'){expect(choice()).toBeUndefined();await liveBlocked(p,live,pick,bad);return;}
 expect(choice()).toMatchObject({unit:uid,surge:true});expect(now().proximityMove?.owner).toBe(owner);
 await liveBlocked(q,live,pick,bad);
 if(mode==='decline repeat'){await liveOK(p,live,{type:'skipProximityMove',unit:uid});expect(choice()).toBeUndefined();await finish(a,b,live,rival,shot(near,ours[1]),Array(60).fill(1),2);expect(choice()).toBeDefined();}
 if(mode!=='decline repeat'){
 expect([...P.surgeMoveTargets(now(),owner,uid,devout).keys()]).toEqual([unit(near.id)]);
 await liveBlocked(p,live,{...pick,surgeTarget:unit(far.id)},/ближайш|Surge/i);
 }
 dice('F269 surge',[4]);await liveOK(p,live,pick);expect(choice()).toMatchObject({limit:4});expect(now().scores?.[owner]?.cp).toBe(1);
 const mv=(d:number)=>({type:'finishProximityMove',unit:uid,moves:liveMembers(now(),owner,uid).map(m=>({id:m.id,position:toward(m,near,d)}))});
 await liveBlocked(p,live,{type:'finishProximityMove',unit:uid,moves:liveMembers(now(),owner,uid).map(m=>({id:m.id,position:{x:m.position!.x-4,y:m.position!.y}}))},/ближе|контакт|близк|Surge/i);await liveBlocked(p,live,mv(4.05),/лимит|дальн|дистанц|4″|Surge/i);
 await liveOK(p,live,mv(4));expect(choice()).toBeUndefined();expect(now().scores?.[owner]?.cp).toBe(1);
 if(mode!=='decline repeat'){await finish(a,b,live,rival,shot(near,liveMembers(now(),owner,uid)[0]),Array(60).fill(1),2);expect(choice()).toBeUndefined();}
 await p.screenshot({path:info.outputPath('devout.png')});
 });
});
for(const owner of [1,2] as const)for(const mode of ['hold','enemy takes','outside','nonpen','not all dead','no CP','wrong detachment','decline'] as const)test('F269 Final Redemption '+mode+' seat '+owner,async({browser,baseURL},info)=>{
 test.setTimeout(100000);const rival:Seat=owner===1?2:1;
 const own=await enrichRegisteredRoster([mode==='nonpen'?await bss():await arcos()]),enemy=await enrichRegisteredRoster([await army()]);
 const s=mkState(owner,own,enemy,rival,rival,2,{scores:{[owner]:{...cp,cp:mode==='no CP'?0:2},[rival]:{...cp,cp:0}},objectiveState:[{controller:owner}]},knights,mode==='wrong detachment'?'Army of Faith':det);
 const ours=s.models!.filter(m=>m.owner===owner),foe=s.models!.find(m=>m.owner===rival)!,victim=ours[0];
 const marker={name:'West Gate',marker:{x:20,y:20}};s.layout={...plain,objectives:[marker]};
 victim.position={x:20,y:20};victim.angle=0;victim.wounds=1;
 if(mode==='outside')victim.position.x=26;
 for(const [i,m] of ours.slice(1).entries()){m.wounds=mode==='not all dead'?m.wounds:0;m.position=mode==='not all dead'?{x:20+1.45*(i+1),y:20}:null;}
 foe.position={x:mode==='enemy takes'?23.5:31,y:20};foe.angle=0;
 if(mode==='enemy takes'){// The objective was already controlled at the previous phase boundary; an enemy may have gained OC this phase.
  expect(P.modelInObjectiveRange(foe,marker)).toBe(true);
 }
 await room(browser,baseURL!,s,async(a,b,live)=>{
 const p=side(a,b,owner),q=side(a,b,rival),now=()=>live.current().snapshot,uid=unit(victim.id),use={type:'useObjectiveStratagem',rule:redemption,unit:uid,objective:0};
 await liveBlocked(p,live,use,bad);await finish(a,b,live,rival,{type:'proposeShot',attacker:foe.id,target:victim.id,weapon:wp(now(),foe,'Thermal spear')},[6,1,6,1,...Array(70).fill(1)]);
 expect(gm(now(),victim.id).wounds).toBe(0);
 const reaction=now().proximityMove?.options.find(o=>o.rule===devout);if(reaction)await liveOK(p,live,{type:'skipProximityMove',unit:uid});
 const targets=P.objectiveStratagemTargets(now(),owner,redemption),opt=P.destroyedObjectiveStratagemOptions(now(),owner);
 console.log('F269 REDEMPTION',mode,owner,JSON.stringify({targets,opt,c:now().manualStratagemCasualties,objective:now().objectiveState,oc:P.objectiveControlForState(now())}));
 const eligible=['hold','enemy takes','decline'].includes(mode);
 if(!eligible){expect(opt).not.toContain(redemption);await liveBlocked(p,live,use,bad);return;}
 expect(opt).toContain(redemption);await liveBlocked(q,live,use,bad);
 if(mode==='decline'){await liveOK(p,live,{type:'declineOpeningObjectiveStratagem',rule:redemption});await liveBlocked(p,live,use,bad);expect(now().scores?.[owner]?.cp).toBe(2);return;}
 await liveOK(p,live,use);expect(now().scores?.[owner]?.cp).toBe(1);expect(now().objectiveState?.[0]).toMatchObject({secured:owner,controller:owner});
 await liveBlocked(p,live,use,bad);await p.screenshot({path:info.outputPath('redemption.png')});
 await settle(a,b,live,true);await phaseNext(a,b,live);
 expect(now().phase).toBe(3);expect(now().objectiveState?.[0]?.controller).toBe(mode==='enemy takes'?rival:owner);
 expect(now().objectiveState?.[0]?.secured).toBe(mode==='enemy takes'?undefined:owner);
 });
});
for(const owner of [1,2] as const)test('F269 Final Redemption actual contested after first loss seat '+owner,async({browser,baseURL},info)=>{
 test.setTimeout(100000);const rival:Seat=owner===1?2:1;
 const own=await enrichRegisteredRoster([await arcos()]),enemy=await enrichRegisteredRoster([await tech(),await tech()]);
 const s=mkState(owner,own,enemy,rival,rival,2,{scores:{[owner]:{...cp,cp:2},[rival]:{...cp,cp:0}},objectiveState:[{controller:owner}]},'Adeptus Astartes');
 const ours=s.models!.filter(m=>m.owner===owner),[far,near]=s.models!.filter(m=>m.owner===rival);
 const marker={name:'West Gate',marker:{x:20,y:20}};s.layout={...plain,objectives:[marker]};
 ours[0].position={x:17.8,y:20};ours[1].position={x:19.3,y:20};ours[2].position=null;ours[2].wounds=0;
 ours[0].wounds=1;ours[1].wounds=1;
 far.position={x:12,y:20};near.position={x:23.4,y:20};near.angle=0;
 expect(P.objectiveControlForState(s)[0].controller).toBe(owner);
 await room(browser,baseURL!,s,async(a,b,live)=>{
 const p=side(a,b,owner),q=side(a,b,rival),now=()=>live.current().snapshot,uid=unit(ours[0].id),use={type:'useObjectiveStratagem',rule:redemption,unit:uid,objective:0};
 for(const [i,src] of [far,near].entries()){
 const target=liveMembers(now(),owner,uid)[0];await finish(a,b,live,rival,{type:'proposeShot',attacker:src.id,target:target.id,weapon:wp(now(),src,'Grav-pistol')},[5,1,6,1,...Array(80).fill(1)],i+1);
 const alive=liveMembers(now(),owner,uid);expect(alive).toHaveLength(1-i);
 if(now().proximityMove?.options.some(o=>o.rule===devout))await liveOK(p,live,{type:'skipProximityMove',unit:uid});
 if(i===0){expect(P.destroyedObjectiveStratagemOptions(now(),owner)).not.toContain(redemption);expect(P.objectiveControlForState(now())[0].controller).toBeNull();expect(now().objectiveState?.[0].controller).toBe(owner);}
 }
 console.log('F269 actual contested',owner,JSON.stringify({state:now().objectiveState,casualties:now().manualStratagemCasualties,target:P.objectiveStratagemTargets(now(),owner,redemption),oc:P.objectiveControlForState(now())}));
 expect(P.destroyedObjectiveStratagemOptions(now(),owner)).toContain(redemption);
 await liveOK(p,live,use);expect(now().objectiveState?.[0]).toMatchObject({controller:owner,secured:owner});expect(now().scores?.[owner]?.cp).toBe(1);
 await p.screenshot({path:info.outputPath('contested.png')});await phaseNext(a,b,live);expect(now().objectiveState?.[0]?.controller).toBe(rival);expect(now().objectiveState?.[0]?.secured).toBeUndefined();
 });
});
for(const owner of [1,2] as const)for(const mode of ['boundary 3','boundary 3.05','dead Priest','last Priest','uncontrolled'] as const)test('F269 Redemption extra '+mode+' seat '+owner,async({browser,baseURL},info)=>{
 const rival:Seat=owner===1?2:1,attached=mode==='dead Priest'||mode==='last Priest',own=await enrichRegisteredRoster(attached?[await bss(),{...await priest(),attachedTo:0}]:[await arcos()]),enemy=await enrichRegisteredRoster([await army()]);
 const s=mkState(owner,own,enemy,rival,rival,2,{scores:{[owner]:{...cp,cp:2},[rival]:{...cp,cp:0}},objectiveState:[{controller:mode==='uncontrolled'?rival:owner}]},knights);
 const ours=s.models!.filter(m=>m.owner===owner),foe=s.models!.find(m=>m.owner===rival)!,victim=mode==='last Priest'?ours.find(m=>m.name==='Ministorum Priest')!:ours[0],marker={name:'West Gate',marker:{x:20,y:20}};
 s.layout={...plain,objectives:[marker]};for(const m of ours){m.wounds=m===victim?1:0;m.position=m===victim?{x:20,y:20}:null;m.angle=0;}
 foe.position={x:31,y:20};foe.angle=0;
 if(mode.startsWith('boundary')){let l=20,h=29;for(let i=0;i<60;i++){let mid=(l+h)/2;victim.position={x:mid,y:20};if(P.modelInObjectiveRange(victim,marker))l=mid;else h=mid;}victim.position={x:l+(mode==='boundary 3.05'?.05:0),y:20};expect(P.modelInObjectiveRange(victim,marker)).toBe(mode==='boundary 3');}
 await room(browser,baseURL!,s,async(a,b,live)=>{
 const p=side(a,b,owner),q=side(a,b,rival),now=()=>live.current().snapshot,uid=unit(victim.id),use={type:'useObjectiveStratagem',rule:redemption,unit:uid,objective:0};
 await finish(a,b,live,rival,{type:'proposeShot',attacker:foe.id,target:victim.id,weapon:wp(now(),foe,'Thermal spear')},[6,1,6,1,...Array(70).fill(1)]);
 expect(gm(now(),victim.id).wounds).toBe(0);const opt=P.destroyedObjectiveStratagemOptions(now(),owner);
 console.log('F269 Redemption extra',mode,owner,JSON.stringify({opt,keywords:ours.map(m=>({name:m.name,keys:m.keywords,w:m.wounds})),casualty:now().manualStratagemCasualties}));
 const yes=mode==='boundary 3'||mode==='last Priest';
 expect(opt.includes(redemption)).toBe(yes);if(yes){await liveOK(p,live,use);expect(now().objectiveState?.[0]?.secured).toBe(owner);expect(now().scores?.[owner]?.cp).toBe(1);}
 else {await liveBlocked(p,live,use,bad);expect(now().scores?.[owner]?.cp).toBe(2);}
 await p.screenshot({path:info.outputPath('redemption-extra.png')});
 });
});
for(const owner of [1,2] as const)for(const mode of ['external miss','external hit','mixed live Priest','mixed dead Priest','battle shocked','dead unit'] as const)test('F269 Devout extra '+mode+' seat '+owner,async({browser,baseURL},info)=>{
 const rival:Seat=owner===1?2:1,mixed=mode.startsWith('mixed'),dead=mode==='dead unit';
 const own=await enrichRegisteredRoster(mixed?[await bss(),{...await priest(),attachedTo:0}]:[await arcos()]),enemy=await enrichRegisteredRoster([await tech()]);
 const s=mkState(owner,own,enemy,rival,rival,2,{scores:{[owner]:{...cp,cp:2},[rival]:{...cp,cp:0}}},'Adeptus Astartes');
 const ours=s.models!.filter(m=>m.owner===owner),foe=s.models!.find(m=>m.owner===rival)!;
 ours.forEach((m,i)=>{m.position={x:20+1.45*(i%3),y:18+1.45*Math.floor(i/3)};m.angle=0;if(mode==='battle shocked')m.battleShocked=true;});
 if(mixed){const priest=ours.find(m=>m.name==='Ministorum Priest')!;for(const m of ours)if(m!==ours[0]&&m!==priest){m.wounds=0;m.position=null;}ours[0].position={x:20,y:17.8};priest.position={x:20,y:20.2};if(mode==='mixed dead Priest'){priest.wounds=0;priest.position=null;}}else for(const [i,m] of ours.entries())m.position={x:20,y:16.7+2.3*i};
 if(dead){ours[0].wounds=1;for(const m of ours.slice(1)){m.wounds=0;m.position=null;}}
 foe.position={x:31,y:19};foe.angle=0;
 await room(browser,baseURL!,s,async(a,b,live)=>{
 const p=side(a,b,owner),q=side(a,b,rival),now=()=>live.current().snapshot,uid=unit(ours[0].id),w=wp(now(),foe,'Grav-pistol');
 const pick={type:'acceptProximityMove',unit:uid,reactionRule:devout,surgeTarget:unit(foe.id)};
 if(mode.startsWith('external')){
  await liveOK(q,live,{type:'declareManualAttack',id:foe.id,targets:[uid]});
  expect(now().proximityMove?.options.some(o=>o.rule===devout)).toBeFalsy();
  await liveOK(q,live,{type:'proposeManualShooting',attacker:foe.id,targets:[{unit:uid,hit:mode==='external hit',weapons:mode==='external hit'?[{model:foe.id,index:w}]:[]}],remaining:[]});
  expect(now().proximityMove?.options.some(o=>o.rule===devout)).toBeFalsy();
  await liveOK(p,live,{type:'approve'});
 }else await finish(a,b,live,rival,{type:'proposeShot',attacker:foe.id,target:ours[0].id,weapon:w},dead?[5,1,6,1,...Array(80).fill(1)]:Array(60).fill(1));
 const option=now().proximityMove?.options.find(o=>o.rule===devout);const yes=mode.startsWith('external')||mode==='mixed live Priest';
 console.log('F269 Devout extra',mode,owner,JSON.stringify({option,alive:liveMembers(now(),owner,uid).length}));
 expect(!!option).toBe(yes);
 if(yes){dice('F269 extra surge',[3]);await liveOK(p,live,pick);expect(now().scores?.[owner]?.cp).toBe(1);await liveOK(p,live,{type:'finishProximityMove',unit:uid,moves:liveMembers(now(),owner,uid).map(m=>({id:m.id,position:toward(m,foe,3)}))});}
 else {await liveBlocked(p,live,pick,bad);expect(now().scores?.[owner]?.cp).toBe(2);}
 await p.screenshot({path:info.outputPath('devout-extra.png')});
 });
});
