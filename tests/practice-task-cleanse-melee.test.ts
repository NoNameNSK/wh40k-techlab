import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import * as P from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {PracticeSimulator,contentHash} from '../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';
import {generateCandidates,decisionOwners} from '../apps/server/practice/candidates.ts';
import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import {createTaskQueue,observeTaskExecution,annotateTaskCandidates,type PlannedTask,type ExecutablePlan} from '../apps/server/practice/task-execution.ts';
const task=(s:P.Snapshot,id:string,unit:string,kind:PlannedTask['kind'],extra:Partial<PlannedTask>):PlannedTask=>({id,unit,kind,dependencies:[],deadline:{round:s.round,phase:4,window:'turn-end'},status:'ready',evidence:{kind:'unknown',detail:'actual authority regression'},...extra});
const plan=(s:P.Snapshot,seat:P.Seat,tasks:PlannedTask[]):ExecutablePlan=>({id:'native-ledger',turnPlan:buildTurnPlan(s,seat),tasks});
test('actual disclosed Cleanse exact start, distinct action identity and actual card settlement—not other secondary VP',async()=>{
 const f=JSON.parse(readFileSync(new URL('./fixtures/practice-required-windows-real.json',import.meta.url),'utf8')),r=f.rows.find((x:{id:string})=>x.id==='1bac1e2033b966a4bb7fbfa4');
 const s=r.observation as P.Snapshot;assert.equal(contentHash(s),'307dec0747ce423e6e8d2cbdfe76e85993b506c60ade4a773ec9e0139f581697');
 const base=await loadPracticeScenario(),sim=new PracticeSimulator({...base.config,layouts:[s.layout!]},s,0xC1EA);
 const clean=task(s,'clean','2-0','mission',{missionKind:'cleanse',objective:5}),
  wrong=task(s,'wrong-objective','2-0','mission',{missionKind:'cleanse',objective:4}),
  primary=task(s,'not-cleanse','2-0','mission',{missionKind:'primary',objective:5}),p=plan(s,2,[clean,wrong,primary]);
 let q=createTaskQueue(p,s,2,1);
 const dispatch=async(actor:P.Seat,action:P.Command['action'])=>{
  const current=sim.observe(actor);assert.ok(decisionOwners(current).includes(actor));
  const legal=generateCandidates(current,actor,{layouts:[s.layout!],missionPack:current.missions?.pack,clock:()=>0,maxEngineProbes:256,maxCandidates:24});
  assert.ok(legal.some(c=>contentHash(c.action)===contentHash(action)),action.type);
  const e=await sim.dispatch(actor,action,{exactRandom:[]});q=observeTaskExecution(q,p,e);return e;
 };
 await dispatch(2,r.expected.action);await dispatch(1,{type:'skipProximityMove',unit:'1-3'});
 assert.equal(q.tasks.find(r=>r.task.id==='clean')?.status,'ready');
 const ready=createTaskQueue(p,sim.observe(2),2,sim.version);
 const begin={type:'beginCleanse' as const,unit:'2-0',objective:5};
 const candidates=generateCandidates(sim.observe(2),2,{clock:()=>0,maxEngineProbes:256,maxCandidates:24});
 const match=annotateTaskCandidates(ready,sim.observe(2),candidates).find(c=>contentHash(c.candidate.action)===contentHash(begin));
 assert.deepEqual(match?.taskIds,['clean']);
 const started=await dispatch(2,begin);assert.ok(!started.vp?.length);
 assert.equal(q.tasks.find(r=>r.task.id==='clean')?.status,'started');assert.equal(q.tasks.find(r=>r.task.id==='clean')?.sharedCleanseAward,undefined);
 assert.notEqual(q.tasks.find(r=>r.task.id==='not-cleanse')?.status,'started');
 for(let phase=2;phase<=4;phase++){
  await dispatch(2,{type:'request'});await dispatch(2,{type:'approve'});
  const e=await dispatch(1,{type:'approve'});
  if(phase===4){
   assert.deepEqual(e.vp?.filter(v=>v.source==='Cleanse').map(v=>v.delta),[2]);
   assert.ok(e.vp?.some(v=>v.source==='Secure No Man\'s Land'));
  }else assert.equal(q.tasks.find(r=>r.task.id==='clean')?.status,'started');
 }
 const result=q.tasks.find(r=>r.task.id==='clean')!;
 assert.equal(result.status,'achieved');assert.deepEqual(result.sharedCleanseAward,{awardKey:'cleanse:2:8',turn:8,cardTotalVP:2,matchingActions:1});
 assert.notEqual(q.tasks.find(r=>r.task.id==='wrong-objective')?.status,'achieved');
 assert.notEqual(q.tasks.find(r=>r.task.id==='not-cleanse')?.status,'achieved');
 assert.equal(sim.tape().entries.length,12);
});
/** Registered native one-weapon Fight scenario; exact dice controls are
 * basic deterministic engine tests, not a full game or strength sample. */
function meleeFixture(){
 const profile=(name:string):P.ModelProfile=>({name,count:1,movement:6,wounds:4,toughness:4,save:4,leadership:7,oc:1,keywords:['INFANTRY'],
  footprint:{shape:'round',diameter:32},weapons:[{name:'Blade',range:null,attacks:1,hit:3,strength:5,ap:0,damage:1,count:1,keywords:[]}]});
 let s=applyAction(P.initial,[],1,{type:'setRoster',roster:[{name:'Fighter',models:[profile('Fighter')]}]}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[{name:'Target',models:[profile('Target')]}]}).state;
 return {...s,firstPlayer:1 as const,active:1 as const,round:1,phase:4,pending:null,preBattle:undefined,layout:{id:'melee',name:'Melee',terrain:[],objectives:[]},
  models:s.models!.map(m=>({...m,position:{x:m.owner===1?20:21.5,y:20}})),
  fightMovement:{phase:'1:1:4',pileIn:{passes:[1,2] as P.Seat[],moved:[]},consolidate:{passes:[],moved:[]},initialEngagement:['1-0','2-0']}} satisfies P.Snapshot;
}
for(const success of [true,false])test('actual single-pool melee '+(success?'damage completes matched task':'miss never completes task'),async()=>{
 const s=meleeFixture(),sim=new PracticeSimulator({rulesVersion:'native-melee-ledger',layouts:[s.layout]},s,123);
 const p=plan(s,1,[task(s,'attack','1-0','attack',{targetUnit:'2-0'})]);
 let q=createTaskQueue(p,s,1,1);
 const a={type:'proposeShot' as const,mode:'melee' as const,attacker:'1-0-0-0',target:'2-0-0-0',weapon:0};
 const e=await sim.dispatch(1,a,{exactRandom:[]});q=observeTaskExecution(q,p,e);
 assert.equal(q.tasks[0].status,'started');assert.equal(q.tasks[0].actualDamage,0);
 const done=await sim.dispatch(2,{type:'approve'},{exactRandom:success?[6,6,1]:[1]});
 q=observeTaskExecution(q,p,done);
 assert.equal(done.after.lastShot?.sequence,1);assert.equal(done.after.lastShot?.declarations?.[0]?.targetId,'2-0');
 if(success){assert.equal(q.tasks[0].status,'achieved');assert.equal(q.tasks[0].actualDamage,1);}
 else {assert.notEqual(q.tasks[0].status,'achieved');assert.equal(q.tasks[0].actualDamage,0);}
});

test('native score-cap control: actual Cleanse action and eligible end-turn state without award never completes ledger',async()=>{
 const f=JSON.parse(readFileSync(new URL('./fixtures/practice-required-windows-real.json',import.meta.url),'utf8')),r=f.rows.find((x:{id:string})=>x.id==='1bac1e2033b966a4bb7fbfa4');
 // Deliberate synthetic cap control on a clone, not original source evidence.
 const s=structuredClone(r.observation) as P.Snapshot;s.scores![2].secondary=45;
 const base=await loadPracticeScenario(),sim=new PracticeSimulator({...base.config,layouts:[s.layout!]},s,0xC1EA);
 const p=plan(s,2,[task(s,'clean','2-0','mission',{missionKind:'cleanse',objective:5})]);
 let q=createTaskQueue(p,s,2,1);
 const go=async(actor:P.Seat,action:P.Command['action'])=>{const e=await sim.dispatch(actor,action,{exactRandom:[]});q=observeTaskExecution(q,p,e);return e;};
 await go(2,r.expected.action);await go(1,{type:'skipProximityMove',unit:'1-3'});await go(2,{type:'beginCleanse',unit:'2-0',objective:5});
 assert.equal(q.tasks[0].status,'started');
 for(let phase=2;phase<=4;phase++){await go(2,{type:'request'});await go(2,{type:'approve'});
  if(phase===4)assert.ok(P.cleansedObjectives(sim.observe(2),2).some(e=>e.unit==='2-0'&&e.objective===5));
  const e=await go(1,{type:'approve'});assert.ok(!e.vp?.some(v=>v.source==='Cleanse'));
 }
 assert.notEqual(q.tasks[0].status,'achieved');assert.equal(q.tasks[0].sharedCleanseAward,undefined);
});
