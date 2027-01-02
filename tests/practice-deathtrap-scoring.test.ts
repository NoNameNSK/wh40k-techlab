import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as P from '@techlab/protocol';
import type {Command,ModelProfile,Seat,Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {PracticeSimulator,canonicalJson} from '../apps/server/practice/simulator.ts';
import {buildTurnPlan,positionFeatures,scoreCandidate} from '../apps/server/practice/strategy.ts';
import {evaluatePracticeCandidate,choosePracticeAction} from '../apps/server/practice/policy.ts';
import {PRACTICE_FEATURE_NAMES,PRACTICE_FEATURE_VERSION,type PracticeModel} from '../apps/server/practice/learning.ts';
const rect=(x:number,y:number,r:number,b:number)=>[{x,y},{x:r,y},{x:r,y:b},{x,y:b}];
const profile:ModelProfile={name:'Infantry',count:1,movement:6,oc:2,wounds:2,toughness:4,save:3,leadership:7,keywords:['INFANTRY'],footprint:{shape:'round',diameter:32},
 weapons:[{name:'Rifle',range:24,attacks:2,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]};
const pack=P.missionPack.parse({name:'Test',dispositions:['A','B'],primary:{A:{A:'Death Trap',B:'Death Trap'},B:{A:'Death Trap',B:'Death Trap'}},secondary:[{id:'cleanse',name:'Cleanse'},{id:'plunder',name:'Plunder'}]});
function fixture(seat:Seat,kind:'ordinary-terrain'|'objective-terrain'|'standalone'|'cleanse'){
 const other=(3-seat) as Seat;
 let s=applyAction(P.initial,[],seat,{type:'setRoster',roster:[{name:'Budget screen',points:60,models:[profile]}]}).state;
 s=applyAction(s,[],other,{type:'setRoster',roster:[{name:'Opponent',points:60,models:[profile]}]}).state;
 const area=kind==='ordinary-terrain'?rect(18,18,22,22):rect(25,22,31,28);
 const layout=P.layout.parse({id:'mission-test',name:'Synthetic mission',terrain:[],terrainAreas:kind==='standalone'||kind==='cleanse'?[]:[area],zones:{defender:rect(0,36,60,44),attacker:rect(0,0,60,10)},objectives:[{name:'Домашняя цель защитника 1',marker:{x:20,y:40}},kind==='objective-terrain'?{name:'Центральная цель 2',area}:{name:'Центральная цель 2',marker:{x:28,y:25}},{name:'Домашняя цель атакующего 3',marker:{x:40,y:6}}]});
 const common={mode:'tactical' as const,active:kind==='cleanse'?['cleanse']:[],spent:[],earned:{},replaced:false,primary:'Death Trap'};
 s={...s,layout,firstPlayer:seat,active:seat,round:2,phase:2,preBattle:undefined,pending:null,setup:{sideWinner:seat,defender:seat,ready:[]},scores:{1:{primary:0,secondary:0,cp:2},2:{primary:0,secondary:0,cp:2}},
 missions:{pack,queued:[],players:{1:common,2:common}},models:s.models!.map(m=>({...m,position:m.owner===seat?(kind==='ordinary-terrain'?{x:20,y:20}:{x:28,y:25}):{x:50,y:10}}))};
 const unit=seat+'-0',action:Command['action']=kind==='cleanse'?{type:'beginCleanse',unit,objective:1}:kind==='standalone'?{type:'beginObjectiveMissionAction',unit,objective:1}:{type:'beginDeathTrap',unit,area:0};
 return {s,unit,action,config:{rulesVersion:'test',layouts:[layout],missionPack:pack}};
}
const model:PracticeModel={version:'practice-linear-ranker-v1',featureVersion:PRACTICE_FEATURE_VERSION,featureNames:PRACTICE_FEATURE_NAMES,rulesVersion:'test',splitManifestSha256:'0'.repeat(64),datasetSha256:'0'.repeat(64),
 weights:PRACTICE_FEATURE_NAMES.map(()=>0),mean:PRACTICE_FEATURE_NAMES.map(()=>0),scale:PRACTICE_FEATURE_NAMES.map(()=>1),limit:10,metrics:{},training:{algorithm:'pairwise-logistic',epochs:1,learningRate:.1,l2:0,pairCount:1},parity:[]};
const credit=(s:Snapshot,after:Snapshot,seat:Seat,action:Command['action'])=>scoreCandidate(s,after,seat,action,undefined,'balanced',undefined,{legacyCompletedTerrainTrap:true});
for(const seat of [1,2] as const){
 for(const kind of ['ordinary-terrain','objective-terrain'] as const)test('new completed '+kind+' directly credited by plain legacy only, seat '+seat,async()=>{
  const {s,unit,action,config}=fixture(seat,kind),sim=new PracticeSimulator(config,s,123);
  const e=await sim.dispatch(seat,action,{exactRandom:[]});
  assert.deepEqual(e.random,[]);assert.equal(e.vp,undefined);assert.equal(sim.seed,123);assert.deepEqual(e.after.scores,s.scores);
  assert.equal(e.after.deathTraps?.length,1);assert.equal(P.unitStartedAction(e.after,unit),true);
  assert.deepEqual(positionFeatures(s,seat),positionFeatures(e.after,seat));
  const old=scoreCandidate(s,e.after,seat,action);assert.equal(old.score,0);
  const delta=credit(s,e.after,seat,action),performer=buildTurnPlan(s,seat,undefined,'balanced','legacy').own.find(u=>u.unit===unit)!;
  assert.equal(delta.score,2-Math.min(1.4,(performer.rangedPower+performer.meleePower)*.13));assert.equal(delta.calibratedScore,0);
  const opts={...config,plannerSeed:0x50524143},normal=evaluatePracticeCandidate(s,seat,action,opts);
  assert.equal(normal.heuristic,delta.score);assert.equal(canonicalJson(normal.next),canonicalJson(e.after));
  const unmodified=[{plan:buildTurnPlan(s,seat,undefined,'balanced','legacy')},{model},{roleAllocation:'role-aware-candidate' as const},{search:true},{expanded:true},{hyperAdaptationRanking:'matchup-v1' as const},{combatGeneration:'target-aware-v1' as const},{chargeTargetRanking:'target-specific-v1' as const},{assignedShootingProposal:'assigned-target-v1' as const},{auditChargeChoices:true as const}];
  for(const flags of unmodified){const calibrated=evaluatePracticeCandidate(s,seat,action,{...opts,...flags});assert.equal(calibrated.heuristic,0);assert.ok(!calibrated.reasons.some(r=>r.includes('completed terrain Booby Trap')));assert.deepEqual(calibrated.features,normal.features);}
  const chosen=await choosePracticeAction(s,seat,{...opts,clock:()=>0,budgetMs:3000,maxSimulations:256});assert.equal(chosen?.action.type,'beginDeathTrap');assert.equal(chosen?.heuristic,normal.heuristic);
  const supplied=await choosePracticeAction(s,seat,{...opts,plan:buildTurnPlan(s,seat),clock:()=>0,budgetMs:3000,maxSimulations:256});assert.equal(supplied?.action.type,'beginDeathTrap');assert.equal(supplied?.heuristic,0);
 });
 test('no credit for unchanged, wrong/missing, duplicates or invalid terrain ledger, seat '+seat,async()=>{
  const {s,unit,action,config}=fixture(seat,'objective-terrain'),sim=new PracticeSimulator(config,s,123),e=await sim.dispatch(seat,action,{exactRandom:[]}),a=e.after,entry=a.deathTraps![0];
  const copies:Snapshot[]=[s,{...a,deathTraps:undefined},{...a,unitActions:undefined},{...a,deathTraps:[{...entry,owner:(3-seat) as Seat}]},{...a,deathTraps:[{...entry,unit:seat+'-99'}]},{...a,deathTraps:[{...entry,area:99}]},{...a,deathTraps:[{...entry,turn:entry.turn+1}]},{...a,deathTraps:[entry,entry]}];
  for(const bad of copies){const old=scoreCandidate(s,bad,seat,action);assert.deepEqual(credit(s,bad,seat,action),old);}
  assert.deepEqual(credit(a,a,seat,action),scoreCandidate(a,a,seat,action));
  const stale={...s,deathTraps:[{...entry,turn:entry.turn-2}]};
  assert.deepEqual(credit(stale,{...a,deathTraps:[...stale.deathTraps,entry]},seat,action),scoreCandidate(stale,{...a,deathTraps:[...stale.deathTraps,entry]},seat,action));
  const invalid={...s,models:s.models!.map(m=>m.owner===seat?{...m,position:{x:5,y:5}}:m)};
  assert.deepEqual(credit(invalid,{...invalid,deathTraps:[entry],unitActions:{[unit]:P.cpTurn(invalid)}},seat,action),scoreCandidate(invalid,{...invalid,deathTraps:[entry],unitActions:{[unit]:P.cpTurn(invalid)}},seat,action));
 });
 for(const kind of ['standalone','cleanse'] as const)test('existing '+kind+' action score and feature representation remain unchanged, seat '+seat,async()=>{
  const {s,action,config}=fixture(seat,kind),sim=new PracticeSimulator(config,s,123),e=await sim.dispatch(seat,action,{exactRandom:[]});assert.equal(e.vp,undefined);
  const old=scoreCandidate(s,e.after,seat,action);assert.ok(old.score>0);assert.deepEqual(credit(s,e.after,seat,action),old);
  const actual=evaluatePracticeCandidate(s,seat,action,config);assert.equal(actual.heuristic,old.score);
 });
}
