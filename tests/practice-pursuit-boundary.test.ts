import assert from 'node:assert/strict';
import{test}from'node:test';
import{readFile}from'node:fs/promises';
import * as P from '@techlab/protocol';
import{generateCandidates,decisionOwners,legalActions}from'../apps/server/practice/candidates.ts';
import{choosePracticeAction}from'../apps/server/practice/policy.ts';
import{applyAction}from'../apps/server/match.ts';
import{withEvaluationSeed}from'../apps/server/match-random.ts';
const f=JSON.parse(await readFile(new URL('./fixtures/practice-pursuit-boundary-real.json',import.meta.url),'utf8')) as {steps:number;seat:P.Seat;plannerSeed:number;style:'defensive';snapshot:P.Snapshot};
const state=()=>structuredClone(f.snapshot);
const ctx=(s:P.Snapshot)=>({layouts:s.layout?[s.layout]:[],missionPack:s.missions?.pack,seed:f.plannerSeed});
const find=(s:P.Snapshot,id:string)=>s.models!.find(m=>m.id===id)!;
const apply=(s:P.Snapshot,a:P.Command['action'])=>withEvaluationSeed(f.plannerSeed,()=>applyAction(s,[],1,a,ctx(s).layouts,ctx(s).missionPack).state);
test('real paid Blood-fuelled Cruelty: legal skip on first probe and closest legal short pursuit on second',async()=>{
  const s=state(),a=find(s,'1-2-0-0'),e=find(s,'2-2-0-0'),before=structuredClone(s);
  assert.equal(f.steps,135);assert.equal(s.active,2);assert.equal(s.round,2);assert.equal(s.phase,1);
  assert.deepEqual(decisionOwners(s,ctx(s)),[1]);assert.equal(s.proximityMove?.options[0].rule,'Blood-fuelled Cruelty');assert.equal(s.proximityMove?.options[0].limit,8);
  assert.ok(P.baseDistance(a,e)>2.1&&P.baseDistance(a,e)<2.2);
  let probes=0;
  const minimal=generateCandidates(s,1,{...ctx(s),maxEngineProbes:1,onEngineProbe:()=>probes++});
  assert.equal(probes,1);assert.deepEqual(minimal.map(c=>c.action),[{type:'skipProximityMove',unit:'1-2'}]);
  assert.equal(apply(s,minimal[0].action).proximityMove,undefined);
  probes=0;const two=generateCandidates(s,1,{...ctx(s),maxEngineProbes:2,onEngineProbe:()=>probes++});
  assert.equal(probes,2);assert.deepEqual(s,before);
  const finish=two.find(c=>c.action.type==='finishProximityMove')?.action;
  assert.ok(finish&&finish.type==='finishProximityMove');
  const after=apply(s,finish),moved=find(after,a.id);
  assert.equal(after.proximityMove,undefined);assert.ok(P.routeLength(a.position!,[moved.position!])<.13);
  assert.ok(P.baseDistance(moved,e)>2&&P.baseDistance(moved,e)<2.01);
  assert.ok(!P.inMeleeRange(moved,after.models!.filter(m=>m.owner!==1&&m.position&&m.wounds>0)));
  assert.equal(after.scores?.[1].cp,s.scores?.[1].cp); // tax already paid
  const d=await choosePracticeAction(s,1,{layouts:ctx(s).layouts,missionPack:ctx(s).missionPack,budgetMs:600,maxSimulations:256,plannerSeed:f.plannerSeed,style:f.style,roleAllocation:'legacy'});
  assert.ok(d);assert.equal(d.action.type,'finishProximityMove');assert.equal(d.fallback,false);assert.equal(d.simulations,2);
});
test('pursuit boundary works after translating the geometry; not hardcoded to the replay coordinates',()=>{
  const s=state(),a=find(s,'1-2-0-0'),e=find(s,'2-2-0-0');
  const dx=20-a.position!.x,dy=20-a.position!.y;
  a.position={x:a.position!.x+dx,y:a.position!.y+dy};
  e.position={x:e.position!.x+dx,y:e.position!.y+dy};
  s.layout={...s.layout!,terrain:[]};
  for(const [i,m] of s.models!.filter(m=>m.position&&m.wounds>0&&m.id!==a.id&&m.id!==e.id).entries())m.position={x:5+i*5,y:38};
  let probes=0;const candidates=generateCandidates(s,1,{...ctx(s),maxEngineProbes:2,onEngineProbe:()=>probes++});
  assert.equal(probes,2);
  const move=candidates.find(x=>x.action.type==='finishProximityMove');
  assert.ok(move);const after=apply(s,move.action),moved=find(after,a.id);
  assert.ok(P.baseDistance(moved,e)>2&&P.baseDistance(moved,e)<2.01);
  assert.equal(after.proximityMove,undefined);
});
test('negative controls: wrong owner, repeated purchase, stopping short or entering Engagement Range stay illegal',()=>{
  const s=state(),a=find(s,'1-2-0-0'),e=find(s,'2-2-0-0');
  assert.deepEqual(generateCandidates(s,2,ctx(s)),[]);
  assert.deepEqual(legalActions(s,1,[{type:'acceptProximityMove',unit:'1-2'},
    {type:'finishProximityMove',unit:'1-2',moves:[{id:a.id,position:a.position!,angle:a.angle??0}]},
    {type:'finishProximityMove',unit:'1-2',moves:[{id:a.id,position:e.position!,angle:a.angle??0}]}],ctx(s)),[]);
  // Deadline/engine cap never forces a speculative geometry claim: skip
  // already validated first, even if optional processing is cut short.
  const pass=generateCandidates(s,1,{...ctx(s),maxEngineProbes:1})[0];
  assert.ok(pass);assert.equal(pass.action.type,'skipProximityMove');
  assert.ok(!('override' in pass.action));
});
