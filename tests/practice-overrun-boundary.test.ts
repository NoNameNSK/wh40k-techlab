import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import * as P from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {decisionOwners,generateCandidates,legalActions} from '../apps/server/practice/candidates.ts';
import {choosePracticeAction} from '../apps/server/practice/policy.ts';

const fixture=JSON.parse(await readFile(new URL('./fixtures/practice-overrun-boundary-real.json',import.meta.url),'utf8')) as {steps:number;seat:P.Seat;round:number;phase:number;snapshot:P.Snapshot};
const get=()=>structuredClone(fixture.snapshot);
const opts=(s:P.Snapshot)=>({layouts:s.layout?[s.layout]:[],missionPack:s.missions?.pack,seed:0x50524143});
const find=(s:P.Snapshot,id:string)=>s.models!.find(m=>m.id===id)!;
const actionType=(c:{action:P.Command['action']})=>c.action.type==='reformUnit'&&c.action.fightMove==='overrun';
function apply(s:P.Snapshot,a:P.Command['action']){
  return withEvaluationSeed(0x50524143,()=>applyAction(s,[],2,a,opts(s).layouts,opts(s).missionPack).state);
}
test('real masked checkpoint: mandatory 3-inch Overrun reaches a target 4.9903 inches away within one probe',async()=>{
  const s=get(),before=structuredClone(s),attacker=find(s,'2-0-0-0'),target=find(s,'1-2-0-0');
  assert.equal(fixture.steps,189);assert.equal(s.round,3);assert.equal(s.phase,4);assert.deepEqual(decisionOwners(s,opts(s)),[2]);
  assert.ok(P.baseDistance(attacker,target)>4.99&&P.baseDistance(attacker,target)<5);
  assert.equal(P.canPassFight(s,2),false);assert.equal(P.canOverrunFight(s,'2-0',2),true);
  assert.deepEqual(generateCandidates(s,1,opts(s)),[]);
  let probes=0;
  const moves=generateCandidates(s,2,{...opts(s),maxEngineProbes:1,onEngineProbe:()=>probes++});
  assert.equal(probes,1);assert.deepEqual(s,before);
  const candidate=moves.find(actionType);assert.ok(candidate&&candidate.action.type==='reformUnit');
  assert.equal(candidate.action.id,'2-0-0-0');
  assert.deepEqual(candidate.action.pileInTargets,['1-2']);
  assert.equal(candidate.action.override,undefined);
  const next=apply(s,candidate.action),moved=find(next,attacker.id);
  assert.ok(P.routeLength(attacker.position!,[moved.position!])<=3+1e-7);
  assert.ok(P.baseDistance(moved,target)<=2+1e-7);
  assert.ok(next.fightMovement?.overrun?.includes('2-0'));
  assert.equal(next.fightActivation?.unit,'2-0');
  const decision=await choosePracticeAction(s,2,{...opts(s),budgetMs:600,maxSimulations:256,style:'missions',plannerSeed:0x50524143});
  assert.ok(decision&&decision.action.type==='reformUnit'&&decision.action.fightMove==='overrun');assert.equal(decision.fallback,false);
  // The rules have not been relaxed to pass, short movement or teleport.
  const p=attacker.position!;
  assert.deepEqual(legalActions(s,2,[{type:'passFight'},{type:'request'},
    {type:'reformUnit',id:attacker.id,moves:[{id:attacker.id,position:{x:p.x,y:p.y+2.9},angle:0}],fightMove:'overrun',pileInTargets:['1-2']},
    {type:'reformUnit',id:attacker.id,moves:[{id:attacker.id,position:{x:p.x,y:p.y+3.2},angle:0}],fightMove:'overrun',pileInTargets:['1-2']}],opts(s)),[]);
});

test('positive perturbed heading still reaches exact 2-inch engagement without hardcoded coordinates',()=>{
  const s=get(),a=find(s,'2-0-0-0'),e=find(s,'1-2-0-0');
  s.layout={...s.layout!,terrain:[]};
  const distance= (a.diameter+e.diameter)/2/25.4+4.9903;
  a.position={x:20,y:20};e.position={x:20+distance*Math.cos(.41),y:20+distance*Math.sin(.41)};
  const others=s.models!.filter(m=>m.position&&m.wounds>0&&m.id!==a.id&&m.id!==e.id);
  for(const [i,m] of others.entries())m.position={x:10+i*5,y:36};
  assert.ok(P.baseDistance(a,e)>4.99&&P.baseDistance(a,e)<5);assert.equal(P.canPassFight(s,2),false);
  const c=generateCandidates(s,2,{...opts(s),maxEngineProbes:8}).find(actionType);
  assert.ok(c&&c.action.type==='reformUnit');const next=apply(s,c.action);
  const moved=find(next,a.id);
  assert.ok(P.routeLength(a.position,[moved.position!])<=3+1e-7);
  assert.ok(P.baseDistance(moved,e)<=2+1e-7);
});

test('negative controls: out-of-range pass is legal, blocked engagement never becomes a manual/illegal move',()=>{
  const far=get(),target=find(far,'1-2-0-0');
  target.position={x:target.position!.x,y:target.position!.y+1};
  assert.equal(P.canPassFight(far,2),true);
  const pass=generateCandidates(far,2,{...opts(far),maxEngineProbes:32}).find(c=>c.action.type==='passFight');
  assert.ok(pass);assert.doesNotThrow(()=>apply(far,pass.action));
  const blocked=get(),blocker=find(blocked,'2-1-0-0');
  blocker.position={x:27.45,y:22.44}; // occupy the narrow engagement lens
  assert.equal(P.canPassFight(blocked,2),false);
  assert.equal(P.overlapsAt(blocker,blocker.position,blocker.angle??0,blocked.models!),undefined);
  const candidates=generateCandidates(blocked,2,{...opts(blocked),maxEngineProbes:32});
  assert.deepEqual(candidates,[]); // engine still owns the impossibility
});
