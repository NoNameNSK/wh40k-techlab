import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import * as P from '@techlab/protocol';
import {applyAction,blightBombardmentTargetVisible} from '../apps/server/match.ts';
import {decisionOwners,generateCandidates,isPracticeAction} from '../apps/server/practice/candidates.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';
import {PracticeSimulator,automatedActionAllowed,type Action,contentHash,replayTape} from '../apps/server/practice/simulator.ts';
const real=JSON.parse(readFileSync(new URL('./fixtures/practice-blight-bombardment-real.json',import.meta.url),'utf8')) as {id:string;sourceVersion:number;sourceMaskSha:string;snapshot:P.Snapshot}[];
const candidates=(s:P.Snapshot,seat:P.Seat)=>generateCandidates(observePlayer(s,seat),seat,{clock:()=>0,maxEngineProbes:256});
const mark=(id:string,target?:string)=>({type:'markForTimedEffect',id,rule:'Blight Bombardment',...(target?{target}:{})} as const);
for(const [i,row] of real.entries()){
 test('actual Helhunt/DG '+row.id+' requires real Blight Bombardment before Shooting '+row.sourceVersion,async()=>{
  const s=structuredClone(row.snapshot),before=structuredClone(s),owner=s.active,enemy=owner===1?2:1,id=owner+'-4-0-0',source=s.models!.find(m=>m.id===id)!;
  assert.equal(contentHash(s),row.sourceMaskSha);assert.equal(s.round,1);assert.equal(s.phase,2);
  const option=P.timedEnemyMarkOptions(s,owner,id).find(o=>o.rule.rule==='Blight Bombardment')!;assert.ok(option);
  assert.deepEqual([...option.targets.keys()].filter(t=>blightBombardmentTargetVisible(s,source,t)),i===0?['2-7']:[]);
  assert.equal(option.targets.size,[9,3,8][i]);assert.throws(()=>applyAction(s,[],owner,{type:'request'}),/Blight Bombardment/);
  assert.deepEqual(decisionOwners(s),[owner]);assert.deepEqual(candidates(s,enemy),[]);
  const expected=mark(id,i===0?'2-7':undefined),cs=candidates(s,owner);assert.deepEqual(cs.map(c=>c.action),[expected]);assert.equal(cs[0].validation,'engine');
  assert.throws(()=>applyAction(s,[],enemy,expected));
  if(i===0){
    // Existing human/no-visible LoS adjudication and historical replay are
    // unchanged. The autonomous simulator alone disallows this false skip.
    assert.doesNotThrow(()=>applyAction(s,[],owner,mark(id)));
    assert.doesNotThrow(()=>applyAction(s,[],owner,{...mark(id,'2-7'),visible:true}));
    const sim=new PracticeSimulator({rulesVersion:'fixture',layouts:[s.layout!],missionPack:s.missions!.pack},s);
    const digest=contentHash(sim.snapshot());
    await assert.rejects(sim.dispatch(owner,mark(id)),/visible eligible target/);
    assert.equal(contentHash(sim.snapshot()),digest);
    const human=sim.fork();await human.dispatch(owner,mark(id),{human:true});
    const replay=await replayTape(human.config,human.tape());assert.ok(replay.ok);
  }
  for(const target of option.targets.keys())if(target!=='2-7'||i!==0)assert.throws(()=>applyAction(s,[],owner,mark(id,target)),/Blight Bombardment/);
  const auto=new PracticeSimulator({rulesVersion:'fixture',layouts:[s.layout!],missionPack:s.missions!.pack},s);
  await auto.dispatch(owner,expected);
  const n=applyAction(s,[],owner,expected).state;assert.equal(n.timedEnemyMarks?.[option.key]?.target,i===0?'2-7':undefined);
  if(i===0)assert.ok(P.timedEnemyMarkModifiers(n,n.models!.find(m=>m.id===id)!, '2-7-0-0',false).some(x=>x.rule==='Blight Bombardment'&&x.effect==='blightBombardment'));
  assert.throws(()=>applyAction(n,[],owner,expected));assert.ok(!P.timedEnemyMarkOptions(n,owner,id).some(o=>o.rule.rule==='Blight Bombardment'));
  assert.ok(candidates(n,owner).length);assert.ok(!candidates(n,owner).some(c=>c.action.type==='markForTimedEffect'&&c.action.rule==='Blight Bombardment'));
  assert.deepEqual(s,before);
 });
}
function roster(name:string,rules:string[],keywords:string[]):P.Roster{return [{name,models:[{name,count:1,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,keywords,rules,footprint:{shape:'round',diameter:32},weapons:[{name:'Gun',range:24,attacks:1,hit:3,strength:4,ap:0,damage:1,keywords:[],count:1}]}]}];}
for(const owner of [1,2] as const){
 test('native Blight Bombardment seat '+owner+' mandatory target vs real no-visible response; no new assertion, no repeat',async()=>{
  const enemy=owner===1?2:1,id=owner+'-0-0-0',target=enemy+'-0';
  let s=applyAction(P.initial,[],owner,{type:'setRoster',roster:roster('Lord of Virulence',['Blight Bombardment'],['DEATH GUARD','INFANTRY'])}).state;
  s=applyAction(s,[],enemy,{type:'setRoster',roster:roster('Enemy',[],['INFANTRY'])}).state;
  s={...s,firstPlayer:owner,active:owner,phase:2,phaseOpening:'1:'+owner+':2',pending:null,layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},
    models:s.models!.map(m=>({...m,position:{x:m.owner===owner?20:38,y:20}}))};
  const opt=P.timedEnemyMarkOptions(s,owner,id).find(o=>o.rule.rule==='Blight Bombardment')!;assert.ok(opt?.targets.has(target));
  assert.ok(blightBombardmentTargetVisible(s,opt.source,target));assert.deepEqual(decisionOwners(s),[owner]);
  let probes=0;assert.deepEqual(generateCandidates(s,owner,{clock:()=>0,maxEngineProbes:1,onEngineProbe:()=>probes++}).map(x=>x.action),[mark(id,target)]);assert.equal(probes,1);
  assert.doesNotThrow(()=>applyAction(s,[],owner,mark(id)));assert.throws(()=>applyAction(s,[],enemy,mark(id,target)));
  const simulator=new PracticeSimulator({rulesVersion:'fixture',layouts:[s.layout!]},s);
  await assert.rejects(simulator.dispatch(owner,mark(id)),/visible eligible target/);
  const human=simulator.fork();await human.dispatch(owner,mark(id),{human:true});
  assert.ok((await replayTape(human.config,human.tape())).ok);
  const n=applyAction(s,[],owner,mark(id,target)).state;assert.equal(n.timedEnemyMarks?.[opt.key]?.target,target);
  assert.throws(()=>applyAction(n,[],owner,mark(id,target)));
  const hidden=structuredClone(s);hidden.armies![enemy]![0].models[0].rules=['Lone Operative'];
  assert.ok(P.timedEnemyMarkOptions(hidden,owner,id).find(o=>o.rule.rule==='Blight Bombardment')?.targets.has(target));
  assert.equal(blightBombardmentTargetVisible(hidden,opt.source,target),false);
  const c=candidates(hidden,owner);assert.deepEqual(c.map(a=>a.action),[mark(id)]);
  assert.throws(()=>applyAction(hidden,[],owner,mark(id,target)));
  assert.equal(applyAction(hidden,[],owner,mark(id)).state.timedEnemyMarks?.[opt.key]?.target,undefined);
  // Existing explicit human visibility adjudication remains supported.
  assert.equal(applyAction(hidden,[],owner,{...mark(id,target),visible:true}).state.timedEnemyMarks?.[opt.key]?.target,target);
  for(const invalid of [{...s,active:enemy,phaseOpening:'1:'+enemy+':2'},{...s,phaseOpening:undefined},{...s,models:s.models!.map(m=>m.id===id?{...m,wounds:0}:m)}] satisfies P.Snapshot[]){
   assert.ok(!candidates(invalid,owner).some(c=>c.action.type==='markForTimedEffect'&&c.action.rule==='Blight Bombardment'));
   assert.throws(()=>applyAction(invalid,[],owner,mark(id,target)));
  }
 });
}
test('automatic Blight Bombardment exact target/absence shapes only, explicit visibility and other marks remain excluded',async()=>{
 const id='1-4-0-0',a=mark(id,'2-7'),skip=mark(id),sim=new PracticeSimulator({rulesVersion:'test',layouts:[]});
 for(const good of [a,skip]){assert.ok(isPracticeAction(good));assert.ok(automatedActionAllowed(good));await assert.rejects(sim.dispatch(1,good),e=>e instanceof Error&&!e.message.includes('Administrative/external action prohibited'));}
 for(const bad of [{...a,target:''},{...a,target:undefined},{...a,id:''},{...a,visible:true},{...skip,visible:true},{...a,external:true},{...a,sacrifice:id},{...a,override:'manual'},{...a,rule:'Blood Throne'}]){
  assert.equal(isPracticeAction(bad as Action),false);assert.equal(automatedActionAllowed(bad as Action),false);
 }
});

test('local authenticated human chooses actual visible Blight Bombardment target without assertion over websocket',async t=>{
 const {default:Fastify}=await import('fastify');
 const {default:WS}=await import('ws');
 const {randomUUID}=await import('node:crypto');
 const {loadPracticeScenario}=await import('../apps/server/practice/scenarios.ts');
 const {registerLocalPracticeApi}=await import('../apps/server/practice/local-api.ts');
 const scenario=await loadPracticeScenario(),presets=([1,2] as const).map(seat=>({...scenario.seats[seat],id:'seat'+seat,name:'Seat '+seat}));
 const first=presets[0].disposition,second=presets[1].disposition,pair:[string,string]=[scenario.missionPack.primary[first][second],scenario.missionPack.primary[second][first]],layout=scenario.layouts.find(l=>P.matchesMissionPair(l.missionPair,pair))!;
 const app=Fastify(),registry=await registerLocalPracticeApi(app,{config:scenario.config,presets,versions:[{id:'baseline',fingerprint:'a'.repeat(64),rulesVersion:scenario.config.rulesVersion,admission:'baseline'}],activeVersion:'baseline',choose:async()=>undefined});
 await app.listen({host:'127.0.0.1',port:0});t.after(()=>app.close());
 const port=(app.server.address() as import('node:net').AddressInfo).port,base='http://127.0.0.1:'+port,headers={host:'127.0.0.1:'+port,origin:base};
 const created=await app.inject({method:'POST',url:'/api/practice/create',headers,payload:{humanRoster:'seat1',botRoster:'seat2',humanDisposition:first,botDisposition:second,layout:layout.id,humanSeat:1}});
 assert.equal(created.statusCode,200,created.body);
 const code=created.json().code,cookie=String(created.headers['set-cookie']).split(';')[0],session=registry.sessions.get(code)!;
 // Test-only replacement with the exact historical public source, never
 // an endpoint available to real users. Use real authenticated socket.
 for(let i=0;i<100&&session.thinking;i++)await new Promise(r=>setTimeout(r,10));
 const s=structuredClone(real[0].snapshot);assert.equal(contentHash(s),real[0].sourceMaskSha);
 const sim=new PracticeSimulator({...scenario.config,layouts:[s.layout!],missionPack:s.missions!.pack},s,0x50524143,real[0].sourceVersion);
 session.simulator=sim;session.stopped=undefined;
 const ws=new WS(base.replace('http','ws')+'/api/practice/sessions/'+code+'/live',{headers:{Cookie:cookie,Origin:base}});t.after(()=>ws.close());
 await new Promise<void>((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject)});
 const send=async(action:Action)=>{
  const id=randomUUID();return new Promise<any>((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('socket reply timeout')),5000);
   const listener=(raw:import('ws').RawData)=>{const value=JSON.parse(raw.toString());if(value.id!==id)return;clearTimeout(timer);ws.off('message',listener);resolve(value);};
   ws.on('message',listener);ws.send(JSON.stringify({action,id,version:sim.version}));
  });
 };
 const a=mark('1-4-0-0','2-7'),version=sim.version;
 const rejected=await send({...a,visible:true});assert.equal(rejected.type,'error');assert.equal(sim.version,version);
 const accepted=await send(a);assert.equal(accepted.type,'ack',JSON.stringify(accepted));assert.equal(sim.version,version+1);
 assert.equal(sim.snapshot().timedEnemyMarks?.['1-4-0-0:Blight Bombardment']?.target,'2-7');
 assert.equal(sim.events()[0].actor,1);assert.deepEqual(sim.events()[0].action,a);
 await new Promise<void>(resolve=>{ws.once('close',()=>resolve());ws.close()});
});
