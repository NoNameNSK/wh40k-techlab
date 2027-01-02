/** Disclosed-only future source selector for the fictional tabletop game.
 * Source-only, no labels, runtime scoring change, or outcome-conditioned
 * family substitution. Caller supplies fresh preassigned parent window.
 * This standalone module never opens tapes or output directories. */
import * as P from '@techlab/protocol';
import type {Command,Snapshot,Seat,Layout,MissionPack} from '@techlab/protocol';
import {buildTurnPlan,buildSoftCombatIntents,type StrategyStyle,type TurnPlan,type SoftCombatTarget} from '../../apps/server/practice/strategy.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {generateCandidates,decisionOwners,isPracticeAction} from '../../apps/server/practice/candidates.ts';
import {evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';
import {canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
import {targetEndpointFeatures} from './target-aware-endpoint-features-v1.ts';

type Action=Command['action'];
type Reform=Extract<Action,{type:'reformUnit'}>;
type Model=NonNullable<Snapshot['models']>[number];
export type ContrastFamily='attack-staging'|'mission-staging';
export type ContrastOptions={family:ContrastFamily;style:StrategyStyle;plannerSeed:number;layouts:Layout[];missionPack:MissionPack};
const key=(s:string)=>s.split('-').slice(0,2).join('-');
const other=(s:Seat):Seat=>s===1?2:1;
const alive=(s:Snapshot)=>s.models?.filter(m=>m.wounds>0&&m.position)??[];
const members=(s:Snapshot,seat:Seat,id:string)=>alive(s).filter(m=>m.owner===seat&&key(m.id)===id);
const dist=(x:{x:number;y:number;z?:number},y:{x:number;y:number;z?:number})=>Math.hypot(x.x-y.x,x.y-y.y,(x.z??0)-(y.z??0));
const clip=(n:number)=>Math.max(-1,Math.min(1,n));
/** A current observable geometric lane only; no declaration or damage
 * inference. Known unit-wide current movement/action restrictions preserved.
 * Phase-specific future permissions remain unknown. */
export function observedTargetLane(s:Snapshot,seat:Seat,sourceUnit:string,h:SoftCombatTarget){
 const ms=members(s,seat,sourceUnit),source=ms.find(m=>m.id===h.sourceModel),target=members(s,other(seat),h.targetUnit).find(m=>m.id===h.targetModel);
 if(!source||!target)return {known:false,lane:false,kind:h.kind,reason:'missing public living source/target'};
 const w=P.boardModelProfile(s,source)?.weapons?.[h.weapon];
 if(!w?.count||w.range!==h.printedRange)return {known:false,lane:false,kind:h.kind,reason:'printed equipped profile unavailable'};
 const engaged=ms.some(m=>P.inMeleeRange(m,alive(s))),retreat=P.fallBackFor(s,source.id),advance=P.advanceFor(s,source.id);
 if(h.kind==='ranged'){
  if(w.range===null||!P.supportsAutomaticShooting(w))return {known:false,lane:false,kind:h.kind,reason:'wrong equipped profile mode'};
  const blocked=engaged||P.timedShootingBan(s,source.id)||P.weaponTargetIssue(w,[target])||
   P.unitStartedAction(s,source.id)&&!P.unitActionPermissions(s,source.id).shooting||
   retreat&&!P.canShootAfterRetreat(s,source)||
   advance&&!P.canShootAfterRetreat(s,source)&&!P.unitRangedAssault(s,source)&&!P.hasKeyword(w.keywords,'ASSAULT');
  const range=P.baseDistance(source,target)<=w.range+1e-7,los=P.visibleToShooter(s,source,target);
  return {known:true,lane:!blocked&&range&&los,kind:h.kind,range,los,knownBlocked:!!blocked,reason:'current printed range/engine LOS plus known permissions; not declaration'};
 }
 if(w.range!==null||!P.supportsAutomaticMelee(w))return {known:false,lane:false,kind:h.kind,reason:'wrong equipped profile mode'};
 const blocked=engaged||!!retreat||P.unitStartedAction(s,source.id)||P.transportDisembarkBlocksCharge(s,source.id)||
   !!advance&&!P.canChargeAfterAdvance(s,seat,ms,true);
 return {known:true,lane:!blocked&&P.eligibleChargeTargets(s,seat,ms,12).has(h.targetUnit),kind:h.kind,knownBlocked:!!blocked,
  reason:'current eligible charge-target geometry; not declaration or legal rolled path'};
}
function objective(s:Snapshot,seat:Seat,sourceUnit:string,index:number){
 const c=P.objectiveControlForState(s)[index],living=new Set(members(s,seat,sourceUnit).map(m=>m.id)),friendly=new Set(alive(s).filter(m=>m.owner===seat).map(m=>m.id));
 const controller=c?.controller??null,ours=controller===seat,contributing=!!c?.contributing?.some(id=>living.has(id)),
  friendlyContributing=!!c?.contributing?.some(id=>friendly.has(id)),oc=c?.oc?.[seat]??0,enemyOC=c?.oc?.[other(seat)]??0;
 const edge=Math.max(0,(oc-enemyOC)/Math.max(1,oc+enemyOC));
 return {index,controller,ours,contributing,friendlyContributing,oc,enemyOC,
  safety:ours?.5+.25*Number(friendlyContributing)+.25*edge:0,
  assignment:.5*Number(ours)+.5*Number(ours&&contributing)};
}
export function missionObservation(s:Snapshot,seat:Seat,sourceUnit:string,plan:TurnPlan){
 const task=plan.assignments.find(a=>a.unit===sourceUnit);
 const selected=task?.objective!==undefined&&['hold','capture','deny','mission'].includes(task.task)?task.objective:undefined;
 const weighted=plan.objectives.map(g=>{
  const o=objective(s,seat,sourceUnit,g.objective);
  const essential=g.territory==='home'||plan.assignments.some(a=>a.objective===g.objective&&a.coverageEssential);
  return {...o,priority:Math.max(0,g.priority)*(essential?2:1),essential};
 });
 const den=weighted.reduce((n,o)=>n+o.priority,0);
 return {task:task?.task??null,assignedObjective:selected??null,
  assignment:selected===undefined?0:objective(s,seat,sourceUnit,selected).assignment,
  coverage:den?weighted.reduce((n,o)=>n+o.priority*o.safety,0)/den:0,
  assigned:selected===undefined?null:objective(s,seat,sourceUnit,selected),
  weighted};
}
function objectiveContrast(a:ReturnType<typeof missionObservation>,b:ReturnType<typeof missionObservation>){
 if(a.assignedObjective===null||a.assignedObjective!==b.assignedObjective)return false;
 const x=a.assigned!,y=b.assigned!;
 // Assigned objective or essential holder/contribution must differ; global
 // geometric progress alone and changes only on unassigned remotes fail.
 const direct=x.controller!==y.controller||x.contributing!==y.contributing||x.friendlyContributing!==y.friendlyContributing||
   x.oc!==y.oc||x.enemyOC!==y.enemyOC||
   a.weighted.some(o=>o.essential&&b.weighted.some(q=>q.index===o.index&&(o.controller!==q.controller||o.friendlyContributing!==q.friendlyContributing||o.contributing!==q.contributing)));
 return direct&&(Math.abs(a.coverage-b.coverage)>1e-12||Math.abs(a.assignment-b.assignment)>1e-12);
}
function targetIsMissionRelevant(s:Snapshot,seat:Seat,h:SoftCombatTarget,plan:TurnPlan){
 const ids=new Set(members(s,other(seat),h.targetUnit).map(m=>m.id)),c=P.objectiveControlForState(s);
 return plan.objectives.some(o=>o.priority>0&&c[o.objective]?.controller===other(seat)&&c[o.objective]?.contributing?.some(id=>ids.has(id)));
}
function attackRoleAllowed(s:Snapshot,seat:Seat,sourceUnit:string,h:SoftCombatTarget,plan:TurnPlan,a:ReturnType<typeof missionObservation>,b:ReturnType<typeof missionObservation>){
 const task=plan.assignments.find(x=>x.unit===sourceUnit);
 if(task&&['engage','fire-support'].includes(task.task)&&task.targetUnit===h.targetUnit)return true;
 // A mission unit may see a mission-critical target only if neither of
 // the exact competing positions abandons its existing essential holding.
 const m=missionObservation(s,seat,sourceUnit,plan);
 const retained=m.weighted.filter(x=>x.essential&&x.ours&&x.contributing).every(x=>
   [a,b].every(q=>q.weighted.some(y=>y.index===x.index&&y.ours&&y.friendlyContributing)));
 return retained&&targetIsMissionRelevant(s,seat,h,plan);
}
function normalMovement(obs:Snapshot,seat:Seat,a:Action):a is Reform{
 return a.type==='reformUnit'&&!a.fightMove&&obs.firstPlayer!==undefined&&!obs.preBattle&&!obs.pending&&obs.phase===1&&obs.active===seat&&
  !P.advanceFor(obs,key(a.id))&&!P.fallBackFor(obs,key(a.id))&&a.moves.length>0;
}
function preview(obs:Snapshot,seat:Seat,a:Reform,o:ContrastOptions){
 if(!decisionOwners(obs,o).includes(seat)||!isPracticeAction(a))throw Error('decision not owned/legal practice action');
 return withEvaluationSeed(o.plannerSeed,()=>applyAction(structuredClone(obs),[],seat,P.command.shape.action.parse(a),o.layouts,o.missionPack).state);
}
function separation(a:Reform,b:Reform){
 const x=a.moves.find(m=>m.id===a.id)?.position,y=b.moves.find(m=>m.id===a.id)?.position;
 return x&&y?dist(x,y):0;
}
/** Evaluate two supplied exact legal normal reform endpoints, without label or
 * selector ranking. This is also a fixture/test interface. */
export async function compareObservableEndpoints(input:Snapshot,seat:Seat,actual:Reform,alternative:Reform,o:ContrastOptions,h?:SoftCombatTarget){
 const obs=observePlayer(input,seat),sourceHash=contentHash(obs),sourceUnit=key(actual.id),plan=buildTurnPlan(obs,seat,undefined,o.style,'legacy');
 if(!normalMovement(obs,seat,actual)||!normalMovement(obs,seat,alternative)||actual.id!==alternative.id||sourceUnit!==key(alternative.id)||separation(actual,alternative)<1-1e-7||
 contentHash(actual)===contentHash(alternative))return {eligible:false,reason:'not distinct same-unit ordinary normal reform'};
 let beforeA:Snapshot,beforeB:Snapshot;
 try{beforeA=preview(obs,seat,actual,o);beforeB=preview(obs,seat,alternative,o);}catch(e){return {eligible:false,reason:'exact current legal preview rejected'};}
 const a=observePlayer(beforeA,seat),b=observePlayer(beforeB,seat),ma=missionObservation(a,seat,sourceUnit,plan),mb=missionObservation(b,seat,sourceUnit,plan);
 let attack:any=null,priorFeatureContrast:number[]|null=null;
 if(o.family==='attack-staging'){
  if(!h)return {eligible:false,reason:'no fixed public target intent'};
  const la=observedTargetLane(a,seat,sourceUnit,h),lb=observedTargetLane(b,seat,sourceUnit,h);
  attack={target:h,actual:la,alternative:lb,currentObservableContrast:la.known&&lb.known&&la.lane!==lb.lane};
  if(!attack.currentObservableContrast||!attackRoleAllowed(obs,seat,sourceUnit,h,plan,ma,mb))
   return {eligible:false,reason:'no observable target-lane contrast or role-compatible target',attack};
  // Preserve the previous strict feature contrast rather than relying on
  // new distance tags or broad enemy proximity. C may be unknown.
  const va=await targetEndpointFeatures(obs,a,seat,plan,sourceUnit,h,o),vb=await targetEndpointFeatures(obs,b,seat,plan,sourceUnit,h,o);
  priorFeatureContrast=vb.features.map((v,i)=>clip(v-va.features[i]));
  if(!priorFeatureContrast.slice(0,2).some(v=>Math.abs(v)>1e-12))return {eligible:false,reason:'no relevant certified attack feature contrast',attack,priorFeatureContrast};
 }else{
  if(!objectiveContrast(ma,mb))return {eligible:false,reason:'no actual assigned/essential objective OC/contribution/control feature contrast',mission:{actual:ma,alternative:mb}};
 }
 const old=evaluatePracticeCandidate(obs,seat,actual,{...o,roleAllocation:'legacy',plan}),alt=evaluatePracticeCandidate(obs,seat,alternative,{...o,roleAllocation:'legacy',plan});
 if(contentHash(old.next)!==contentHash(beforeA)||contentHash(alt.next)!==contentHash(beforeB)||contentHash(obs)!==sourceHash||
 !Number.isFinite(old.heuristic)||!Number.isFinite(alt.heuristic))throw Error('same mask/current precursor mismatch');
 return {eligible:true,sourceMaskSha:sourceHash,plan,sourceUnit,actual,alternative,actualActionId:contentHash(actual),alternativeActionId:contentHash(alternative),
  actualPreviewMaskSha:contentHash(a),alternatePreviewMaskSha:contentHash(b),separation:separation(actual,alternative),
  attack,mission:{actual:ma,alternative:mb,contrast:[mb.coverage-ma.coverage,mb.assignment-ma.assignment]},priorFeatureContrast,
  actualHeuristic:old.heuristic,alternativeHeuristic:alt.heuristic,noOutcomes:true};
}
/** One predeclared source window. Caller enumerates first12 owned actual
 * normal reforms in order and stops at first eligible window, retains
 * family failures. Budget caps fixed offline; no wall-time outcome filter.
 * Only candidates present in the production count/probe envelope qualify. */
export async function selectObservableEndpointWindow(input:Snapshot,seat:Seat,actual:Action,o:ContrastOptions){
 const obs=observePlayer(input,seat),plan=buildTurnPlan(obs,seat,undefined,o.style,'legacy');
 if(!normalMovement(obs,seat,actual))return {eligible:false,reason:'not ordinary owned movement'};
 let intents:ReturnType<typeof buildSoftCombatIntents>|undefined;
 const generated=generateCandidates(obs,seat,{...o,seed:o.plannerSeed,expanded:false,maxCandidates:24,maxEngineProbes:230,
  combatIntents:(stopped)=>intents??=buildSoftCombatIntents(obs,seat,plan,stopped)});
 if(!generated.some(c=>contentHash(c.action)===contentHash(actual)&&c.validation==='engine'))
  return {eligible:false,reason:'recorded endpoint absent under production count/probe bound'};
 const unitId=key(actual.id),hints=intents?.find(x=>x.unit===unitId)?.targets??[];
 const candidates=generated.filter(c=>c.validation==='engine'&&c.action.type==='reformUnit'&&c.action.id===actual.id&&key(c.action.id)===unitId&&contentHash(c.action)!==contentHash(actual));
 const eligible:any[]=[],rejected:Record<string,number>={};
 for(const c of candidates){
  const action=c.action as Reform;const hs=o.family==='attack-staging'?hints:[undefined];
  for(const h of hs){
   const r=await compareObservableEndpoints(obs,seat,actual,action,o,h);
   if(r.eligible)eligible.push({...r,generatorReason:c.reason,targetAware:c.reason.startsWith('experimental target-aware ')});
   else rejected[String(r.reason)]=(rejected[String(r.reason)]??0)+1;
  }
 }
 // No outcome/read, no contrast-magnitude ranking. Prefer use of actual
 // opt-in target endpoint; then fixed existing heuristic and SHA tie.
 eligible.sort((a,b)=>Number(b.targetAware)-Number(a.targetAware)||b.alternativeHeuristic-a.alternativeHeuristic||
  a.alternativeActionId.localeCompare(b.alternativeActionId)||contentHash(a.attack??null).localeCompare(contentHash(b.attack??null)));
 return eligible.length?{...eligible[0],consideredCandidates:candidates.length,eligibleCount:eligible.length,rejected}:
  {eligible:false,reason:'no observable contrast in fixed family',consideredCandidates:candidates.length,rejected};
}
