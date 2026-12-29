import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import * as P from '@techlab/protocol';
import type {Snapshot,Seat,Command} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import {choosePracticeAction,evaluatePracticeCandidate} from '../apps/server/practice/policy.ts';
import {generateCandidates,type Candidate} from '../apps/server/practice/candidates.ts';
import {chargeRouteProof,rerankChargeTarget} from '../apps/server/practice/charge-target-ranking.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
const data=JSON.parse(readFileSync(new URL('./fixtures/practice-charge-ranking-train.json',import.meta.url),'utf8')) as {snapshot:Snapshot;seat:Seat;style:'aggressive';sourceVersion:number;prefixCommands:number;prefixSha:string;observationSha:string};
const state=()=>structuredClone(data.snapshot),a={type:'rollCharge' as const,id:'1-1-0-0',targets:['2-0']},b={...a,targets:['2-2']};
const options=(s:Snapshot)=>({style:data.style,layouts:[s.layout!],missionPack:s.missions!.pack,budgetMs:3000,maxSimulations:256,plannerSeed:0x50524143,clock:()=>0});
function context(s:Snapshot,cap=30,stopped=false){
 let probes=0;return {count:()=>probes,ctx:{layouts:[s.layout!],missionPack:s.missions!.pack,seed:0x50524143,
  budget:{remaining:()=>Math.max(0,cap-probes),stopped:()=>stopped,clock:()=>0,deadline:3000,onProbe:()=>probes++}}};
}
const item=(action:Command['action'],score=1.8333333333333335)=>({candidate:{action,reason:'test actual engine candidate',kind:'attack',validation:'engine'} as Candidate,score});
test('real TRAIN v127 same-unit target tie: both routes certified, alternate beats optimistic baseline upper, no future damage claim',async()=>{
 const s=state();assert.equal(contentHash(s),data.observationSha);assert.equal(data.prefixCommands,126);
 assert.equal(s.rosterSources,undefined);assert.equal(s.missions?.privateChoices,undefined);
 const opts=options(s),prior=await choosePracticeAction(s,data.seat,opts),proposed=await choosePracticeAction(s,data.seat,{...opts,chargeTargetRanking:'target-specific-v1'});
 assert.ok(prior&&proposed);assert.deepEqual(prior.action,a);assert.deepEqual(proposed.action,b);
 assert.equal(prior.heuristic,proposed.heuristic);
 const audited=await choosePracticeAction(s,1,{...opts,chargeTargetRanking:'target-specific-v1',auditChargeChoices:true});
 assert.ok(audited?.chargeChoiceAudit);assert.deepEqual(audited.chargeChoiceAudit.baseline,a);assert.ok(audited.chargeChoiceAudit.legalTargets.some(x=>contentHash(x.action)===contentHash(b)));
 assert.deepEqual({...audited,chargeChoiceAudit:undefined},{...proposed,chargeChoiceAudit:undefined});
 const legacyAudit=await choosePracticeAction(s,1,{...opts,auditChargeChoices:true});assert.ok(legacyAudit?.chargeChoiceAudit);assert.deepEqual(legacyAudit.action,prior.action);assert.deepEqual(legacyAudit.chargeChoiceAudit,audited.chargeChoiceAudit);assert.equal(prior.chargeTargetRankingUsed,undefined);assert.equal(proposed.chargeTargetRankingUsed,'target-specific-v1');
 const p=proposed.chargeRankingTrace!;assert.ok(p.changed);assert.equal(p.baselineProbability,15/36);assert.equal(p.baselineRequiredRoll,8);assert.equal(p.baselineGeometricUpper,26/36);
 const c=context(s),baselineProof=chargeRouteProof(s,1,a,c.ctx);assert.ok(baselineProof);
 assert.equal(baselineProof.requiredRoll,8);assert.equal(baselineProof.probability,15/36);
 assert.ok(P.chargeFor(baselineProof.after,a.id)?.successful&&P.chargeFor(baselineProof.after,a.id)?.moved);
 assert.deepEqual(baselineProof.move,{type:'reformUnit',id:a.id,moves:[{id:a.id,position:{x:23.864,y:22.162},angle:0}]});
 assert.equal(p.baselineDistance,baselineProof.distance);assert.ok(c.count()<=30);
 assert.equal(p.alternateProbability,33/36);assert.equal(p.alternateRequiredRoll,4);assert.ok(p.alternateDistance<4&&p.alternateProbability>p.baselineGeometricUpper+1/9);
 assert.ok(proposed.simulations<=256);assert.equal(proposed.intentResidual,undefined);
 const generated=generateCandidates(s,1,{...opts,maxEngineProbes:230,maxCandidates:24});
 assert.ok(generated.some(c=>contentHash(c.action)===contentHash(a)));assert.ok(generated.some(c=>contentHash(c.action)===contentHash(b)));
 assert.equal(evaluatePracticeCandidate(s,1,a,opts).heuristic,evaluatePracticeCandidate(s,1,b,opts).heuristic);
 const next=withEvaluationSeed(opts.plannerSeed,()=>applyAction(structuredClone(s),[],1,proposed.action,[s.layout!],s.missions!.pack)).state;
 assert.deepEqual(next.models!.map(m=>[m.id,m.wounds,m.position]),s.models!.map(m=>[m.id,m.wounds,m.position]));
 assert.equal(contentHash(s),data.observationSha);
});
test('route witness actual engine legal, range/blocking and missing target fail closed',()=>{
 const s=state(),c=context(s),proof=chargeRouteProof(s,1,b,c.ctx);assert.ok(proof);
 assert.equal(proof.requiredRoll,4);assert.equal(proof.probability,33/36);
 assert.ok(P.chargeFor(proof.after,b.id)?.successful);
 assert.ok(P.objectiveControlForState(proof.after)[0].contributing.includes(b.id));
 assert.equal(contentHash(s),data.observationSha);
 const blocked=state();(blocked.unitActions??={})['1-1']=P.cpTurn(blocked);
 const x=context(blocked);assert.equal(chargeRouteProof(blocked,1,b,x.ctx),undefined);assert.equal(x.count(),0);
 const missing=state();missing.models!.find(m=>m.id==='2-2-0-0')!.wounds=0;
 const y=context(missing);assert.equal(chargeRouteProof(missing,1,b,y.ctx),undefined);assert.equal(y.count(),0);
 const far=state();far.models!.find(m=>m.id==='2-2-0-0')!.position={x:55,y:40};
 const z=context(far);assert.equal(chargeRouteProof(far,1,b,z.ctx),undefined);assert.equal(z.count(),0);
});
test('same-unit ranking neutral on missing assigned target, holder/mission roles, low cap and phase pass',()=>{
 const s=state(),plan=buildTurnPlan(s,1,undefined,data.style,'legacy'),base=item(a),alt=item(b);
 const hold=structuredClone(plan);hold.assignments.find(x=>x.unit==='1-1')!.task='hold';
 const mission=structuredClone(plan);mission.assignments.find(x=>x.unit==='1-1')!.task='mission';
 for(const p of [hold,mission]){const x=context(s);assert.equal(rerankChargeTarget(s,1,base,[base,alt],p,x.ctx).selected,base);assert.equal(x.count(),0);}
 for(const target of ['2-99',undefined,'1-1']){
  const unavailable=structuredClone(plan);unavailable.assignments.find(x=>x.unit==='1-1')!.targetUnit=target;
  const x=context(s);assert.equal(rerankChargeTarget(s,1,base,[base,alt],unavailable,x.ctx).selected,base);assert.equal(x.count(),0);
 }
 const gone=state(),assigned=plan.assignments.find(x=>x.unit==='1-1')!.targetUnit!;
 for(const m of gone.models!)if(m.id.startsWith(assigned+'-'))m.wounds=0;
 const goneCtx=context(gone);assert.equal(rerankChargeTarget(gone,1,base,[base,alt],plan,goneCtx.ctx).selected,base);assert.equal(goneCtx.count(),0);
 const reserved=state();for(const m of reserved.models!)if(m.id.startsWith(assigned+'-'))m.position=null;
 const reservedCtx=context(reserved);assert.equal(rerankChargeTarget(reserved,1,base,[base,alt],plan,reservedCtx.ctx).selected,base);assert.equal(reservedCtx.count(),0);
 const low=context(s,1);assert.equal(rerankChargeTarget(s,1,base,[base,alt],plan,low.ctx).selected,base);assert.equal(low.count(),0);
 const stopped=context(s,30,true);assert.equal(rerankChargeTarget(s,1,base,[base,alt],plan,stopped.ctx).selected,base);assert.equal(stopped.count(),0);
 const pass=item({type:'request'});const x=context(s);assert.equal(rerankChargeTarget(s,1,pass,[pass,base,alt],plan,x.ctx).selected,pass);assert.equal(x.count(),0);
 const same=context(s);assert.equal(rerankChargeTarget(s,1,base,[base],plan,same.ctx).selected,base);assert.equal(same.count(),0);
});
test('opponent sealed choices invariant; tiny budget keeps prior legal action; experimental conflicts rejected',async()=>{
 const s=state(),opts=options(s),masked=state();(masked.missions!.privateChoices??={})[2]={disposition:'secret test',mode:'fixed',fixed:['secret','private']};
 const p=await choosePracticeAction(s,1,{...opts,chargeTargetRanking:'target-specific-v1'});
 const q=await choosePracticeAction(masked,1,{...opts,chargeTargetRanking:'target-specific-v1'});
 assert.deepEqual(p,q);
 const low=await choosePracticeAction(s,1,{...opts,maxSimulations:1});
 const lowOpt=await choosePracticeAction(s,1,{...opts,maxSimulations:1,chargeTargetRanking:'target-specific-v1'});
 assert.ok(low&&lowOpt);assert.deepEqual(lowOpt.action,low.action);assert.equal(lowOpt.simulations,low.simulations);assert.equal(lowOpt.chargeRankingTrace,undefined);
 for(const conflict of [{search:true},{expanded:true},{combatGeneration:'target-aware-v1' as const},{roleAllocation:'role-aware-candidate' as const},{plan:buildTurnPlan(s,1)}])
  await assert.rejects(choosePracticeAction(s,1,{...opts,chargeTargetRanking:'target-specific-v1',...conflict}),/unmodified legacy/);
});
