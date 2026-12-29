import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import type {Seat,Snapshot} from '@techlab/protocol';
import {objectiveControlForState} from '@techlab/protocol';
import {choosePracticeAction} from '../apps/server/practice/policy.ts';
import {HierarchySession} from '../apps/server/practice/hierarchical-session.ts';
import {contentHash,PracticeSimulator} from '../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';

type Row={id:string;seat:Seat;snapshot:Snapshot;snapshotHash:string};
const source=(id:string):Row=>(JSON.parse(readFileSync(new URL('./fixtures/practice-role-allocation-disclosed.json',import.meta.url),'utf8')) as {rows:Row[]}).rows.find(r=>r.id===id)!;

test('hierarchical session uses actual source, same bounded command envelope, and only accepted feedback',async()=>{
 const row=source('opening-movement'),s=row.snapshot,seat=row.seat;
 assert.equal(contentHash(s),row.snapshotHash);
 const options={layouts:[s.layout!],missionPack:s.missions?.pack,clock:()=>0,maxSimulations:96,plannerSeed:1347662696};
 const legacy=await choosePracticeAction(s,seat,options);
 assert.ok(legacy);assert.equal(legacy.hierarchyTrace,undefined);
 const trial=new HierarchySession(seat);
 const candidate=await choosePracticeAction(s,seat,{...options,hierarchy:{session:trial,version:1}});
 assert.ok(candidate?.hierarchyTrace);assert.ok(candidate.simulations<=96);assert.ok(!candidate.fallback);
 assert.equal(candidate.simulations,legacy.simulations);
 assert.equal(legacy.action.type,'reformUnit');assert.equal(candidate.action.type,'reformUnit');
 assert.equal(legacy.action.id.split('-').slice(0,2).join('-'),'1-0');
 assert.equal(candidate.action.id.split('-').slice(0,2).join('-'),'1-2');
 assert.equal(candidate.hierarchyTrace.selection,'task');assert.equal(candidate.hierarchyTrace.changed,true);
 const prior=trial.snapshot();assert.ok(prior);
 assert.equal(prior.version,1);assert.ok(prior.tasks.every(r=>r.observedCompletionVersion===undefined));
 const repeat=await choosePracticeAction(s,seat,{...options,hierarchy:{session:trial,version:1}});
 assert.deepEqual(repeat?.action,candidate.action);assert.deepEqual(trial.snapshot(),prior);
 assert.equal(contentHash(s),row.snapshotHash);
 const base=await loadPracticeScenario();
 const sim=new PracticeSimulator({...base.config,layouts:options.layouts,missionPack:options.missionPack},s,713,1);
 const event=await sim.dispatch(seat,candidate.action,{version:1});
 assert.equal(trial.snapshot()?.version,1,'engine preview and dispatch do not advance session until accepted event is given');
 trial.observe(event);
 const after=trial.snapshot();assert.equal(after?.version,2);
 const stage=after?.tasks.find(r=>r.task.kind==='stage'&&r.task.unit==='1-2');
 assert.equal(stage?.observedProgressVersion,2);assert.notEqual(stage?.status,'achieved');
 assert.equal(after?.tasks.find(r=>r.task.kind==='attack'&&r.task.unit==='1-2')?.status,'blocked');
 await assert.rejects(()=>choosePracticeAction(s,seat,{...options,hierarchy:{session:trial,version:1}}),/accepted command/);
 assert.throws(()=>trial.observe(event),/nonconsecutive/);
 const objective=objectiveControlForState(event.after);
 for(const h of prior.tasks.filter(r=>r.task.kind==='hold'&&r.task.objective!==undefined&&r.status==='achieved')){
  assert.equal(objective[h.task.objective!]?.controller,seat,'actual home retained');
 }
 const again=await choosePracticeAction(s,seat,options);
 assert.deepEqual(again,legacy,'opt-in session must not change baseline decisions or observed state');
});

test('hierarchy incompatible model/role/search and wrong-seat sessions rejected',async()=>{
 const {snapshot:s,seat}=source('opening-movement'),session=new HierarchySession(seat);
 const options={hierarchy:{session,version:1},clock:()=>0};
 await assert.rejects(choosePracticeAction(s,seat,{...options,search:true}),/dedicated unmodified/);
 await assert.rejects(choosePracticeAction(s,seat,{...options,roleAllocation:'role-aware-candidate'}),/dedicated unmodified/);
 await assert.rejects(choosePracticeAction(s,seat===1?2:1,options),/dedicated unmodified/);
});
