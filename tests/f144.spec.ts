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
const modes=['auger UI','normal 3','capped 4','different recipient','donor 9.00','donor 9.05','donor hidden','recipient 9.00','recipient 9.05','recipient hidden','excluded','wrong turn','no window','buff','unbuffed','expiry'] as const;
for(const mode of modes)test('ФРАКЦИЯ-144 · Synaptic Auger and Psionic Parasitism · '+mode,async({browser,baseURL})=>{
  test.setTimeout(90000);
  const {prepareRoster}=await import('../apps/server/roster.ts');
  const {baseDistance,visibleToShooter,hasKeyword,boardModelProfile,openingRosterStratagemOptions,psionicParasitismOptions,psionicParasitismApplies}=await import('@techlab/protocol');
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const card=async(name:string,...models:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];
  const [magus,neo,neuro,tyr,garg,foe,pure,pat]=await Promise.all([
    card('Magus',row('Magus',1,'Autopistol','Force stave')),
    card('Neophyte Hybrids',row('Neophyte Hybrid',1,'Autopistol','Chainsword'),row('Neophyte Hybrid',9,'Hybrid firearm','Close combat weapon')),
    card('Neurolictor',row('Neurolictor',1,'Piercing claws and talons')),
    card('Winged Hive Tyrant',row('Winged Hive Tyrant',1,'Monstrous scything talons')),
    card('Gargoyles',row('Gargoyles',10,'Fleshborer','Blinding venom')),
    card('Captain',row('Captain',1,'Master-crafted Power Weapon')),
    card('Purestrain Genestealers',row('Purestrain Genestealer',5,'Cult claws and talons')),
    card('Patriarch',row('Patriarch',1,'Patriarch’s claws')),
  ]);
  const shooting=['buff','unbuffed','expiry'].includes(mode);
  const auger=['auger UI','capped 4','different recipient'].includes(mode);
  const active=mode==='wrong turn'?2:1;
  const s=seed([magus,neo,neuro,{...tyr,enhancements:auger?['Synaptic Auger']:[]},
    ...(shooting?[garg]:[]),...(mode==='excluded'?[pure,pat]:[])],[foe],[],{
    round:2,active,phase:1,phaseOpening:'2:'+active+':1',armyFactions:{1:'Genestealer Cults',2:'Adeptus Astartes'},
    rosterDetachments:{1:['Final Day'],2:[]},scores:{1:{primary:0,secondary:0,cp:3},2:{primary:0,secondary:0,cp:0}},
  },true);
  const getUnit=(id:string)=>s.models!.filter(m=>m.id.startsWith(id+'-'));
  const [origin]=getUnit('1-2'),[bearer]=getUnit('1-3'), donor=getUnit('1-1'), [target]=getUnit('2-0');
  const recipients=getUnit('1-4');
  const receiver=shooting?recipients[0]:mode==='different recipient'?origin:bearer;
  const source=mode==='different recipient'?bearer:origin;
  expect(hasKeyword(origin.keywords,'SYNAPSE')).toBe(true);
  expect(bearer.maxWounds).toBe(10);expect(donor).toHaveLength(10);
  const set=(m:typeof origin,x:number,y:number)=>{m.position={x,y};m.angle=0;};
  set(origin,25,19);set(bearer,33,19);set(target,38,24);set(getUnit('1-0')[0],8,7);
  if(mode==='different recipient'){set(bearer,25,19);set(origin,33,19);origin.wounds=1;}
  else bearer.wounds=mode==='capped 4'?8:2;
  const donorGap=mode.startsWith('donor 9')?Number(mode.slice(6)):6;
  const donorX=25-donorGap-(source.width+donor[0].width)/50.8;
  donor.forEach((m,i)=>set(m,donorX-(i%5)*1.12,19+Math.floor(i/5)*1.12));
  if(mode.startsWith('recipient 9'))set(receiver,25+Number(mode.slice(10))+(origin.width+receiver.width)/50.8,19);
  if(mode.startsWith('donor 9'))expect(Math.min(...donor.map(m=>baseDistance(source,m)))).toBeCloseTo(donorGap,6);
  if(mode.startsWith('recipient 9'))expect(baseDistance(source,receiver)).toBeCloseTo(Number(mode.slice(10)),6);
  if(mode.endsWith('hidden')){
    const x=mode.startsWith('donor')?20:28;
    const polygon=[{x,y:8},{x:x+2,y:8},{x:x+2,y:32},{x,y:32}];
    s.layout={...plain,terrainAreas:[polygon],terrain:[{name:'QA solid wall',category:'light',height:6,polygon,platforms:[]}]};
    if(mode.startsWith('donor')){expect(donor.every(m=>!visibleToShooter(s,source,m))).toBe(true);expect(visibleToShooter(s,source,receiver)).toBe(true);}
    else {expect(visibleToShooter(s,source,donor[0])).toBe(true);expect(visibleToShooter(s,source,receiver)).toBe(false);}
  }
  if(shooting){
    recipients.forEach((m,i)=>set(m,26+i%5*1.3,24+Math.floor(i/5)*1.3));
    set(target,39,24);
    set(bearer,9,29);
    bearer.wounds=bearer.maxWounds;
  }
  if(mode==='excluded'){
    getUnit('1-4').forEach((m,i)=>set(m,23+i*1.28,15));
    set(getUnit('1-5')[0],27,12);
  }
  const use={type:'usePsionicParasitism',id:source.id,sacrifice:donor[0].id,recipient:receiver.id};
  const payload=(faces:number[],step:string)=>writeFileSync(process.env.QA_CORE55_PLAN!,JSON.stringify({audit:'F144',mode,step,faces}));
  await room(browser,baseURL!,s,async(a,b,live)=>{
    const now=()=>live.current().snapshot;
    const read=(id:string)=>now().models!.find(m=>m.id===id)!;
    const opts=()=>psionicParasitismOptions(now(),1);
    const closeOpening=async()=>{for(const seat of [1,2] as const)for(const x of openingRosterStratagemOptions(now(),seat))
      await liveOK(seat===1?a:b,live,{type:'declineOpeningRosterStratagem',rule:x.rule});};
    const approve=async()=>{for(const [i,p] of [a,b].entries()){
      const next=now().pending;
      if(next?.type==='transition'&&!next.approvals.includes((i+1) as Seat))await liveOK(p,live,{type:'approve'});
    }};
    await closeOpening();
    await liveBlocked(a,live,use,/Psionic Parasitism/);
    if(mode==='no window'||mode==='wrong turn')return;
    await liveOK(a,live,{type:'request'});
    expect(now().pending?.type).toBe('transition');
    await liveBlocked(b,live,use,/Psionic Parasitism/);
    if(mode.endsWith('9.05')||mode.endsWith('hidden')){
      await liveBlocked(a,live,use,/Psionic Parasitism/);
      expect(now().scores![1].cp).toBe(3);return;
    }
    if(mode==='excluded'){
      for(const id of ['1-4','1-5']){
        const m=getUnit(id)[0]; expect(baseDistance(source,m)).toBeLessThan(9);
        await liveBlocked(a,live,{...use,sacrifice:m.id},/Psionic Parasitism/);
      }
    }
    expect(opts().find(x=>x.source.id===source.id)?.sacrifices.map(x=>x.id)).toContain(donor[0].id);
    expect(opts().find(x=>x.source.id===source.id)?.recipients.map(x=>x.id)).toContain(receiver.id);
    if(!mode.startsWith('donor 9')&&!mode.startsWith('recipient 9')&&!shooting)expect(baseDistance(donor[0],receiver)).toBeGreaterThan(9);
    const rolled=mode==='normal 3'?3:mode==='capped 4'?4:2;
    if(mode!=='unbuffed'){
      payload([2*(rolled-1),...Array(15).fill(6)],'movement');
      if(mode==='auger UI'){
        const prompt=a.getByRole('dialog',{name:'Psionic Parasitism',exact:true});
        await expect(prompt).toBeVisible();
        await prompt.locator('div').filter({has:a.getByText('Neurolictor',{exact:true})}).filter({has:a.getByRole('button',{name:'Neophyte Hybrids · жертва',exact:true})}).last().getByRole('button',{name:'Neophyte Hybrids · жертва',exact:true}).click();
        await prompt.getByRole('button',{name:'Winged Hive Tyrant · 2/10',exact:true}).click();
        await expect.poll(()=>Object.keys(now().psionicParasitism??{}).length).toBe(1);
      }else await liveOK(a,live,use);
      expect(read(receiver.id).wounds).toBe(shooting?1:mode==='different recipient'?3:mode==='capped 4'?10:2+rolled*(auger?2:1));
      expect(psionicParasitismApplies(now(),receiver.id)).toBe(true);
      expect(psionicParasitismApplies(now(),source.id)).toBe(false);
      expect(now().floatingDeathDamage?.wounds).toBe(rolled);
      for(const m of donor.slice(1,rolled+1))await liveOK(a,live,{type:'allocateFloatingDeath',id:m.id});
      expect(donor.filter(m=>read(m.id).wounds>0)).toHaveLength(10-rolled);
      await liveBlocked(a,live,use,/Psionic Parasitism/);
      expect(now().scores![1].cp).toBe(3);
      for(const p of [a,b]){
        await expect(p.locator('[data-board-model="'+receiver.id+'"]')).toBeVisible();
        const rp=await p.request.get('/api/rooms/'+live.current().code+'/replay'); expect(rp.ok()).toBe(true);
        const event=(await rp.json()).events.at(-1);
        expect(event.after.models.find((m:any)=>m.id===receiver.id).wounds).toBe(read(receiver.id).wounds);
        expect(event.after.models.filter((m:any)=>m.id.startsWith('1-1-')&&m.wounds>0)).toHaveLength(10-rolled);
      }
    }
    const result={mode,rolled,receiver:read(receiver.id).wounds,donors:donor.filter(m=>read(m.id).wounds>0).length};
    if(shooting){
      await approve();expect(now().phase).toBe(2);await closeOpening();
      const weapon=boardModelProfile(now(),receiver)?.weapons?.findIndex(w=>w.name==='Fleshborer');
      expect(weapon).toBeGreaterThanOrEqual(0);
      const shoot=async(seq:number,want:boolean)=>{
        for(const page of [a,b]){
          const report=page.getByRole('dialog',{name:'Результат атаки',exact:true});
          if(await report.isVisible())await report.getByRole('button',{name:'Закрыть',exact:true}).click();
        }
        payload([3,6,1,...Array(18).fill(6)],'shooting '+seq);
        await liveOK(a,live,{type:'proposeShot',attacker:receiver.id,target:target.id,weapon,weaponCount:1});
        const dialog=b.getByRole('dialog',{name:/Стрельба|Атака/}).filter({has:b.getByRole('button',{name:'Подтвердить',exact:true})});
        await dialog.getByRole('button',{name:'Подтвердить',exact:true}).click();
        await expect.poll(()=>now().lastShot?.sequence).toBe(seq);
        expect(now().lastShot?.dicePools?.[0]?.hit).toMatchObject({rolls:[3],successes:[want]});
      };
      await shoot(1,mode!=='unbuffed');
      if(mode==='expiry'){
        for(let i=0;i<16&&!(now().round===3&&now().active===1&&now().phase===2);i++){
          const move=now().proximityMove;
          if(move?.options.length)await liveOK(move.owner===1?a:b,live,{type:'skipProximityMove',unit:move.options[0].unit});
          await closeOpening();
          if(now().round===3&&now().active===1&&now().phase===0)expect(psionicParasitismApplies(now(),receiver.id)).toBe(true);
          if(now().round===3&&now().active===1&&now().phase===1)expect(psionicParasitismApplies(now(),receiver.id)).toBe(false);
          if(!now().pending)await liveOK(now().active===1?a:b,live,{type:'request'});
          await approve();
        }
        expect([now().round,now().active,now().phase]).toEqual([3,1,2]);
        await closeOpening(); await shoot(2,false);
      }
    }
    console.log('F144_RESULT',JSON.stringify(result));
  });
});
