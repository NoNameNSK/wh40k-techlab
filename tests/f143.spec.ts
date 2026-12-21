import { writeFileSync } from "node:fs";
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
const modes=['plus B','reroll mixed','keep mixed','unpaid','0 CP','free Lictor','wrong detachment','wrong turn','wrong phase','12.00','12.05','far support'] as const;
for(const mode of modes)test('ФРАКЦИЯ-143 Divine Imperative · '+mode,async({browser,baseURL})=>{
  test.setTimeout(95000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {openingRosterStratagemOptions,baseDistance,inMeleeRange,chargeFor,chargeLimit,chargeDeclarationStratagemOptions}=await import('@techlab/protocol');
  const row=(name:string,...weapons:string[])=>({name,number:1,weapons:weapons.map(name=>({name,number:1}))});
  const card=async(name:string,m:ReturnType<typeof row>)=>(await prepareRoster({armyData:{card:{name,models:{models:{0:m}}}}}))[0];
  const [ab,li,ca]=await Promise.all([card('Abominant',row('Abominant','Power sledgehammer')),
    card('Lictor',row('Lictor','Lictor claws and talons')),card('Captain',row('Captain','Master-crafted Power Weapon'))]);
  const boundary=mode.startsWith('12.');
  const state=seed([ab,li,...(mode==='far support'?[li]:[])],[ca,ca],[],{
    phase:mode==='wrong phase'?2:3,active:mode==='wrong turn'?2:1,round:2,phaseOpening:mode==='wrong turn'?'2:2:3':mode==='wrong phase'?'2:1:2':'2:1:3',
    armyFactions:{1:'Genestealer Cults',2:'Adeptus Astartes'},
    rosterDetachments:{1:[mode==='wrong detachment'?'Heroes of the Uprising':'Final Day'],2:[]},
    scores:{1:{primary:0,secondary:0,cp:mode==='0 CP'?0:3},2:{primary:0,secondary:0,cp:0}},
  },true);
  const [own,lictor,...others]=state.models!.filter(m=>m.owner===1);
  const [A,B]=state.models!.filter(m=>m.owner===2);
  const set=(m:typeof own,x:number,y:number)=>{m.position={x,y};m.angle=0;};
  set(own,24,14.5);set(lictor,mode==='free Lictor'?15:20,20);set(A,22.5,20);set(B,25.5,20);
  if(boundary){set(A,13,14.5);set(lictor,24-((own.width+lictor.width)/2/25.4)-Number(mode),14.5);}
  if(mode==='far support'){set(others[0],38,16);set(B,35.35,16);}
  if(boundary)expect(baseDistance(own,lictor)).toBeCloseTo(Number(mode),5);
  if(mode!=='free Lictor')expect(inMeleeRange(lictor,[A])).toBe(true);
  expect(inMeleeRange(lictor,[B])).toBe(false);
  const name='Divine Imperative', payer={type:'useRosterStratagem',rule:name,units:['1-0']};
  const roll={type:'rollCharge',id:own.id};
  const pick=(...targets:string[])=>({type:'chooseChargeTargets',id:own.id,targets});
  const invalid=['0 CP','free Lictor','wrong detachment','wrong turn','wrong phase','12.05'].includes(mode);
  const reroll=mode==='reroll mixed'||mode==='keep mixed'||mode==='far support';
  await room(browser,baseURL!,state,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    for(const seat of [1,2] as const)for(const x of openingRosterStratagemOptions(now(),seat))
      await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:x.rule});
    await liveBlocked(a,live,payer,/Divine Imperative|стратагем/i);
    if(mode==='wrong turn'||mode==='wrong phase'){
      await liveBlocked(a,live,roll,/чардж/i);return;
    }
    const faces=mode==='reroll mixed'?[1,2,2,2]:mode==='far support'?[6,6]:boundary?[6,6]:[2,2];
    writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'F143',mode,faces}));
    await liveOK(a,live,roll);
    const get=()=>chargeFor(now(),'1-0');
    if(invalid){
      expect(now().pendingChargeDeclaration).toBeFalsy();
      expect(get()?.bonus??0).toBe(0);
      await liveBlocked(a,live,payer,/Divine Imperative|стратагем/i);
      return;
    }
    expect(now().pendingChargeDeclaration?.id).toBe(own.id);
    expect(now().pendingChargeDeclaration?.targets??[]).toEqual([]);
    expect(get()).toBeFalsy();
    expect(chargeDeclarationStratagemOptions(now(),1).some(x=>x.rule===name)).toBe(true);
    await liveBlocked(b,live,payer,/Divine Imperative|стратагем/i);
    if(mode==='unpaid'){
      await liveOK(a,live,{type:'declineChargeDeclarationStratagem'});
      expect(get()?.dice).toEqual([2,2]);expect(chargeLimit(get()!)).toBe(4);
      await liveBlocked(a,live,pick('2-1'),/чардж/i);
      expect(now().scores![1]!.cp).toBe(3);
      return;
    }
    if(reroll){
      const control=a.getByRole('button',{name:/Divine Imperative · с перебросом · 1 CP/});
      await expect(control).toBeVisible();
      await control.click();
      await expect.poll(()=>now().scores![1]!.cp).toBe(2);
    } else {
      const button=a.getByRole('button',{name:'Divine Imperative · 1 CP',exact:true});
      await expect(button).toBeVisible(); await button.click();
      await expect.poll(()=>now().scores![1]!.cp).toBe(2);
    }
    expect(now().scores![1]!.cp).toBe(2);
    expect(get()?.bonus).toBe(1);
    expect(get()?.targets??[]).toEqual([]);
    await liveBlocked(a,live,payer,/Divine Imperative|стратагем/i);
    if(mode==='12.00'){expect(chargeLimit(get()!)).toBe(13);return;}
    if(mode==='reroll mixed'){
      expect(get()?.dice).toEqual([1,2]);expect(chargeLimit(get()!)).toBe(4);
      await liveOK(a,live,{type:'rerollCharge',id:own.id});
      expect(get()?.dice).toEqual([2,2]);expect(get()?.rerolled).toBe(true);
      expect(now().scores![1]!.cp).toBe(2);
      await liveBlocked(a,live,{type:'rerollCharge',id:own.id},/переброс/i);
    }
    if(reroll)await liveBlocked(a,live,pick('2-1'),/Divine Imperative|дружествен/i);
    if(mode==='far support')return;
    expect(chargeLimit(get()!)).toBe(5);
    await liveOK(a,live,reroll?pick('2-0','2-1'):pick('2-1'));
    const end=reroll?{x:24,y:18.2}:{x:26,y:17.9};
    if(reroll)await liveBlocked(a,live,{type:'positionSelection',id:own.id,moves:[{id:own.id,position:{x:26,y:17.9}}]},/чардж|цели|цель|бой|engagement/i);
    await liveOK(a,live,{type:'positionSelection',id:own.id,moves:[{id:own.id,position:end}]});
    const moved=now().models!.find(m=>m.id===own.id)!;
    expect(moved.position).toMatchObject(end);
    expect(get()?.moved).toBe(true);
    expect(get()?.movedModels).toContain(own.id);
    expect(inMeleeRange(moved,[A])).toBe(reroll);
    expect(inMeleeRange(moved,[B])).toBe(true);
    for(const p of [a,b]){
      await expect(p.locator('[data-board-model="'+own.id+'"]')).toBeVisible();
      const rp=await p.request.get('/api/rooms/'+live.current().code+'/replay');
      expect(rp.ok()).toBe(true);
      const ev=(await rp.json()).events;
      expect(ev.some((e:any)=>e.after.pendingChargeDeclaration?.id===own.id&&!e.after.charges?.['1-0'])).toBe(true);
      expect(ev.at(-1).after.models.find((m:any)=>m.id===own.id).position).toMatchObject(end);
    }
    console.log('F143_RESULT',JSON.stringify({mode,end,charge:get(),cp:now().scores![1]!.cp,A:inMeleeRange(moved,[A]),B:inMeleeRange(moved,[B])}));
  });
});
