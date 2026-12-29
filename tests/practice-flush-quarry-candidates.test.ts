import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as P from '@techlab/protocol';
import type {Seat,Snapshot,Command} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {generateCandidates,decisionOwners} from '../apps/server/practice/candidates.ts';
const rule='Flush the Quarry';
const load=async(name:string,faction:string,points:number,weapons:string[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[faction],points,models:{models:{0:{name,number:1,weapons:weapons.map(name=>({name,number:1}))}}}}}}));
async function fixture(seat:Seat){
 const enemy=seat===1?2:1,ck=await load('Knight Ruinator','Chaos Knights',325,['Darkflame lance','Terrorpulse missiles','Fellbore']),dog=await load('War Dog Stalker','Chaos Knights',135,['Avenger chaincannon','Diabolus heavy stubber','Slaughterclaw']),nec=await load('Canoptek Doomstalker','Necrons',125,['Doomsday blaster','Twin gauss flayer','Doomstalker limbs']);
 let s=applyAction(P.initial,[],seat,{type:'setRoster',roster:[ck[0],...Array.from({length:5},()=>structuredClone(dog[0]))],armyFaction:'Chaos Knights',detachments:['Helhunt Lance']}).state;
 s=applyAction(s,[],enemy,{type:'setRoster',roster:nec,armyFaction:'Necrons'}).state;
 s={...s,firstPlayer:seat,active:seat,round:2,phase:1,layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},scores:{1:{cp:3,primary:0,secondary:0},2:{cp:3,primary:0,secondary:0}}};
 s.phaseOpening=P.movementPhaseKey(s);
 const pos=[{x:25,y:20},{x:19,y:20},{x:31,y:20},{x:25,y:14},{x:25,y:26},{x:50,y:35}];const own=s.models!.filter(m=>m.owner===seat);
 own.forEach((m,i)=>{m.position=pos[i];m.angle=0;});s.models!.find(m=>m.owner===enemy)!.position={x:55,y:5};
 return {s,seat,enemy,own};
}
function candidates(s:Snapshot,seat:Seat,maxEngineProbes=230){let probes=0;const rows=generateCandidates(s,seat,{maxCandidates:24,maxEngineProbes,clock:()=>0,onEngineProbe:()=>probes++});return {rows,probes};}
test('Flush the Quarry generator offers actual paid one/two/three nearby War Dogs, decline first and bounded, both seats',async()=>{
 for(const seat of [1,2] as const){
  const {s,enemy,own}=await fixture(seat),original=structuredClone(s),payer=seat+'-0';
  assert.deepEqual(P.commandSupportTargets(s,seat,payer,rule).map(x=>x.unit),[1,2,3,4].map(i=>seat+'-'+i));
  assert.deepEqual(decisionOwners(s),[seat]);
  const {rows,probes}=candidates(s,seat);assert.ok(probes<=24);
  assert.deepEqual(rows[0].action,{type:'declineOpeningRosterStratagem',rule});
  const paid=rows.flatMap(c=>c.action.type==='useRosterStratagem'&&c.action.rule===rule?[c.action]:[]);
  assert.deepEqual([...new Set(paid.map(a=>a.beneficiaries!.length))].sort(),[1,2,3]);
  assert.ok(paid.every(a=>a.beneficiaries!.length===new Set(a.beneficiaries).size&&!a.beneficiaries!.includes(seat+'-5')));
  for(const a of paid){
   const n=applyAction(s,[],seat,a).state;assert.equal(n.scores![seat].cp,2);
   for(const m of own){const id=m.id.split('-').slice(0,2).join('-');assert.equal(P.unrestrictedModelMovement(n,m,'move')?.rule===rule,a.beneficiaries!.includes(id));}
   assert.ok(!P.openingRosterStratagemOptions(n,seat).some(x=>x.rule===rule));
  }
  const decline=applyAction(s,[],seat,rows[0].action).state;assert.equal(decline.scores![seat].cp,3);
  assert.deepEqual(candidates(s,enemy).rows,[]);
  const capped=candidates(s,seat,1);assert.equal(capped.probes,1);assert.deepEqual(capped.rows.map(x=>x.action),[{type:'declineOpeningRosterStratagem',rule}]);
  assert.deepEqual(s,original);
 }
});
test('Flush the Quarry rejects invalid beneficiaries and never fabricates offer at wrong phase, CP, owner or range, both seats',async()=>{
 for(const seat of [1,2] as const){
  const {s,enemy}=await fixture(seat),payer=seat+'-0',a={type:'useRosterStratagem',rule,units:[payer]} as const;
  for(const recipients of [undefined,[],[seat+'-5'],[enemy+'-0'],[payer],[seat+'-1',seat+'-1'],[1,2,3,4].map(i=>seat+'-'+i)]){
   assert.throws(()=>applyAction(s,[],seat,{...a,units:[payer],...(recipients?{beneficiaries:recipients}:{})} as Command['action']),/Flush the Quarry/);
  }
  for(const state of [({...structuredClone(s),phaseOpening:undefined}),({...structuredClone(s),phase:2}),(()=>{const x=structuredClone(s);x.scores![seat].cp=0;return x;})(),(()=>{const x=structuredClone(s);x.models!.filter(m=>m.owner===seat&&m.id!==seat+'-0-0-0').forEach(m=>m.position=null);return x;})()]){
   assert.ok(!P.openingRosterStratagemOptions(state,seat).some(x=>x.rule===rule));
   assert.ok(candidates(state,seat,24).rows.every(c=>!('rule'in c.action)||c.action.rule!==rule));
  }
 }
});
