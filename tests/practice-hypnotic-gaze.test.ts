import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import * as P from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {decisionOwners,generateCandidates,isPracticeAction} from '../apps/server/practice/candidates.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';
import {PracticeSimulator,automatedActionAllowed,type Action,contentHash} from '../apps/server/practice/simulator.ts';
const real=JSON.parse(readFileSync(new URL('./fixtures/practice-hypnotic-gaze-real.json',import.meta.url),'utf8')) as P.Snapshot;
const candidates=(s:P.Snapshot,seat:P.Seat)=>generateCandidates(observePlayer(s,seat),seat,{clock:()=>0,maxEngineProbes:256});
const mark=(id:string,target:string)=>({type:'markForTimedEffect',id,rule:'Hypnotic Gaze',target} as const);
test('actual v494: inactive attached Broodlord required Hypnotic Gaze before remaining Fight movement',()=>{
 const s=structuredClone(real),before=structuredClone(s),id='2-0-1-0',target='1-3';
 assert.equal(s.round,5);assert.equal(s.phase,4);assert.equal(s.active,1);
 const option=P.timedEnemyMarkOptions(s,2,id).find(o=>o.rule.rule==='Hypnotic Gaze')!;
 assert.ok(option);assert.deepEqual([...option.targets.keys()],[target]);assert.equal(option.rule.effect,'outgoingHit');
 assert.equal(option.sacrifices.size,0);assert.ok('required'in option.rule);assert.ok(!('visible'in option.rule));
 assert.throws(()=>applyAction(s,[],1,{type:'passFightMovement',step:'pileIn'}),/Hypnotic Gaze/);
 assert.deepEqual(decisionOwners(s),[2]);assert.deepEqual(candidates(s,1),[]);
 const c=candidates(s,2);assert.deepEqual(c.map(x=>x.action),[mark(id,target)]);assert.equal(c[0].validation,'engine');
 const a=c[0].action;assert.throws(()=>applyAction(s,[],1,a));
 assert.throws(()=>applyAction(s,[],2,{type:'markForTimedEffect',id,rule:'Hypnotic Gaze'}));
 assert.throws(()=>applyAction(s,[],2,{...mark(id,target),visible:true}));
 assert.throws(()=>applyAction(s,[],2,mark(id,'2-0')));
 const next=applyAction(s,[],2,a).state;
 assert.equal(next.timedEnemyMarks?.[option.key]?.target,target);
 assert.equal(next.timedEnemyMarks?.[option.key]?.rule,'Hypnotic Gaze');
 const attacker=next.models!.find(m=>m.id.startsWith(target+'-')&&m.position&&m.wounds>0)!;
 assert.ok(P.timedEnemyMarkModifiers(next,attacker,id,true).some(x=>x.rule==='Hypnotic Gaze'&&x.effect==='outgoingHit'));
 assert.ok(!P.timedEnemyMarkOptions(next,2,id).some(o=>o.rule.rule==='Hypnotic Gaze'));
 assert.throws(()=>applyAction(next,[],2,a));assert.deepEqual(decisionOwners(next),[1]);
 assert.ok(candidates(next,1).some(c=>c.action.type==='passFightMovement'&&c.action.step==='pileIn'));
 assert.doesNotThrow(()=>applyAction(next,[],1,{type:'passFightMovement',step:'pileIn'}));
 assert.deepEqual(s,before);
});
function roster(name:string,rule?:string):P.Roster{return [{name,models:[{name,count:1,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,keywords:['INFANTRY'],rules:rule?[rule]:[],footprint:{shape:'round',diameter:32},weapons:[]}]}];}
for(const owner of [1,2] as const)for(const active of [1,2] as const){
 test('native required Hypnotic Gaze actual owner '+owner+' active '+active+' no visibility/decline; late/far/dead not offered',()=>{
  const enemy=owner===1?2:1,id=owner+'-0-0-0',target=enemy+'-0',a=mark(id,target);
  let s=applyAction(P.initial,[],owner,{type:'setRoster',roster:roster('Broodlord','Hypnotic Gaze')}).state;
  s=applyAction(s,[],enemy,{type:'setRoster',roster:roster('Target')}).state;
  s={...s,firstPlayer:active,active,phase:4,phaseOpening:'1:'+active+':4',pending:null,layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},
    models:s.models!.map(m=>({...m,position:{x:m.owner===owner?20:22.5,y:20}}))};
  const option=P.timedEnemyMarkOptions(s,owner,id).find(x=>x.rule.rule==='Hypnotic Gaze')!;assert.ok(option?.targets.has(target));
  assert.deepEqual(decisionOwners(s),[owner]);assert.deepEqual(candidates(s,enemy),[]);
  let probes=0;const tiny=generateCandidates(observePlayer(s,owner),owner,{clock:()=>0,maxEngineProbes:1,onEngineProbe:()=>probes++});
  assert.deepEqual(tiny.map(c=>c.action),[a]);assert.equal(probes,1);
  assert.throws(()=>applyAction(s,[],enemy,a));assert.throws(()=>applyAction(s,[],owner,{...a,target:undefined}));assert.throws(()=>applyAction(s,[],owner,{...a,visible:true}));
  const n=applyAction(s,[],owner,a).state;assert.equal(n.timedEnemyMarks?.[option.key]?.target,target);
  assert.throws(()=>applyAction(n,[],owner,a));assert.ok(!candidates(n,owner).some(c=>c.action.type==='markForTimedEffect'));
  for(const invalid of [{...s,phaseOpening:undefined},{...s,models:s.models!.map(m=>m.owner===enemy?{...m,position:{x:40,y:20}}:m)},{...s,models:s.models!.map(m=>m.id===id?{...m,wounds:0}:m)}]){
   assert.ok(!P.timedEnemyMarkOptions(invalid,owner,id).some(o=>o.rule.rule==='Hypnotic Gaze'));
   assert.ok(!candidates(invalid,owner).some(c=>c.action.type==='markForTimedEffect'));
   assert.throws(()=>applyAction(invalid,[],owner,a));
  }
 });
}
test('shared automatic boundary Hypnotic Gaze only exact nonempty target, no asserted/external/sacrifice/override choice',async()=>{
 const a=mark('2-0-1-0','1-3'),sim=new PracticeSimulator({rulesVersion:'test',layouts:[]});
 assert.ok(isPracticeAction(a));assert.ok(automatedActionAllowed(a));
 await assert.rejects(sim.dispatch(2,a),e=>e instanceof Error&&!e.message.includes('Administrative/external action prohibited'));
 for(const bad of [{...a,target:undefined},{...a,target:''},{...a,id:''},{...a,visible:true},{...a,sacrifice:'2-0-1-0'},{...a,external:true},{...a,override:'manual'},{...a,rule:'Herald of Ynnead'},{...a,rule:'Paroxysm'}]){
  assert.equal(isPracticeAction(bad as Action),false);assert.equal(automatedActionAllowed(bad as Action),false);
  if(!('override'in bad))await assert.rejects(sim.dispatch(2,bad as Action)); // schema-safe recognized extras also blocked before referee
 }
 // Existing optional Virulent and Paroxysm shapes unchanged.
 assert.ok(automatedActionAllowed({type:'markForTimedEffect',id:'1-0-0-0',rule:'Paroxysm'}));
 assert.ok(automatedActionAllowed({...a,rule:'Virulent Blessing'}));
});
