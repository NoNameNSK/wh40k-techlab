import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initial,feelNoPainThreshold,baseDistance,boardModelProfile,modelInObjectiveRange,type Seat,type Snapshot} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {PracticeSimulator,replayTape} from '../apps/server/practice/simulator.ts';

const load=async(name:string,faction:string,points:number,weapons:string[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[faction],points,
 models:{models:{0:{name,number:1,weapons:weapons.map(name=>({name,number:1}))}}}}}}));
const nornName='Norn Emissary',doomName='Canoptek Doomstalker';
const layout={id:'norn-resilience',name:'Clear',terrain:[],objectives:[{name:'Near',marker:{x:20,y:20}},{name:'Far',marker:{x:45,y:38}}]};
const config={rulesVersion:'norn-resilience-source',layouts:[layout]};

async function fixture(owner:Seat,held:boolean){
 const enemy=owner===1?2:1,norn=await load(nornName,'Tyranids',250,['Psychic Tendril','Monstrous scything talons','Monstrous rending claws']),
  doom=await load(doomName,'Necrons',125,['Doomsday blaster','Twin gauss flayer','Doomstalker limbs']);
 assert.ok(norn[0].models[0].rules?.includes('Unnatural Resilience'));
 assert.equal(norn[0].models[0].wounds,16);
 let s=applyAction(initial,[],owner,{type:'setRoster',roster:norn,armyFaction:'Tyranids'}).state;
 s=applyAction(s,[],enemy,{type:'setRoster',roster:doom,armyFaction:'Necrons'}).state;
 const n=s.models!.find(m=>m.owner===owner)!,d=s.models!.find(m=>m.owner===enemy)!;
 // Explicit test fixture: both real registered units placed on clear board.
 // An actual command selects the objective before the damage test begins.
 n.position={x:20,y:20};d.position={x:26,y:20};n.angle=d.angle=0;
 assert.ok(baseDistance(n,d)>1&&baseDistance(n,d)<6);
 s={...s,layout,firstPlayer:owner,active:owner,round:1,phase:0};
 s=applyAction(s,[],owner,{type:'selectSingularPurpose',id:n.id,purpose:{objective:held?0:1}}).state;
 assert.equal(modelInObjectiveRange(s.models!.find(m=>m.id===n.id)!,layout.objectives[held?0:1]),held);
 return {s,enemy,nornId:n.id,doomId:d.id};
}

test('current registered Norn Emissary Unnatural Resilience saves mortal wounds on 4+, ordinary uses only held Singular Purpose 5+, both seats',async()=>{
 const manifest=JSON.parse(readFileSync('data/gdc-11th/manifest.json','utf8'));
 const book=JSON.parse(readFileSync('data/gdc-11th/'+manifest.commit+'/tyranids.json','utf8'));
 const card=book.datasheets.find((x:any)=>x.name.en===nornName);
 assert.match(card.abilities.other.find((x:any)=>x.name.en==='Unnatural Resilience').description.en,/Feel No Pain 4\+ ability against mortal wounds/i);
 for(const owner of [1,2] as const)for(const held of [false,true]){
  const {s,enemy,nornId,doomId}=await fixture(owner,held),norn=s.models!.find(m=>m.id===nornId)!;
  assert.equal(feelNoPainThreshold(s,norn,true),4);
  assert.equal(feelNoPainThreshold(s,norn,false,true),held?5:undefined); // mortal-only, not ordinary Psychic
  assert.equal(feelNoPainThreshold(s,norn,false),held?5:undefined);
  // Ordinary actual Doomsday blaster: 1 attack die => 2 attacks,
  // one hit, one wound, failed save, 3 ordinary damage. On marker FNP5
  // saves only the 5 (not the 4); off marker no FNP draw at all.
  const ordinary={...structuredClone(s),phase:2,active:enemy} as Snapshot;
  const normalSim=new PracticeSimulator(config,ordinary,19),gun=boardModelProfile(ordinary,ordinary.models!.find(m=>m.id===doomId)!)!.weapons!.findIndex(w=>w.name==='Doomsday blaster');
  await normalSim.dispatch(enemy,{type:'proposeShot',attacker:doomId,target:nornId,weapon:gun});
  const normal=await normalSim.dispatch(owner,{type:'approve'},{exactRandom:[1,6,1,6,1,...(held?[4,5,3]:[])]});
  assert.equal(normal.after.models!.find(m=>m.id===nornId)!.wounds,held?14:13);
  assert.deepEqual((normal.after.lastShot?.feelNoPainRolls??[]).map(r=>r.threshold),held?[5,5,5]:[]);
  assert.ok((await replayTape(config,normalSim.tape())).ok);

  // Mortal damage is produced, not injected: a real Neurolance shot
  // destroys the opposing already wounded Doomstalker; it explodes with
  // its native Deadly Demise D3 (3), then the real FNP checks [4,5,3].
  const battle={...structuredClone(s),phase:2,active:owner} as Snapshot;
  battle.models!.find(m=>m.id===doomId)!.wounds=1;
  const sim=new PracticeSimulator(config,battle,17),neurolance=boardModelProfile(battle,battle.models!.find(m=>m.id===nornId)!)!.weapons!.findIndex(w=>w.name==='Psychic Tendril – Neurolance');
  await sim.dispatch(owner,{type:'proposeShot',attacker:nornId,target:doomId,weapon:neurolance});
  const shot=await sim.dispatch(enemy,{type:'approve'},{exactRandom:[6,1,6,1,1]});
  assert.equal(shot.after.models!.find(m=>m.id===doomId)!.wounds,0);
  assert.deepEqual(shot.after.deadlyDemise,[doomId]);
  const blast=await sim.dispatch(enemy,{type:'resolveDeadlyDemise',id:doomId},{exactRandom:[6,5,4,5,3]});
  assert.match(blast.label,/Deadly Demise.*Norn Emissary.*: 3/);
  assert.equal(blast.after.models!.find(m=>m.id===nornId)!.wounds,15);
  assert.equal(blast.after.deadlyDemiseDamage,undefined);
  assert.ok((await replayTape(config,sim.tape())).ok);
 }
});

test('Unnatural Resilience remains Norn Emissary model-only and best threshold composes with existing FNP',async()=>{
 const {s,nornId}=await fixture(1,true),norn=s.models!.find(m=>m.id===nornId)!;
 // Stronger generic FNP test fixture verifies the unchanged min-threshold
 // combination without asserting such an upgrade exists on the Norn.
 const strong=structuredClone(s);strong.armies![1]![0].models[0].rules!.push('Feel No Pain 3+');
 assert.equal(feelNoPainThreshold(strong,strong.models!.find(m=>m.id===nornId)!,true),3);
 assert.equal(feelNoPainThreshold(strong,strong.models!.find(m=>m.id===nornId)!,false),3);
 const assimilator=await load('Norn Assimilator','Tyranids',250,['Toxinjector Harpoon','Monstrous scything talons']);
 const other=applyAction(initial,[],1,{type:'setRoster',roster:assimilator,armyFaction:'Tyranids'}).state;
 assert.ok(!assimilator[0].models[0].rules?.includes('Unnatural Resilience'));
 assert.equal(feelNoPainThreshold(other,other.models![0],true),undefined);
 assert.equal(feelNoPainThreshold(s,s.models!.find(m=>m.owner===2)!,true),undefined);
});
