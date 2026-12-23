import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cultChargeSupportTargets, initial, inMeleeRange, coherence } from '@techlab/protocol';
import { prepareRoster } from '../apps/server/roster.ts';
import { applyAction } from '../apps/server/match.ts';

test('Tireless Fervour uses the CHARACTER keyword and engagement of the whole living attached unit', async () => {
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const card=async(name:string,faction:string,m:ReturnType<typeof row>)=>(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:{0:m}}}}}))[0];
  const [aco,primus,captain]=await Promise.all([
    card('Acolyte Hybrids with Autopistols','Genestealer Cults',row('Acolyte Hybrid',5,'Autopistol','Cult claws and knife')),
    card('Primus','Genestealer Cults',row('Primus',1,'Scoped needle pistol','Cult bonesword','Toxin injector claw')),
    card('Captain','Adeptus Astartes',row('Captain',1,'Master-crafted Power Weapon')),
  ]);
  const state=applyAction(applyAction(initial,[],1,{type:'setRoster',roster:[aco,aco,{...primus,attachedTo:1}]}).state,[],2,{type:'setRoster',roster:[captain,captain]}).state;
  const chargers=state.models!.filter(m=>m.id.startsWith('1-0-'));
  const support=state.models!.filter(m=>m.id.startsWith('1-1-'));
  const leader=support.find(m=>m.name==='Primus')!;
  const guards=support.filter(m=>m!==leader);
  const [enemy,other]=state.models!.filter(m=>m.owner===2);
  assert.equal(support.length,6);
  enemy.position={x:22,y:21};other.position={x:31,y:21};
  chargers.forEach((m,i)=>m.position={x:19+i*1.5,y:15});
  const places=[{x:20.5,y:23.4},{x:22,y:23.4},{x:23.5,y:23.4},{x:21.25,y:24.8},{x:22.75,y:24.8}];
  guards.forEach((m,i)=>m.position=places[i]);
  leader.position={x:22,y:26.3};
  assert.equal(coherence(support),true);
  assert.equal(inMeleeRange(leader,[enemy]),false);
  assert.equal(guards.some(m=>inMeleeRange(m,[enemy])),true);
  const targets=()=>cultChargeSupportTargets(state,1,'1-0','Tireless Fervour');
  assert.deepEqual(targets(),['2-0']);
  leader.wounds=0;leader.position=null;
  assert.deepEqual(targets(),[]);
});
