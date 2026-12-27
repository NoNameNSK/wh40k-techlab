import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,ordinaryOverwatchHitThreshold,baseDistance} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const faction='Necrons',name='Canoptek Doomstalker',blaster='Doomsday blaster',flayer='Twin gauss flayer',limbs='Doomstalker limbs';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const load=async(name:string,...models:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[faction],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}));
test('Normal Doomstalker registers exactly one model with all three mandatory profiles',async()=>{
 for(const w of [[],[blaster],[flayer],[limbs],[blaster,flayer,limbs]]) {
  const [u]=await load(name,row(name,1,...w));assert.deepEqual(u.models[0].weapons?.map(w=>w.name),[blaster,flayer,limbs]);
  assert.equal(u.models[0].weapons?.[0].attacks,'D6+1');assert.equal(u.models[0].weapons?.[0].range,48);
 }
 for(const rows of [[row(name,2)],[row(name,1),row(name,1)],[row('Canoptek Wraith',1)],[row(name,1,blaster,blaster)],[row(name,1,'Heat ray')]])
  await assert.rejects(()=>load(name,...rows),/Canoptek Doomstalker/);
});
test('Sentinel Construct alters ordinary Overwatch only for a living Doomstalker group',async()=>{
 const [u]=await load(name,row(name,1)),[other]=await load('Convergence of Dominion',row('Convergence of Dominion Starstele',1));
 const s=applyAction(initial,[],1,{type:'setRoster',roster:[u,other],armyFaction:faction}).state;
 const [src,control]=s.models!;src.position={x:12,y:13};control.position={x:12,y:20};
 assert.equal(ordinaryOverwatchHitThreshold(s,src.id),5);
 src.wounds=4;assert.equal(ordinaryOverwatchHitThreshold(s,src.id),5);assert.equal(ordinaryOverwatchHitThreshold(s,control.id),6);
 src.wounds=0;assert.equal(ordinaryOverwatchHitThreshold(s,src.id),6);
 src.wounds=12;src.position=null;assert.equal(ordinaryOverwatchHitThreshold(s,src.id),6);
});


test('Deadly Demise D3 includes both exact-six hull boundary units and excludes 6.05',async()=>{
 const [u]=await load(name,row(name,1));
 const [ally]=await load('Psychomancer',row('Psychomancer',1,'Abyssal lance – ranged','Abyssal lance – melee'));
 let s=applyAction(initial,[],1,{type:'setRoster',roster:[u,ally,ally],armyFaction:faction}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[ally],armyFaction:faction}).state;
 const [src,f1,f2,e1]=s.models!;
 src.position={x:25,y:20};src.angle=0;src.wounds=0;
 const at=(m:typeof src,gap:number,axis:'x'|'y',sign=1)=>{
  m.angle=0;let l=0,h=40;for(let k=0;k<70;k++){const t=(l+h)/2;m.position={...src.position!,[axis]:src.position![axis]+sign*t};if(baseDistance(src,m)<gap)l=t;else h=t;}
  m.position={...src.position!,[axis]:src.position![axis]+sign*(l+h)/2};
 };
 at(f1,6,'x');at(f2,6.05,'x',-1);at(e1,6,'y');
 assert.ok(Math.abs(baseDistance(src,f1)-6)<1e-7);
 s={...s,firstPlayer:1,active:2,phase:2,round:2,deadlyDemise:[src.id]};
 const r=withRecordedMatchRandom([6,1,5],()=>applyAction(s,[],1,{type:'resolveDeadlyDemise',id:src.id}),true).state;
 const wounds=(m:typeof src)=>r.models!.find(x=>x.id===m.id)!.wounds;
 assert.equal(wounds(f1),f1.wounds-1);assert.equal(wounds(e1),e1.wounds-3);assert.equal(wounds(f2),f2.wounds);
 assert.equal(r.diceStats?.[1]?.d3?.count,2);
});
