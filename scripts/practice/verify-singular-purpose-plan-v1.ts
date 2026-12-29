/** Exact disclosed full-size diagnostic prefix only (first41 commands).
 * Real source no-change, explicit counterfactual plan/geometry controls.
 * Never reads later game outcomes or activates policy. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import * as P from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
import {buildTurnPlan} from '../../apps/server/practice/strategy.ts';
import {generateCandidates} from '../../apps/server/practice/candidates.ts';
import {evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';
import {evaluatePurposeTiesAgainstPlan,recommendSingularPurpose} from './singular-purpose-plan-v1.ts';
const dir='.practice-artifacts/fullsize-transfer-v1/baseline-game-resume-v3',out='.practice-artifacts/singular-purpose-plan-v1',
 read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const sourcePlan=await read(dir+'/plan.json'),raw=await read(dir+'/checkpoint.json'),
 // Only the actual pregame and three initial mandatory purpose commands.
 tape={...raw.tape,entries:raw.tape.entries.slice(0,41)};
const base=await loadPracticeScenario(),layouts=base.layouts.filter(l=>l.id===sourcePlan.layout),config={...base.config,layouts},
 cfg={layouts,missionPack:base.missionPack,plannerSeed:sourcePlan.plannerSeed,style:'balanced' as const},sim=new PracticeSimulator(config,tape.initial);
const actual:any[]=[];let first:any;
for(const [i,e] of tape.entries.entries()){
 if(i>=38){
  const obs=sim.observe(1),plan=buildTurnPlan(obs,1,undefined,'balanced','legacy');
  if(i===38)first={obs,plan,prefixSha:contentHash(sim.tape())};
  const options=generateCandidates(obs,1,{...cfg,maxCandidates:80,maxEngineProbes:192,seed:cfg.plannerSeed})
   .filter((c:any)=>c.validation==='engine'&&c.action.type==='selectSingularPurpose'&&c.action.id===e.action.id)
   .map((c:any)=>({action:c.action,base:evaluatePracticeCandidate(obs,1,c.action,{...cfg,style:'balanced',roleAllocation:'legacy',plan}).heuristic}));
  assert.equal(options.length,12);assert(options.every(c=>c.base===0));
  const r=recommendSingularPurpose(obs,1,options,cfg),hidden=structuredClone(obs) as any;
  hidden.rosterSources={fake:'hidden'};if(hidden.missions)hidden.missions.privateChoices={...hidden.missions.privateChoices,2:{fake:'hidden'}};
  assert.deepEqual(recommendSingularPurpose(hidden,1,options,cfg),r);
  assert.equal(r.changed,false);assert.deepEqual(r.baseline,e.action);assert.deepEqual(r.proposed,e.action);assert.equal(r.existing.length,i-38);
  assert(r.intents.every(n=>n.confidence==='unknown'&&n.purpose&&'target' in n.purpose&&n.purpose.target==='2-0'));
  actual.push({prefixCommands:i,prefixSha:contentHash(sim.tape()),sourceMaskSha:contentHash(obs),recorded:e.action,
   primary:plan.primary,objectives:plan.objectives,assignments:plan.assignments,recordedAndProposedSame:true,allLegalOptions:options,result:r,hiddenInvariant:true});
  assert.equal(contentHash(obs),r.sourceMaskSha);
 }
 const ev=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
 if(contentHash(ev.after)!==e.digest||canonicalJson(ev.vp)!==canonicalJson(e.vp))throw Error('exact source prefix mismatch '+(i+1));
}
assert(first);assert.equal(actual.length,3);
const obs=first.obs,plan=first.plan,ids=['1-7-0-0','1-8-0-0','1-9-0-0'];
const options=(mask:any,id:string)=>generateCandidates(mask,1,{...cfg,maxCandidates:80,maxEngineProbes:192,seed:cfg.plannerSeed})
 .filter((c:any)=>c.validation==='engine'&&c.action.type==='selectSingularPurpose'&&c.action.id===id).map((c:any)=>({action:c.action,base:0}));
const modified=structuredClone(plan);
for(const id of ids.slice(1)){
 const a=modified.assignments.find((a:any)=>a.unit===id.split('-').slice(0,2).join('-'));a.task='hold';a.objective=3;a.targetUnit=undefined;a.target=modified.objectives.find((g:any)=>g.objective===3).point;
}
const mission=ids.slice(1).map(id=>evaluatePurposeTiesAgainstPlan(obs,1,modified,options(obs,id),cfg));
for(const r of mission){
 assert(r.changed&&r.proposed?.purpose&&'objective' in r.proposed.purpose&&r.proposed.purpose.objective===3);
 const next=withEvaluationSeed(cfg.plannerSeed,()=>applyAction(structuredClone(obs),[],1,r.proposed!,layouts,cfg.missionPack).state),
  m=next.models!.find(m=>m.id===r.proposed!.id)!;
 assert(P.singularPurposeObjectiveActive(next,m));
 assert.equal(P.objectiveControlForState(next)[3].controller,1);
 assert.equal(P.objectiveControlForState(next)[3].oc[1]-P.objectiveControlForState(obs)[3].oc[1],10);
}
// Same actual source: alternative attack target remains legal but unsupported;
// a genuine hypothetical home holder can choose home purpose, no spread.
const unsupported=evaluatePurposeTiesAgainstPlan(obs,1,modified,options(obs,ids[0]),cfg);assert.equal(unsupported.changed,false);
const nonTie=options(obs,ids[1]);nonTie.find(a=>'objective' in a.action.purpose&&a.action.purpose.objective===0)!.base=1;
assert.equal(evaluatePurposeTiesAgainstPlan(obs,1,modified,nonTie,cfg).changed,false);
// Counterfactual geometry control on a clone only, NOT an actual source
// movement claim. Find known in-range/LOS or protocol charge target geometry
// for both Emissaries against the same real public enemy unit identity.
let shared:any=null;
const enemy=obs.models.find((m:any)=>m.owner===2&&m.id.startsWith('2-0-'));
outer:for(let x=12;x<=26;x+=2)for(let y=3;y<=20;y+=2){
 const m=structuredClone(obs);m.models.find((q:any)=>q.id===enemy.id).position={x,y};
 const rs=ids.slice(1).map(id=>evaluatePurposeTiesAgainstPlan(m,1,plan,options(m,id),cfg));
 if(rs.every(r=>r.changed&&r.proposed?.purpose&&'target' in r.proposed.purpose&&r.proposed.purpose.target==='2-0')){
  shared={syntheticGeometry:true,targetUnit:'2-0',syntheticPosition:{x,y},results:rs};break outer;
 }
}
assert(shared,'synthetic shared target witness unavailable');
const report={version:'singular-purpose-plan-v1-source-diagnostic',sourcePlanFileSha:await sha(dir+'/plan.json'),sourceCheckpointFileSha:await sha(dir+'/checkpoint.json'),exactPrefixCommands:tape.entries.length,
 prefixTapeSha:contentHash(tape),actual,controls:{counterfactualHolderPlanOnExactSourceMask:mission,unsupportedAttackRetainsBaseline:unsupported,nonTieBasePreserved:true,sharedTargetSyntheticGeometry:shared},
 actualNoOverride:true,sourceRuntimeChanged:false,noFutureOutcomes:true,noFit:true};
await mkdir(out,{recursive:true});await writeFile(out+'/report.json',canonicalJson(report)+'\n',{flag:'wx'});
console.log(JSON.stringify({exactPrefixCommands:41,actualChoices:actual.map(r=>r.recorded),actualNoOverride:true,legalOptions:36,
 hiddenControls:3,counterfactualConcentratedHolderChoices:mission.map(r=>r.proposed),syntheticSharedTargetChoices:shared.results.map((r:any)=>r.proposed)}));
