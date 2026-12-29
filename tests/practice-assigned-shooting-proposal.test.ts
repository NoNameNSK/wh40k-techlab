import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as P from '@techlab/protocol';
import type {Roster,Seat,Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {generateCandidates} from '../apps/server/practice/candidates.ts';
import {choosePracticeAction} from '../apps/server/practice/policy.ts';
const unit=(name:string):Roster[number]=>({name,points:100,models:[{name,count:1,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,keywords:['INFANTRY'],footprint:{shape:'round',diameter:32},weapons:[{name:'Boltgun',range:36,attacks:2,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]}]});
function fixture(seat:Seat){
 const enemy=seat===1?2:1;let s=applyAction(P.initial,[],seat,{type:'setRoster',roster:[unit('Attacker')]}).state;
 s=applyAction(s,[],enemy,{type:'setRoster',roster:Array.from({length:8},(_,i)=>unit('Target '+i))}).state;
 s={...s,firstPlayer:seat,active:seat,round:2,phase:2,pending:null,layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},scores:{1:{cp:3,primary:0,secondary:0},2:{cp:3,primary:0,secondary:0}}};
 s.models!.find(m=>m.owner===seat)!.position={x:5,y:20};
 const enemies=s.models!.filter(m=>m.owner===enemy);enemies.forEach((m,i)=>m.position={x:12+i*3,y:4+(i%5)*5});
 const origin=s.models!.find(m=>m.owner===seat)!;
 // Use exact geometric order rather than assumptions about Euclidean spacing.
 const ordered=enemies.slice().sort((a,b)=>P.baseDistance(origin,a)-P.baseDistance(origin,b));const group=(id:string)=>id.split('-').slice(0,2).join('-');return {s,enemy,ordered,assigned:group(ordered[6].id),near:group(ordered[0].id),source:seat+'-0'};
}
const get=(s:Snapshot,seat:Seat,assigned?:Readonly<Record<string,string>>,cap=230,max=24)=>{
 let probes=0;return {rows:generateCandidates(s,seat,{maxCandidates:max,maxEngineProbes:cap,clock:()=>0,onEngineProbe:()=>probes++,...(assigned?{assignedShootingTargets:assigned}:{})}),get probes(){return probes;}};
};
test('assigned-target augmentation appends one real omitted Shooting target without changing any ordinary alternative, both seats',()=>{
 for(const seat of [1,2] as const){const {s,enemy,assigned,source}=fixture(seat),before=structuredClone(s),base=get(s,seat),extra=get(s,seat,{[source]:assigned});
  assert.ok(base.rows.some(c=>c.action.type==='proposeShot'));assert.deepEqual(extra.rows.slice(0,base.rows.length),base.rows);assert.equal(extra.rows.length,base.rows.length+1);
  const c=extra.rows.at(-1)!;assert.equal(c.action.type,'proposeShot');if(c.action.type!=='proposeShot')throw Error('expected shot');
  assert.ok(c.action.target.startsWith(assigned+'-'));assert.equal(c.action.indirect,undefined);assert.equal(c.validation,'engine');assert.doesNotThrow(()=>applyAction(s,[],seat,c.action));assert.equal(extra.probes,base.probes+1);
  assert.deepEqual(get(s,enemy,{[source]:assigned}).rows,get(s,enemy).rows);assert.deepEqual(s,before);
 }
});
test('assigned target absent, nearest already considered, dead, out-of-range, wrong owner, count/probe/deadline guards never replace ordinary alternatives',()=>{
 for(const seat of [1,2] as const){const {s,assigned,near,source}=fixture(seat),base=get(s,seat);
  for(const targets of [{},{[source]:near},{[source]:source},{[source]:seat===1?'2-99':'1-99'}])assert.deepEqual(get(s,seat,targets).rows,base.rows);
  const dead=structuredClone(s);dead.models!.find(m=>m.id.startsWith(assigned+'-'))!.wounds=0;
  assert.deepEqual(get(dead,seat,{[source]:assigned}).rows,get(dead,seat).rows);
  const far=structuredClone(s);far.models!.find(m=>m.id.startsWith(assigned+'-'))!.position={x:59,y:43};
  assert.deepEqual(get(far,seat,{[source]:assigned}).rows,get(far,seat).rows);
  assert.deepEqual(get(s,seat,{[source]:assigned},base.probes).rows,base.rows);
  assert.deepEqual(get(s,seat,{[source]:assigned},230,base.rows.length).rows,base.rows);
  let seen=0;const timed=generateCandidates(s,seat,{maxCandidates:24,maxEngineProbes:230,assignedShootingTargets:{[source]:assigned},deadlineMs:10,hardDeadlineMs:20,clock:()=>seen>=base.probes?10:0,onEngineProbe:()=>seen++});
  assert.deepEqual(timed,base.rows);assert.equal(seen,base.probes);
 }
});
test('assigned-target proposal only explicit unmodified legacy policy opt-in',async()=>{
 const {s}=fixture(1);for(const extras of [{assignedShootingProposal:'invalid' as any},{assignedShootingProposal:'assigned-target-v1' as const,search:true},{assignedShootingProposal:'assigned-target-v1' as const,expanded:true},{assignedShootingProposal:'assigned-target-v1' as const,chargeTargetRanking:'target-specific-v1' as const}]){
  await assert.rejects(()=>choosePracticeAction(s,1,{...extras,clock:()=>0}),/assigned-target proposal/);
 }
 const baseline=await choosePracticeAction(s,1,{clock:()=>0});assert.ok(baseline);assert.equal(baseline.assignedShootingProposalUsed,undefined);
 const candidate=await choosePracticeAction(s,1,{clock:()=>0,assignedShootingProposal:'assigned-target-v1'});assert.ok(candidate);assert.equal(candidate.assignedShootingProposalUsed,'assigned-target-v1');
});
