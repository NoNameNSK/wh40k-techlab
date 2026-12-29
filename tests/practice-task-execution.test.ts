import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import * as P from '@techlab/protocol';
import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import {contentHash,PracticeSimulator,type PracticeEvent} from '../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';
import {generateCandidates,type Candidate} from '../apps/server/practice/candidates.ts';
import {createTaskQueue,observeTaskExecution,taskExecutionAdvice,annotateTaskCandidates,rankTaskCandidates,taskCpEligibility,preservesTaskObligations,type PlannedTask,type ExecutablePlan} from '../apps/server/practice/task-execution.ts';
const load=(name:string)=>JSON.parse(readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8'));
const source=():P.Snapshot=>load('practice-movement-starvation.json');
const task=(s:P.Snapshot,id:string,unit:string,kind:PlannedTask['kind'],extra:Partial<PlannedTask>={}):PlannedTask=>({id,unit,kind,dependencies:[],
 deadline:{round:s.round,phase:4,window:'turn-end'},status:'ready',evidence:{kind:'unknown',detail:'test'},...extra});
const plan=(s:P.Snapshot,seat:P.Seat,tasks:PlannedTask[]):ExecutablePlan=>({id:'fixture-plan',turnPlan:buildTurnPlan(s,seat),tasks});
const candidate=(action:P.Command['action'],kind:Candidate['kind']='movement',validation:Candidate['validation']='engine'):Candidate=>({action,kind,validation,reason:'synthetic control'});
/** Synthetic event shape for pure lifecycle controls only. No claim these
 * actions were accepted by actual engine. Actual authority regression below. */
const syntheticEvent=(before:P.Snapshot,after:P.Snapshot,version:number,action:P.Command['action'],actor:P.Seat=1):PracticeEvent=>({before,after,version,actor,action,actionType:action.type,label:'synthetic test',voided:false,random:[]});
function homeFixture(){
 const s=source();s.pending=null;s.active=1;s.phase=1;
 s.layout!.objectives=[{name:'Домашняя цель защитника 1',marker:{x:20,y:20}},{name:'Центральная цель 2',marker:{x:36,y:20}}];
 s.objectiveState=[];s.models=s.models!.filter(m=>['1-0-0-0','1-1-0-0','1-2-0-0','2-0-0-0'].includes(m.id))
 .map(m=>({...m,position:m.owner===2?{x:12,y:37}:m.id==='1-0-0-0'?{x:20,y:20}:m.id==='1-1-0-0'?{x:32,y:20}:{x:43,y:20},battleShocked:false,oc:3}));
 return s;
}
test('stable DAG ordering, malformed dependency rejection, real current holder safeguard and re-protection',()=>{
 const s=homeFixture(),replacement=task(s,'b','1-1','replace-holder',{objective:0,releaseUnit:'1-0'}),
  release=task(s,'a','1-0','stage',{objective:1,target:{x:36,y:20},dependencies:['b'],status:'blocked'}),
  independent=task(s,'c','1-2','stage',{target:{x:35,y:20}}),p=plan(s,1,[release,independent,replacement]);
 const q=createTaskQueue(p,s,1,1);
 assert.deepEqual(q.orderedIds,['b','c','a']);assert.deepEqual(q.protectedUnits,['1-0']);
 assert.equal(q.tasks.find(r=>r.task.id==='a')?.status,'blocked');
 assert.throws(()=>createTaskQueue({...p,tasks:[{...replacement,dependencies:['a']},release]},s,1,1),/cyclic/);
 assert.throws(()=>createTaskQueue({...p,tasks:[{...release,dependencies:['missing']}]},s,1,1),/invalid task/);
 const after=structuredClone(s);after.models!.find(m=>m.id==='1-1-0-0')!.position={x:23,y:20};
 const q2=observeTaskExecution(q,p,syntheticEvent(s,after,2,{type:'reformUnit',id:'1-1-0-0',moves:[{id:'1-1-0-0',position:{x:23,y:20}}]}));
 assert.equal(q2.tasks.find(r=>r.task.id==='b')?.status,'achieved');assert.deepEqual(q2.protectedUnits,[]);
 assert.equal(q2.tasks.find(r=>r.task.id==='a')?.status,'conditional');
 const lost=structuredClone(after);lost.models!.find(m=>m.id==='1-1-0-0')!.wounds=0;
 const q3=observeTaskExecution(q2,p,syntheticEvent(after,lost,3,{type:'request'},2));
 assert.deepEqual(q3.protectedUnits,['1-0']);assert.ok(q3.replanReasons.includes('handoff-lost'));
 const q4=observeTaskExecution(q3,p,syntheticEvent(lost,lost,4,{type:'request'}));
 assert.ok(q4.replanReasons.includes('handoff-lost')); // until actual replan
 assert.throws(()=>observeTaskExecution(q,p,syntheticEvent(after,lost,2,{type:'request'})),/provenance/);
 assert.throws(()=>observeTaskExecution(q,p,syntheticEvent(s,after,3,{type:'request'})),/nonconsecutive/);
});
test('actual sole-holder preview departure never recommended; no preview becomes actual achievement',()=>{
 const s=homeFixture(),p=plan(s,1,[task(s,'a','1-0','stage',{objective:1,target:{x:36,y:20}})]),q=createTaskQueue(p,s,1,1);
 const moved=structuredClone(s);moved.models!.find(m=>m.id==='1-0-0-0')!.position={x:30,y:20};
 const c=candidate({type:'reformUnit',id:'1-0-0-0',moves:[{id:'1-0-0-0',position:{x:30,y:20}}]});
 const before=contentHash(q);
 assert.equal(rankTaskCandidates(s,q,[{candidate:c,score:100,next:moved}]),undefined);
 assert.equal(preservesTaskObligations(s,q,{candidate:c,score:100,next:moved}),false);
 assert.equal(preservesTaskObligations(s,q,{candidate:c,score:100}),false);
 assert.equal(preservesTaskObligations(s,q,{candidate:candidate({type:'request'},'decision'),score:0}),true);
 assert.equal(rankTaskCandidates(s,q,[{candidate:c,score:100}]),undefined);
 assert.equal(annotateTaskCandidates(q,s,[c]).length,1);assert.equal(contentHash(q),before);
});
test('support dependency condition actual effect, no generic support or public-only CP guess',()=>{
 const s=homeFixture(),support=task(s,'support','1-0','support',{supportEffect:{rule:'Rapid Regeneration',targetUnit:'1-1'}}),
  attack=task(s,'attack','1-1','attack',{targetUnit:'2-0',dependencies:['support']}),p=plan(s,1,[attack,support]);
 const q=createTaskQueue(p,s,1,1);
 assert.equal(q.tasks.find(r=>r.task.id==='attack')?.status,'blocked');
 const c=candidate({type:'useRosterStratagem',rule:'Rapid Regeneration',units:['1-1']},'resource','public-window');
 assert.equal(taskCpEligibility(s,1,support,[c]).eligible,false);
 const generic=createTaskQueue(plan(s,1,[{...support,supportEffect:undefined}]),s,1,1);
 assert.equal(generic.tasks[0].status,'unknown');
});
test('actual authoritative Sensor Sweep marker selection is not settlement; matching actual completion only',async()=>{
 const fixture=load('practice-sensor-sweep-real.json'),r=fixture.rows[0],s=r.observation as P.Snapshot,seat=r.seat as P.Seat;
 assert.equal(contentHash(s),r.observationSha);
 const entry=s.primaryObjectiveActions!.find(e=>e.owner===seat)!;
 const p=plan(s,seat,[task(s,'mission',entry.unit,'mission',{objective:entry.objective})]);
 const base=await loadPracticeScenario(),sim=new PracticeSimulator({...base.config,layouts:[s.layout!]},s,123,r.version);
 let q=createTaskQueue(p,s,seat,r.version);
 assert.equal(q.tasks[0].status,'started');
 const select=await sim.dispatch(seat,r.action,{exactRandom:[]});q=observeTaskExecution(q,p,select);
 assert.notEqual(q.tasks[0].status,'achieved');assert.deepEqual(select.after.sensorOperationMarkers,select.before.sensorOperationMarkers);
 const done=await sim.dispatch(seat,{type:'settleTurnMissions'},{exactRandom:[]});
 q=observeTaskExecution(q,p,done);
 assert.equal(q.tasks[0].status,'achieved');
 assert.ok(done.after.primaryObjectiveActions?.some(e=>e.unit===entry.unit&&e.completed===true));
 assert.ok(!done.after.sensorOperationMarkers?.some(m=>m.owner===r.action.owner&&m.area===r.action.area));
});
test('actual authority candidate preview plus accepted ordinary move compared to task ledger',async()=>{
 const s=source(),base=await loadPracticeScenario(),seat=s.active;
 const candidates=generateCandidates(s,seat,{layouts:[s.layout!],missionPack:s.missions?.pack,maxCandidates:16,maxEngineProbes:128,clock:()=>0});
 const move=candidates.find(c=>c.action.type==='reformUnit'&&!c.action.fightMove);
 assert.ok(move&&move.action.type==='reformUnit');
 const action=move.action;
 const u=action.id.split('-').slice(0,2).join('-'),old=s.models!.find(m=>m.id===action.id)!;
 const dest=action.moves.find(m=>m.id===old.id)!.position;
 const t=task(s,'stage',u,'stage',{target:{x:dest.x,y:dest.y}}),p=plan(s,seat,[t]);
 const q=createTaskQueue(p,s,seat,1),sim=new PracticeSimulator({...base.config,layouts:[s.layout!]},s,123);
 const accepted=await sim.dispatch(seat,move.action,{exactRandom:[]});
 const q2=observeTaskExecution(q,p,accepted);
 const committed=accepted.after.normalMoveCompleted?.[u]===P.movementPhaseKey(accepted.after);
 if(committed)assert.equal(q2.tasks[0].observedProgressVersion,2);
 assert.notEqual(q2.tasks[0].status,'achieved'); // movement progress alone is not goal achievement
 assert.equal(q2.version,2);assert.equal(q.version,1);
 assert.ok(taskExecutionAdvice(q,s).fallbackToLegalExecutor);
});

test('actual source CP affordability and reserve are separate; matched real support offer never assumed achievement',()=>{
 const s=load('practice-rng-isolation-dg-tyr-public.json') as P.Snapshot;
 const target=s.pending?.type==='shot'?s.pending.target.split('-').slice(0,2).join('-'):undefined;assert.ok(target);
 const seat=2 as const, t=task(s,'support',target,'support',{supportEffect:{rule:'Rapid Regeneration',targetUnit:target}});
 const legal=generateCandidates(s,seat,{clock:()=>0,maxEngineProbes:256});
 const pay=legal.find(c=>c.action.type==='useRosterStratagem'&&c.action.rule==='Rapid Regeneration');assert.ok(pay);
 const enough=taskCpEligibility(s,seat,t,[pay],0);assert.ok(enough.eligible);assert.equal(enough.legal[0].cost,1);
 const held=taskCpEligibility(s,seat,t,[pay],s.scores![seat].cp);assert.ok(held.eligible);assert.equal(held.legal[0].withinReserve,false);
 const q=createTaskQueue(plan(s,seat,[t]),s,seat,1);assert.notEqual(q.tasks[0].status,'achieved');
 assert.equal(rankTaskCandidates(s,q,[{candidate:pay,score:10}]),undefined); // actual pending defence, ordinary tactical executor owns
});
test('stage progress cannot unlock dependent mission before actual objective control/contact/offer',()=>{
 const s=homeFixture(),stage=task(s,'stage','1-2','stage',{objective:1,target:{x:36,y:20}}),mission=task(s,'mission','1-2','mission',{objective:1,dependencies:['stage']});
 const p=plan(s,1,[mission,stage]),q=createTaskQueue(p,s,1,1);
 const after=structuredClone(s);after.models!.find(m=>m.id==='1-2-0-0')!.position={x:42,y:20};
 after.normalMoveCompleted={'1-2':P.movementPhaseKey(after)};after.lastMovement={phase:P.movementPhaseKey(after),units:['1-2'],serial:1};
 const q2=observeTaskExecution(q,p,syntheticEvent(s,after,2,{type:'reformUnit',id:'1-2-0-0',moves:[{id:'1-2-0-0',position:{x:42,y:20}}]}));
 assert.notEqual(q2.tasks.find(r=>r.task.id==='stage')?.status,'achieved');
 assert.equal(q2.tasks.find(r=>r.task.id==='mission')?.status,'blocked');
});
