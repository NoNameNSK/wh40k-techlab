import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initial, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,faction:string,...ms:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const act=(s:Snapshot,n:Seat,a:any)=>applyAction(s,[],n,a).state;
async function fixture(owner:Seat){
 const enemy:Seat=owner===1?2:1;
 const [ch,og,foe]=await Promise.all([card('Chimera','Astra Militarum',row('Chimera',1,'Multi-laser','Heavy bolter','Armoured tracks')),card('Ogryn Squad','Astra Militarum',row('Ogryn',3,'Ripper gun – Ranged','Ripper gun – Melee')),card('Armiger Warglaive','Imperial Knights',row('Armiger Warglaive',1,'Thermal spear','Reaper chain-cleaver'))]);
 let s=act(act(initial,owner,{type:'setRoster',roster:[ch,og,og]}),enemy,{type:'setRoster',roster:[foe]});
 const [c,x,y,z,p,q,r]=s.models!.filter(m=>m.owner===owner),[f]=s.models!.filter(m=>m.owner===enemy);
 c.position={x:32,y:20};c.wounds=0;c.angle=0;
 [x,y,z].forEach((m,i)=>{m.position={x:23.1+i*1.9,y:16.3};m.angle=0;});
 [p,q,r].forEach(m=>{m.position=null;m.angle=0;});f.position={x:11,y:20};f.angle=0;
 const layout={id:'test',name:'test',terrain:[],objectives:[]};
 s={...s,layout,firstPlayer:owner,round:2,active:enemy,phase:2,phaseOpening:'2:'+enemy+':2',deadlyDemise:[c.id],deadlyDemiseDamage:[{target:unit(x.id),wounds:1}],setup:{defender:owner,sideWinner:owner,ready:[1,2],formations:{[owner]:{reserves:[],deepStrike:[],passengers:[{unit:2,transport:c.id}]},[enemy]:{reserves:[],deepStrike:[],passengers:[]}}}};
 return {s,c,x,p,q,enemy,layout};
}
for(const owner of [1,2] as const)test('Chained Demise: finish prior damage before starting the next wreck emergency '+owner,async()=>{
 const {s,c,x,p,enemy,layout}=await fixture(owner);
 assert.throws(()=>act(s,owner,{type:'rollEmergencyDisembark',id:unit(p.id)}),/предыдущего Deadly Demise/);
 assert.throws(()=>act(s,owner,{type:'arriveUnit',id:p.id,placements:[{id:p.id,position:{x:35.4,y:18.1}}]}),/предыдущего Deadly Demise/);
 assert.throws(()=>act(s,owner,{type:'resolveDeadlyDemise',id:c.id}),/предыдущего Deadly Demise/);
 assert.throws(()=>act(s,owner,{type:'destroyUnplacedPassenger',id:p.id}),/предыдущего Deadly Demise/);
 assert.throws(()=>act(s,enemy,{type:'allocateDeadlyDemise',id:x.id}),/Владелец/);
 const done=act(s,owner,{type:'allocateDeadlyDemise',id:x.id});
 assert.equal(done.deadlyDemiseDamage,undefined);assert.deepEqual(done.deadlyDemise,[c.id]);assert.doesNotThrow(()=>act(done,owner,{type:'rollEmergencyDisembark',id:unit(p.id)}));
});
test('Legacy interrupted chain can resolve an already-started emergency allocation and then earlier explosion',async()=>{
 const owner:Seat=1,{s,c,x,p,layout}=await fixture(owner);
 const old={...s,emergencyDisembarkHazards:{[c.id+':'+unit(p.id)]:true},emergencyDisembarkDamage:{owner,target:unit(p.id),wounds:1}};
 const finished=act(old,owner,{type:'allocateEmergencyDisembark',id:p.id});
 assert.equal(finished.emergencyDisembarkDamage,undefined);assert.ok(finished.deadlyDemiseDamage?.length);
 const ready=act(finished,owner,{type:'allocateDeadlyDemise',id:x.id});
 assert.equal(ready.deadlyDemiseDamage,undefined);assert.deepEqual(ready.deadlyDemise,[c.id]);assert.ok(ready.emergencyDisembarkHazards?.[c.id+':'+unit(p.id)]);
});

for(const owner of [1,2] as const)test('Practice emergency evacuation uses actual wound allocation/landing and preserves queued aftermath '+owner,async()=>{
 const P=await import('@techlab/protocol');
 const {decisionOwners,generateCandidates}=await import('../apps/server/practice/candidates.ts');
 const {maskSnapshot}=await import('../apps/server/replay-view.ts');
 const {withEvaluationSeed}=await import('../apps/server/match-random.ts');
 const {s,c,x,p,enemy}=await fixture(owner);
 const enemyModel=s.models!.find(m=>m.owner===enemy)!;
 // Different owner of preceding explosion must not yield to the new wreck.
 const prior={...s,deadlyDemiseDamage:[{target:unit(enemyModel.id),wounds:1}]};
 assert.deepEqual(decisionOwners(maskSnapshot(prior,owner)),[enemy]);
 assert.deepEqual(generateCandidates(maskSnapshot(prior,owner),owner),[]);
 const priorCandidates=generateCandidates(maskSnapshot(prior,enemy),enemy);
 assert.ok(priorCandidates.length&&priorCandidates.every(c=>c.action.type==='allocateDeadlyDemise'));
 const earlier=generateCandidates(maskSnapshot(s,owner),owner);
 assert.ok(earlier.length&&earlier.every(c=>c.action.type==='allocateDeadlyDemise'));
 let state=act(s,owner,{type:'allocateDeadlyDemise',id:x.id});
 assert.deepEqual(decisionOwners(maskSnapshot(state,enemy)),[owner]);assert.deepEqual(generateCandidates(maskSnapshot(state,enemy),enemy),[]);
 assert.throws(()=>act(state,owner,{type:'resolveDeadlyDemise',id:c.id}),/аварийную высадку/);
 const roll=generateCandidates(maskSnapshot(state,owner),owner);
 assert.deepEqual(roll.map(c=>c.action.type),['rollEmergencyDisembark']);
 state=withEvaluationSeed(63,()=>act(state,owner,roll[0].action));
 // If RNG generated passenger mortal wounds, only actual embarked targets
 // are offered; no repeat risk roll or premature landing/detonation.
 for(let i=0;i<8&&state.emergencyDisembarkDamage;i++){
  const target=state.emergencyDisembarkDamage.target,legal=P.mortalWoundTargets(state,target,true).map(m=>m.id);
  const choices=generateCandidates(maskSnapshot(state,owner),owner);
  assert.ok(choices.length&&choices.every(c=>c.action.type==='allocateEmergencyDisembark'&&legal.includes(c.action.id)));
  assert.deepEqual(generateCandidates(maskSnapshot(state,enemy),enemy),[]);
  state=act(state,owner,choices[0].action);
 }
 assert.equal(state.emergencyDisembarkDamage,undefined);
 const landing=generateCandidates(maskSnapshot(state,owner),owner);
 assert.ok(landing.length&&landing.every(c=>c.action.type==='arriveUnit'));
 assert.throws(()=>act(state,owner,{type:'rollEmergencyDisembark',id:p.id}),/недоступны/);
 const chosen=landing[0].action;
 assert.ok(chosen.type==='arriveUnit');
 assert.equal(chosen.placements.length,state.models?.filter(m=>m.id.startsWith(unit(p.id)+'-')&&m.wounds>0&&!m.position).length);
 assert.ok(chosen.placements.every(place=>!P.emergencyDisembarkPlacementIssue(state.models!.find(m=>m.id===place.id)!,place.position,place.angle??0,c)));
 const arrived=act(state,owner,chosen);
 assert.deepEqual(P.trappedPassengerUnits(arrived,arrived.models!.find(m=>m.id===c.id)!),[]);
 const aftermath=generateCandidates(maskSnapshot(arrived,owner),owner);
 assert.ok(aftermath.some(c=>c.action.type==='resolveDeadlyDemise'));
 assert.ok(aftermath.every(c=>c.action.type!=='rollEmergencyDisembark'&&c.action.type!=='arriveUnit'));
 const done=withEvaluationSeed(7,()=>act(arrived,owner,aftermath.find(c=>c.action.type==='resolveDeadlyDemise')!.action));
 assert.ok(!done.deadlyDemise?.includes(c.id));
 // Artificial no-position wreck: finite search cannot establish a legal
 // placement. Do not auto-destroy a live passenger or claim impossibility.
 const noLanding=structuredClone(state);noLanding.models!.find(m=>m.id===c.id)!.position=null;
 assert.ok(generateCandidates(maskSnapshot(noLanding,owner),owner).every(c=>c.action.type!=='destroyUnplacedPassenger'));
});

test('Practice saved emergency damage precedes previous explosion allocations',async()=>{
 const {decisionOwners,generateCandidates}=await import('../apps/server/practice/candidates.ts');
 const {maskSnapshot}=await import('../apps/server/replay-view.ts');
 const owner:Seat=1,{s,c,x,p}=await fixture(owner);
 const old={...s,emergencyDisembarkHazards:{[c.id+':'+unit(p.id)]:true},emergencyDisembarkDamage:{owner,target:unit(p.id),wounds:1}};
 assert.deepEqual(decisionOwners(maskSnapshot(old,2)),[owner]);
 const first=generateCandidates(maskSnapshot(old,owner),owner);
 assert.ok(first.length&&first.every(c=>c.action.type==='allocateEmergencyDisembark'));
 const finished=act(old,owner,first[0].action);
 assert.ok(!finished.emergencyDisembarkDamage&&finished.deadlyDemiseDamage?.length);
 assert.ok(generateCandidates(maskSnapshot(finished,owner),owner).every(c=>c.action.type==='allocateDeadlyDemise'));
});
