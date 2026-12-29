import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import type {Snapshot,Command} from '@techlab/protocol';
import {objectiveControlForState,movementPhaseKey} from '@techlab/protocol';
import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import {contentHash,PracticeSimulator} from '../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';
import {createTaskQueue,preservesTaskObligations,rankTaskCandidates,type ExecutablePlan} from '../apps/server/practice/task-execution.ts';
import {authorizedForwardObjectiveLoss} from '../apps/server/practice/hierarchical-tradeoff.ts';
import type {Candidate} from '../apps/server/practice/candidates.ts';

test('actual legal Normal Move exchanges forward control only with explicit task and actual new control; home stays protected',async()=>{
 const s=JSON.parse(readFileSync(new URL('./fixtures/practice-movement-starvation.json',import.meta.url),'utf8')) as Snapshot;
 // Controlled position with real current roster and phase; only geometry is
 // modified. Use the real referee below; not a historical match claim.
 s.layout!.terrain=[];
 s.layout!.objectives=[{name:'Домашняя цель защитника',marker:{x:10,y:35}},
   {name:'Центральная цель 1',marker:{x:20,y:20}},{name:'Центральная цель 2',marker:{x:30,y:20}}];
 s.objectiveState=[];
 const coords:Record<string,{x:number;y:number}>={'1-0-0-0':{x:10,y:35},'1-1-0-0':{x:20,y:20},'1-2-0-0':{x:46,y:36},
  '2-0-0-0':{x:50,y:8},'2-1-0-0':{x:55,y:12},'2-2-0-0':{x:52,y:18},'2-3-0-0':{x:56,y:25}};
 for(const m of s.models??[])if(coords[m.id])m.position=coords[m.id];
 const raw=objectiveControlForState(s,false);
 assert.equal(raw[0].controller,1);assert.equal(raw[1].controller,1);assert.equal(raw[2].controller,null);
 s.objectiveState=raw.map(r=>({controller:r.controller}));
 const plan:ExecutablePlan={id:'test-explicit-exchange',turnPlan:buildTurnPlan(s,1),tasks:[{id:'new-goal',unit:'1-1',kind:'capture',objective:2,
  dependencies:[],deadline:{round:s.round,phase:4,window:'turn-end'},evidence:{kind:'normal-contact-lower-bound',detail:'controlled source'},status:'conditional'}]};
 const q=createTaskQueue(plan,s,1,1),before=contentHash(q);
 const base=await loadPracticeScenario(),sim=new PracticeSimulator({...base.config,layouts:[s.layout!],missionPack:s.missions?.pack},s,17);
 const action:Command['action']={type:'reformUnit',id:'1-1-0-0',moves:[{id:'1-1-0-0',position:{x:30,y:20},angle:0}]};
 const event=await sim.dispatch(1,action,{exactRandom:[]});
 assert.equal(event.after.normalMoveCompleted?.['1-1'],movementPhaseKey(event.after));
 const after=objectiveControlForState(event.after,false);assert.equal(after[0].controller,1);assert.equal(after[1].controller,null);assert.equal(after[2].controller,1);
 const candidate:Candidate={kind:'movement',validation:'engine',reason:'accepted by authority fixture',action};
 const evidence={homeObjectives:[0],risksToCurrentControl:[{unit:'1-1',objective:1,reason:'Exchange old forward goal for new actual goal'}]};
 const entry={candidate,next:event.after,score:1};
 assert.equal(authorizedForwardObjectiveLoss(s,q,evidence,entry),1);
 assert.equal(preservesTaskObligations(s,q,entry),false);
 assert.equal(preservesTaskObligations(s,q,entry,evidence),true);
 assert.equal(rankTaskCandidates(s,q,[entry]),undefined);
 assert.equal(rankTaskCandidates(s,q,[entry],evidence),entry);
 assert.equal(authorizedForwardObjectiveLoss(s,q,{...evidence,risksToCurrentControl:[]},entry),undefined);
 assert.equal(authorizedForwardObjectiveLoss(s,q,{...evidence,homeObjectives:[0,1]},entry),undefined);
 assert.equal(authorizedForwardObjectiveLoss(s,q,evidence,{candidate}),undefined);
 const noGain=structuredClone(event.after);noGain.models!.find(m=>m.id==='1-1-0-0')!.position={x:25,y:30};
 assert.equal(authorizedForwardObjectiveLoss(s,q,evidence,{candidate,next:noGain}),undefined);
 assert.equal(contentHash(q),before);
});
