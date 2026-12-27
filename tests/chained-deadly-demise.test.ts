import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initial, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';
import { candidates } from '../apps/server/ai-policy.ts';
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
 const opts=()=>candidates({state:s,turnStart:s,actor:owner,layouts:[layout]});
 assert.ok(opts().length>0);assert.ok(opts().every(d=>d.action.type==='allocateDeadlyDemise'));
 assert.throws(()=>act(s,owner,{type:'rollEmergencyDisembark',id:unit(p.id)}),/предыдущего Deadly Demise/);
 assert.throws(()=>act(s,owner,{type:'arriveUnit',id:p.id,placements:[{id:p.id,position:{x:35.4,y:18.1}}]}),/предыдущего Deadly Demise/);
 assert.throws(()=>act(s,owner,{type:'resolveDeadlyDemise',id:c.id}),/предыдущего Deadly Demise/);
 assert.throws(()=>act(s,owner,{type:'destroyUnplacedPassenger',id:p.id}),/предыдущего Deadly Demise/);
 assert.throws(()=>act(s,enemy,{type:'allocateDeadlyDemise',id:x.id}),/Владелец/);
 const done=act(s,owner,{type:'allocateDeadlyDemise',id:x.id});
 assert.equal(done.deadlyDemiseDamage,undefined);assert.deepEqual(done.deadlyDemise,[c.id]);assert.ok(candidates({state:done,turnStart:done,actor:owner,layouts:[layout]}).some(d=>d.action.type==='rollEmergencyDisembark'));
});
test('Legacy interrupted chain can resolve an already-started emergency allocation and then earlier explosion',async()=>{
 const owner:Seat=1,{s,c,x,p,layout}=await fixture(owner);
 const old={...s,emergencyDisembarkHazards:{[c.id+':'+unit(p.id)]:true},emergencyDisembarkDamage:{owner,target:unit(p.id),wounds:1}};
 const choice=candidates({state:old,turnStart:old,actor:owner,layouts:[layout]})[0];
 assert.equal(choice.action.type,'allocateEmergencyDisembark');
 const finished=act(old,owner,choice.action);
 assert.equal(finished.emergencyDisembarkDamage,undefined);assert.ok(finished.deadlyDemiseDamage?.length);
 const prior=candidates({state:finished,turnStart:finished,actor:owner,layouts:[layout]})[0];
 assert.equal(prior.action.type,'allocateDeadlyDemise');
 const ready=act(finished,owner,prior.action);
 assert.equal(ready.deadlyDemiseDamage,undefined);assert.deepEqual(ready.deadlyDemise,[c.id]);assert.ok(ready.emergencyDisembarkHazards?.[c.id+':'+unit(p.id)]);
});
