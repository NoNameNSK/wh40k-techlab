import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as P from '@techlab/protocol';
import {buildHierarchicalPlans,chooseHierarchicalPlan,commitHierarchicalPlan,nextHierarchyProbeRequests} from '../apps/server/practice/hierarchical-strategy.ts';
import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
const rows=(file:string)=>JSON.parse(readFileSync(new URL('./fixtures/'+file,import.meta.url),'utf8')).rows as {id:string;seat:P.Seat;snapshot:P.Snapshot}[];
const fixtures=[...rows('practice-role-allocation-disclosed.json'),...rows('practice-soft-combat-disclosed.json')];
test('actual disclosed multi-family plans have distinct task graphs and preserve source/default',()=>{
 const reports=[];let distinct=0;const families=new Set<string>();
 for(const r of fixtures){const s=r.snapshot,hash=contentHash(s),legacy=contentHash(buildTurnPlan(s,r.seat)),set=buildHierarchicalPlans(s,r.seat);
  assert.equal(contentHash(s),hash);assert.equal(contentHash(buildTurnPlan(s,r.seat)),legacy);assert.ok(set.alternatives.length<=3);assert.equal(new Set(set.alternatives.map(a=>a.semanticKey)).size,set.alternatives.length);
  if(set.alternatives.length>1){distinct++;families.add(JSON.stringify(s.armyFactions));}
  for(const a of set.alternatives){const ids=new Set(a.tasks.map(t=>t.id));assert.equal(ids.size,a.tasks.length);for(const t of a.tasks){assert.ok(t.dependencies.every(d=>ids.has(d)));assert.ok(!t.dependencies.includes(t.id));assert.notEqual(t.status,'achieved');}assert.ok(a.evidence.protectedHomeUnits.every(id=>a.turnPlan.assignments.find(x=>x.unit===id)?.task==='hold'||a.tasks.some(t=>t.unit===id&&t.kind==='replace-holder')));}
  reports.push({id:r.id,alternatives:set.alternatives.map(a=>({mode:a.mode,tasks:a.tasks.map(t=>[t.kind,t.unit,t.objective??t.targetUnit,t.evidence.kind])}))});
 }
 console.log(JSON.stringify(reports));assert.ok(distinct>=2);assert.ok(families.size>=2);
});
test('commit and compatible refresh keep prior intent; hidden opponent choices invariant',()=>{
 const r=fixtures.find(x=>x.id==='opening-movement')!,s=structuredClone(r.snapshot),set=buildHierarchicalPlans(s,r.seat),selected=chooseHierarchicalPlan(set);assert.ok(selected);
 const intent=commitHierarchicalPlan(set,selected.id),refresh=buildHierarchicalPlans(s,r.seat,intent);assert.equal(refresh.continuity,'compatible');assert.equal(chooseHierarchicalPlan(refresh)?.semanticKey,selected.semanticKey);
 const changed=structuredClone(s),enemy=r.seat===1?2:1;if(changed.missions)changed.missions.privateChoices={[enemy]:{disposition:'Disruption',mode:'fixed',fixed:['assassination']}};
 if(changed.setup)changed.setup.privateFormations={[enemy]:{reserves:[0],passengers:[]}};
 assert.deepEqual(buildHierarchicalPlans(changed,r.seat,intent),refresh);
 assert.equal(nextHierarchyProbeRequests(refresh).length,refresh.alternatives.length);assert.throws(()=>commitHierarchicalPlan(set,'not-an-alternative'));
});
test('home contributor and public target feasibility are separate from task achievement',()=>{
 const r=fixtures.find(x=>x.id==='necron-holder-movement-no-attacks')!,set=buildHierarchicalPlans(r.snapshot,r.seat);
 for(const a of set.alternatives){for(const t of a.tasks.filter(t=>t.kind==='mission'))assert.ok(t.evidence.kind==='protocol-offer'||t.dependencies.length>0);for(const t of a.tasks.filter(t=>t.kind==='attack'))assert.equal(t.status,'conditional');}
 const off={...r.snapshot,active:r.seat===1?2 as const:1 as const};assert.deepEqual(buildHierarchicalPlans(off,r.seat).alternatives,[]);
});

test('actual three-unit opening exposes reversible home handoff instead of immobilizing all contributors',()=>{
 const r=fixtures.find(x=>x.id==='opening-movement')!,set=buildHierarchicalPlans(r.snapshot,r.seat),attack=set.alternatives.find(a=>a.mode==='assault-interference');assert.ok(attack);
 const handoff=attack.tasks.find(t=>t.kind==='replace-holder'&&t.releaseUnit);assert.ok(handoff&&handoff.objective!==undefined&&handoff.releaseUnit);
 const mover=attack.tasks.find(t=>t.unit===handoff.releaseUnit&&t.kind==='stage');assert.ok(mover);assert.equal(mover.status,'blocked');assert.ok(mover.dependencies.includes(handoff.id));
 assert.equal(attack.turnPlan.assignments.find(a=>a.unit===handoff.releaseUnit)?.task,'hold','no immediate tactical projection departure');
 const unit=(id:string)=>id.split('-').slice(0,2).join('-'),s=structuredClone(r.snapshot);s.models!.filter(m=>unit(m.id)===handoff.releaseUnit).forEach(m=>{m.position=null;});
 const controls=P.objectiveControlForState(s);const objective=handoff.objective;assert.equal(controls[objective]?.controller,r.seat);assert.ok(controls[objective]?.contributing.some(id=>unit(id)===handoff.unit));
 const lost=structuredClone(r.snapshot);lost.models!.filter(m=>unit(m.id)===handoff.unit).forEach(m=>{m.wounds=0;m.position=null;});
 const changed=buildHierarchicalPlans(lost,r.seat,commitHierarchicalPlan(set,attack.id));assert.ok(changed.alternatives.every(a=>a.tasks.every(t=>t.unit!==handoff.unit)));assert.ok(changed.alternatives.every(a=>a.tasks.every(t=>t.releaseUnit!==handoff.releaseUnit||t.unit!==handoff.unit)));
});

test('same-turn combat goal is never held after target absence; no invented attack eligibility',()=>{
 const r=fixtures.find(x=>x.id==='assault-lucius')!,set=buildHierarchicalPlans(r.snapshot,r.seat),attack=set.alternatives.find(a=>a.mode==='assault-interference');assert.ok(attack);
 const target=attack.tasks.find(t=>t.kind==='attack')?.targetUnit;assert.ok(target);const lost=structuredClone(r.snapshot);lost.models!.filter(m=>m.id.split('-').slice(0,2).join('-')===target).forEach(m=>{m.wounds=0;m.position=null;});
 const next=buildHierarchicalPlans(lost,r.seat,commitHierarchicalPlan(set,attack.id));assert.equal(next.continuity,'invalidated');assert.ok(next.alternatives.every(a=>a.tasks.every(t=>t.kind!=='attack'||t.targetUnit!==target)));
});

test('actual Secure Asset source without shooting offers never invents mission readiness',()=>{
 const raw=JSON.parse(readFileSync(new URL('./fixtures/practice-secure-asset-real.json',import.meta.url),'utf8')) as {seat:P.Seat;rows:{observation?:P.Snapshot;snapshot?:P.Snapshot;state?:P.Snapshot}[]};
 let positive=0;
 for(const row of raw.rows){const s=row.observation??row.snapshot??row.state;if(!s||s.phase!==2)continue;const offers=P.objectiveMissionActions(s,raw.seat);const set=buildHierarchicalPlans(s,raw.seat);
  for(const a of set.alternatives)for(const t of a.tasks.filter(t=>t.kind==='mission'&&t.evidence.kind==='protocol-offer')){assert.ok(offers.some(o=>o.unit===t.unit&&o.objective===t.objective));positive++;}
 }assert.equal(positive,0,'recorded actual source has no immediate offer');
});

test('controlled real-roster stage to actual protocol mission offer preserves goal and unit across phases',async()=>{
 const example=fixtures.find(x=>x.id==='opening-movement')!,s=structuredClone(example.snapshot),seat=1 as const;
 s.setup={...s.setup!,defender:seat};s.missions!.players![seat].primary='Secure Asset';s.missions!.players![seat].active=[];s.round=3;s.active=seat;s.phase=1;s.pending=null;s.normalMoveCompleted={};s.primaryObjectiveActions=[];s.unitActions={};
 const home=s.layout!.objectives.findIndex(o=>o.name.startsWith('Домашняя цель защитника')),forward=s.layout!.objectives.findIndex(o=>o.name.startsWith('Центральная'));assert.ok(home>=0&&forward>=0);
 const own=s.models!.filter(m=>m.owner===seat&&m.wounds>0&&m.oc>0);assert.ok(own.length>=2);const [holder,mover]=own;const unit=(id:string)=>id.split('-').slice(0,2).join('-');
 for(const m of s.models!)m.position=null;holder.position={...s.layout!.objectives[home].marker!};const goal=s.layout!.objectives[forward].marker!;mover.position={x:goal.x+4,y:goal.y};s.objectiveState=P.objectiveControlForState(s).map(row=>({controller:row.controller}));
 const set=buildHierarchicalPlans(s,seat),stage=set.alternatives.find(a=>a.mode==='staging-capture');assert.ok(stage,'actual bounded staging alternative');const mission=stage.tasks.find(t=>t.kind==='mission');assert.ok(mission&&mission.objective!==undefined);assert.equal(mission.unit,unit(mover.id));assert.notEqual(mission.status,'achieved');
 const committed=commitHierarchicalPlan(set,stage.id),next=structuredClone(s);next.phase=2;const m=next.models!.find(x=>x.id===mover.id)!;m.position={...next.layout!.objectives[mission.objective].marker!};next.objectiveState=P.objectiveControlForState(next).map(row=>({controller:row.controller}));
 const offer=P.objectiveMissionActions(next,seat).find(x=>x.unit===mission.unit&&x.objective===mission.objective);assert.ok(offer,'controlled contact yields actual protocol offer, not engine execution');
 const replanned=buildHierarchicalPlans(next,seat,committed),picked=chooseHierarchicalPlan(replanned);assert.equal(replanned.continuity,'compatible');assert.ok(picked?.tasks.some(t=>t.kind==='mission'&&t.unit===mission.unit&&t.objective===mission.objective&&t.evidence.kind==='protocol-offer'&&t.status==='ready'));
});

import {createHash} from 'node:crypto';
test('actual p42 v46: retain sole DG Pox contributor and exploit Sensor Sweep, explicit deferred goal and marker geometry',()=>{
 const raw=readFileSync(new URL('./fixtures/practice-hierarchy-sensor-p42-public.json',import.meta.url));assert.equal(createHash('sha256').update(raw).digest('hex'),'3f907270ceae5f4db8712cfe5df8efb8d5ebcb8a9685bbd1d268c21fa76187cd');
 const s=JSON.parse(raw.toString('utf8')) as P.Snapshot;assert.equal(contentHash(s),'95dfea9fdf297b856eda25a595da0d68397718eef14c79e09f964c6abff732ae');assert.equal(s.round,1);assert.equal(s.phase,1);assert.equal(s.armyFactions?.[1],'Death Guard');assert.equal(s.armyFactions?.[2],'Blood Angels');
 const set=buildHierarchicalPlans(s,1),retain=set.alternatives.find(a=>a.mode==='hold-response'),stage=set.alternatives.find(a=>a.mode==='staging-capture'),assault=set.alternatives.find(a=>a.mode==='assault-interference');assert.ok(retain&&stage&&assault);
 assert.deepEqual(P.objectiveControlForState(s)[3].contributing,['1-5-0-3']);assert.equal(P.objectiveControlForState(s)[3].controller,1);assert.equal(P.objectiveControlForState(s)[1].controller,null);
 const hold=retain.tasks.find(t=>t.kind==='hold'&&t.unit==='1-5'&&t.objective===3),mission=retain.tasks.find(t=>t.kind==='mission'&&t.unit==='1-5'&&t.objective===3);assert.ok(hold&&mission);assert.equal(mission.status,'conditional');assert.ok(mission.dependencies.includes(hold.id));assert.equal(mission.targetUnit,undefined);assert.equal(mission.actionHint,undefined);assert.equal(mission.evidence.kind,'actual-contributor');assert.equal(mission.markerOptions?.length,5);assert.ok(mission.markerOptions?.every(m=>m.offer==='conditional'&&m.point&&s.sensorOperationMarkers?.some(o=>o.area===m.area&&o.owner===m.owner)));assert.equal(retain.turnPlan.assignments.find(x=>x.unit==='1-5')?.task,'hold');
 assert.equal(retain.evidence.retainedOpportunity?.deferredObjective,1);assert.equal(retain.evidence.retainedOpportunity?.objective,3);assert.ok(retain.evidence.retainedOpportunity?.forgoneTargets.length);assert.ok(stage.evidence.risksToCurrentControl.some(x=>x.unit==='1-5'&&x.objective===3));assert.equal(chooseHierarchicalPlan(set)?.mode,'hold-response');
 const support=retain.tasks.find(t=>t.kind==='support');assert.ok(support&&support.unit!=='1-5'&&support.evidence.kind==='range-los'&&support.targetUnit&&support.targetPoint);assert.ok(retain.evidence.targetWitnesses.some(w=>w.sourceModel.startsWith(support.unit+'-')&&w.targetUnit===support.targetUnit));
 // Controlled phase derivative: same actual public geometry, no recorded later
 // action reused; check protocol only, no game or claim of settlement.
 const next=structuredClone(s);next.phase=2;assert.ok(P.objectiveMissionActions(next,1).some(o=>o.unit==='1-5'&&o.objective===3));
 const refreshed=buildHierarchicalPlans(next,1,commitHierarchicalPlan(set,retain.id)),choice=chooseHierarchicalPlan(refreshed);assert.equal(refreshed.continuity,'compatible');assert.equal(choice?.mode,'hold-response');assert.ok(choice?.tasks.some(t=>t.kind==='mission'&&t.unit==='1-5'&&t.objective===3&&t.status==='ready'&&t.evidence.kind==='protocol-offer'));assert.equal(choice?.turnPlan.assignments.find(a=>a.unit==='1-5')?.task,'mission');assert.equal(choice?.turnPlan.assignments.find(a=>a.unit==='1-5')?.targetUnit,undefined);
});

test('actual Sensor Sweep removal opportunities are named terrain area plus owner, never projected objective index',()=>{
 const f=JSON.parse(readFileSync(new URL('./fixtures/practice-sensor-sweep-real.json',import.meta.url),'utf8')) as {rows:{seat:P.Seat;observation:P.Snapshot}[]};let witnessed=0;
 for(const r of f.rows){const options=P.sensorSweepRemovalOptions(r.observation,r.seat);if(!options.length)continue;const set=buildHierarchicalPlans(r.observation,r.seat),mission=set.alternatives.flatMap(a=>a.tasks).find(t=>t.kind==='mission'&&t.markerOptions?.some(m=>m.offer==='current'));assert.ok(mission);assert.deepEqual(mission.markerOptions?.map(m=>({area:m.area,owner:m.owner})),options);assert.ok(mission.markerOptions?.every(m=>m.point&&m.offer==='current'));if(mission.actionHint){const action=mission.actionHint;assert.equal(action.type,'resolveSensorSweep');if(action.type==='resolveSensorSweep')assert.ok(options.some(o=>o.area===action.area&&o.owner===action.owner));}assert.notEqual(mission.status,'achieved');witnessed++;}
 assert.ok(witnessed>0);
});
