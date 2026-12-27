import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial, convergenceDeploymentIssue, feelNoPainThreshold, ancientCoverModelCover, boardModelProfile, type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const faction='Necrons',name='Convergence of Dominion',star='Convergence of Dominion Starstele',gun='Transdimensional abductor';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const entry=async(name:string,...models:ReturnType<typeof row>[]) => (await prepareRoster({armyData:{unit:{name,factionKeywords:[faction],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];
const registered=async(name:string,...models:ReturnType<typeof row>[]) => (await enrichRegisteredRoster([await entry(name,...models)]))[0];
test('Convergence normal card allows one to three Starsteles with one fixed weapon per model',async()=>{
 for(const n of [1,2,3]){
  const u=await registered(name,row(star,n));
  assert.equal(u.models[0].count,n);
  assert.deepEqual(u.models[0].weapons?.map(w=>[w.name,w.count,w.range,w.damage]),[[gun,1,18,3]]);
 }
 const [u,other]=await Promise.all([registered(name,row(star,1,gun)),registered('Royal Warden',row('Royal Warden',1,'Relic gauss blaster','Close combat weapon'))]);
 for(const rows of [[row(star,4,gun)],[row('Canoptek Wraith',1,gun)],[row(star,1,gun,gun)],[row(star,1,'Heat ray')]]){
  await assert.rejects(async()=>registered(name,...rows),/Convergence of Dominion/);
 }
 let s=applyAction(initial,[],1,{type:'setRoster',roster:[u,other],armyFaction:faction}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[other],armyFaction:faction}).state;
 const [source,target,enemy]=s.models!;
 source.position={x:20,y:20};target.position={x:25,y:20};enemy.position={x:25,y:23};
 assert.equal(convergenceDeploymentIssue([source]),undefined);
 source.position=null;assert.match(convergenceDeploymentIssue([source])!,/12″/);source.position={x:20,y:20};
 assert.equal(feelNoPainThreshold(s,target),6);assert.equal(feelNoPainThreshold(s,enemy),undefined);
 target.position={x:40,y:20};assert.equal(feelNoPainThreshold(s,target),undefined);
 target.position={x:25,y:20};source.wounds=0;assert.equal(feelNoPainThreshold(s,target),undefined);
});

test('Convergence Ancient Cover depends on the exact living intervening Starstele and visible part',async()=>{
 const u=await registered(name,row(star,1,gun));
 const w=await registered('Royal Warden',row('Royal Warden',1,'Relic gauss blaster','Close combat weapon'));
 const l=await registered('Lokhust Destroyers',row('Lokhust Destroyer',1,'Gauss cannon','Close combat weapon'));
 let s=applyAction(initial,[],1,{type:'setRoster',roster:[u,w],armyFaction:faction}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[l],armyFaction:faction}).state;
 s.layout={id:'qa',name:'QA',terrain:[],objectives:[]};
 const [source,target,attacker]=s.models!;
 attacker.position={x:15,y:20};attacker.angle=0;target.position={x:25,y:20};target.angle=0;source.angle=0;
 source.position={x:20,y:20.7};
 assert.equal(ancientCoverModelCover(s,attacker,target),true);
 assert.equal(ancientCoverModelCover(s,attacker,source),false);
 source.position={x:20,y:28};assert.equal(ancientCoverModelCover(s,attacker,target),false);
 source.position={x:20,y:20.7};source.wounds=0;assert.equal(ancientCoverModelCover(s,attacker,target),false);
});
