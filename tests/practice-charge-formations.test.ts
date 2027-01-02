import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as P from '@techlab/protocol';
import type {Roster,Snapshot,Seat} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {generateCandidates} from '../apps/server/practice/candidates.ts';
import {maskSnapshot} from '../apps/server/replay-view.ts';

function roster(name:string,count:number,shape:'round'|'oval',width:number,length:number,keywords:string[]):Roster{
 return [{name,models:[{name,count,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,keywords,footprint:shape==='round'?{shape,diameter:width}:{shape,width,length},weapons:[{name:'Claws',range:null,attacks:2,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]}]}];
}
const positions=[{x:26.507,y:17.708},{x:27.641,y:17.708},{x:26.507,y:18.842},{x:27.641,y:18.842},{x:26.507,y:19.976},{x:27.641,y:19.976}];
const polygons=[[{x:27.0543,y:17.1527},{x:23.3615,y:16.5007},{x:23.4484,y:16.0083},{x:27.1413,y:16.6603}],[{x:23.6511,y:16.2979},{x:22.8687,y:20.7294},{x:22.3763,y:20.6425},{x:23.1587,y:16.211}]];
function fixture(actor:Seat,wall=true):Snapshot{
 const other=actor===1?2:1;
 let s=applyAction(P.initial,[],actor,{type:'setRoster',roster:[...roster('Infantry',6,'round',25,25,['INFANTRY']),...roster('Friendly walker',1,'round',100,100,['VEHICLE'])]}).state;
 s=applyAction(s,[],other,{type:'setRoster',roster:[...roster('Oval target',1,'oval',92,120,['MONSTER']),...roster('Enemy blocker',1,'round',50,50,['INFANTRY'])]}).state;
 const terrain=wall?[{name:'L wall',category:'dense' as const,height:5.1,polygon:[{x:22.3763,y:20.6425},{x:23.1587,y:16.211},{x:23.4484,y:16.0083},{x:27.1413,y:16.6603},{x:27.0543,y:17.1527},{x:25.4322,y:19.1511},{x:22.8687,y:20.7294}],platforms:[],solids:polygons.map(polygon=>({polygon,bottom:0,top:5.1}))}]:[];
 return {...s,firstPlayer:actor,active:actor,round:5,phase:3,pending:null,layout:{id:'charge',name:'Charge',terrain,objectives:[]},
   models:s.models!.map(m=>({...m,position:m.owner===actor?m.id.startsWith(actor+'-0-')?positions[Number(m.id.split('-').at(-1))]:{x:30.589,y:17.036}:m.id.startsWith(other+'-0-')?{x:20.424,y:16.084}:{x:22.901,y:13.337},angle:m.owner===other&&m.id.startsWith(other+'-0-')?90:0})),
   charges:{[actor+'-0']:{phase:`5:${actor}:3`,dice:[4,2],moved:false,targets:[other+'-0']}}};
}
test('ordinary small infantry fallback finds a legal non-rigid charge around a wall in both seats',()=>{
 for(const actor of [1,2] as const){
  const s=fixture(actor),obs=maskSnapshot(s,actor),before=structuredClone(obs),other=actor===1?2:1;
  const cs=generateCandidates(obs,actor,{maxEngineProbes:256,maxCandidates:40});
  assert.deepEqual(obs,before);assert.deepEqual(generateCandidates(obs,other),[]);
  assert.ok(cs.some(c=>c.action.type==='finishCharge'));
  const c=cs.find(c=>c.reason==='complete charge with independent coherent model positions');
  assert.ok(c&&c.action.type==='reformUnit',JSON.stringify(cs));
  const next=applyAction(s,[],actor,c.action).state,charge=next.charges![actor+'-0'];
  assert.ok(charge.successful&&charge.moved&&charge.movedModels?.length===6);
  const moved=next.models!.filter(m=>m.id.startsWith(actor+'-0-'));
  assert.ok(P.coherence(moved));assert.ok(moved.some(m=>P.inMeleeRange(m,next.models!.filter(m=>m.id.startsWith(other+'-0-')))));
  for(const m of moved){const a=s.models!.find(x=>x.id===m.id)!;assert.ok(P.routeLength(a.position!,[m.position!])<=6.00001);assert.ok(!P.overlapsAt(m,m.position!,m.angle??0,next.models!));}
  assert.ok(new Set(c.action.moves.map((m,i)=>[Math.round((m.position.x-positions[i].x)*1000),Math.round((m.position.y-positions[i].y)*1000)].join(','))).size>1);
  // Actual phase requests and budget do not synthesize a move when none can be validated.
  const limited=generateCandidates(obs,actor,{maxEngineProbes:1});
  assert.deepEqual(limited.map(c=>c.action.type),['finishCharge']);
 }
});
test('ordinary clear rigid charge retains rigid ordering; blocked/failed/unsupported or reaction paths never force a formation',()=>{
 for(const actor of [1,2] as const){
   const s=fixture(actor,false);s.models=s.models!.filter(m=>!m.id.startsWith(actor+'-0-')||m.id.endsWith('-0'));
   const obs=maskSnapshot(s,actor),cs=generateCandidates(obs,actor,{maxEngineProbes:256,maxCandidates:40});
   assert.ok(cs.some(c=>c.reason==='complete charge inside engagement range'));
   assert.ok(!cs.some(c=>c.reason==='complete charge with independent coherent model positions'));
   const failed=structuredClone(s);Object.assign(failed.charges![actor+'-0'],{failed:true,moved:true});
   assert.ok(!generateCandidates(failed,actor).some(c=>c.reason==='complete charge with independent coherent model positions'||c.action.type==='finishCharge'));
   const blocked=fixture(actor);blocked.charges![actor+'-0'].dice=[1,1];
   assert.ok(!generateCandidates(blocked,actor,{maxEngineProbes:256}).some(c=>c.reason==='complete charge with independent coherent model positions'));
   const reaction=fixture(actor);reaction.charges![actor+'-0'].countercharge='defend';
   assert.ok(!generateCandidates(reaction,actor).some(c=>c.reason==='complete charge with independent coherent model positions'));
   const single=fixture(actor);single.models=single.models!.filter(m=>!m.id.startsWith(actor+'-0-')||m.id.endsWith('-0'));
   assert.ok(!generateCandidates(single,actor).some(c=>c.reason==='complete charge with independent coherent model positions'));
 }
});
