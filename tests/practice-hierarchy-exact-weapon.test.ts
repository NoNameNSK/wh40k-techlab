import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import type {Snapshot,Seat,Command} from '@techlab/protocol';
import {contentHash,PracticeSimulator,replayTape} from '../apps/server/practice/simulator.ts';
import {choosePracticeAction} from '../apps/server/practice/policy.ts';
import {HierarchySession} from '../apps/server/practice/hierarchical-session.ts';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';
import {decisionOwners} from '../apps/server/practice/candidates.ts';
import {annotateTaskCandidates} from '../apps/server/practice/task-execution.ts';

test('actual exact source target package declares selected multi-melta before lower pressure attack; resolution evidence only',async()=>{
 const s=JSON.parse(readFileSync(new URL('./fixtures/practice-hierarchy-target-v61-public.json',import.meta.url),'utf8')) as Snapshot;
 assert.equal(contentHash(s),'0475c78bff7f71b19b8dbe27b531c8ae66fdb7342affed515170f7e3d84dc05c');
 const base=await loadPracticeScenario(),config={...base.config,layouts:[s.layout!],missionPack:s.missions?.pack};
 const sim=new PracticeSimulator(config,s,329871,1),session=new HierarchySession(1,'1:assault-interference',{targetPackages:true});
 const opts={layouts:config.layouts,missionPack:config.missionPack,clock:()=>0,maxSimulations:128,plannerSeed:1347662696};
 const first=await choosePracticeAction(sim.observe(1),1,{...opts,hierarchy:{session,version:1}});
 assert.ok(first?.action.type==='proposeShot');
 assert.equal(first.hierarchyTrace?.selection,'task');
 assert.equal(first.action.attacker,'1-8-0-0');assert.equal(first.action.target,'2-4-0-0');assert.equal(first.action.weapon,4);
 const queue=session.snapshot()!,task=queue.tasks.find(x=>x.task.unit==='1-8'&&x.task.kind==='attack')!;
 assert.equal(task.task.rangedWitness?.weaponName,'Multi-melta');
 const wrong=annotateTaskCandidates(queue,s,[{kind:'attack',validation:'engine',reason:'negative matching control',action:{...first.action,weapon:2}}]);
 assert.ok(!wrong[0].taskIds.includes(task.task.id));
 const event=await sim.dispatch(1,first.action,{version:1});session.observe(event);
 assert.equal(session.snapshot()?.tasks.find(x=>x.task.id===task.task.id)?.status,'started');
 const events:{actor:Seat;action:Command['action'];version:number}[]=[{actor:1,action:first.action,version:event.version}];
 let second=false,done=false;
 for(let i=0;i<8;i++){
   const view=sim.observe(1),target=view.models!.find(m=>m.id==='2-4-0-0');
   if(!target||!target.wounds){done=true;break;}
   const owners=decisionOwners(view,opts);assert.ok(owners.length);
   const actor=owners.includes(view.active)?view.active:owners[0];
   const d=await choosePracticeAction(sim.observe(actor),actor,{...opts,...(actor===1?{hierarchy:{session,version:sim.version}}:{})});
   assert.ok(d&&!d.fallback);
   const before=sim.version,accepted=await sim.dispatch(actor,d.action,{version:before});session.observe(accepted);
   events.push({actor,action:d.action,version:accepted.version});
   const progress=session.snapshot()?.tasks.find(x=>x.task.id===task.task.id);
   if(progress?.status==='achieved')assert.ok(progress.actualDamage!==undefined&&progress.actualDamage>0);
   if(progress?.observedResolutionVersion&&progress.actualDamage===0)assert.notEqual(progress.status,'achieved');
   if(d.action.type==='proposeShot'&&d.action.attacker==='1-3-0-0'){
     assert.equal(d.action.target,'2-4-0-0');assert.equal(d.action.weapon,2);second=true;break;
   }
 }
 assert.ok(second||done,'follow-up exact package weapon or target removed');
 const replay=await replayTape(config,sim.tape());assert.ok(replay.ok);
 console.log(JSON.stringify({events,second,targetRemoved:done,replay:replay.steps}));
});
