/** Predeclared fictional tabletop movement features, standalone. No
 * outcome input, hidden opponent fields, future phase injection or damage. */
import * as P from '@techlab/protocol';
import type {Snapshot,Seat,Command,Layout,MissionPack} from '@techlab/protocol';
import type {TurnPlan,SoftCombatTarget} from '../../apps/server/practice/strategy.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {decisionOwners,isPracticeAction} from '../../apps/server/practice/candidates.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed,withExactMatchRandom} from '../../apps/server/match-random.ts';
export const TARGET_FEATURE_NAMES=['attackAccessGain','targetMissionDenialAccessGain','safeThreatExposureGain','missionCoverageSafetyGain','assignedTaskCompatibilityGain'] as const;
type Model=NonNullable<Snapshot['models']>[number];
type Action=Command['action'];
type Config={layouts:Layout[];missionPack:MissionPack;plannerSeed:number};
const key=(s:string)=>s.split('-').slice(0,2).join('-');
const other=(s:Seat):Seat=>s===1?2:1;
const living=(s:Snapshot)=>s.models?.filter(m=>m.position&&m.wounds>0)??[];
const unit=(s:Snapshot,id:string,seat:Seat)=>living(s).filter(m=>m.owner===seat&&key(m.id)===id);
const clip=(x:number)=>Math.max(-1,Math.min(1,x));
const positive=(x:number)=>Math.max(0,Math.min(1,x));
function hasProfile(s:Snapshot,m:Model){return !!P.boardModelProfile(s,m)?.weapons?.some(w=>w.count>0&&(P.supportsAutomaticShooting(w)||P.supportsAutomaticMelee(w)));}
/** Printed equipped range/LOS and conservative currently known permissions.
 * This is geometry evidence, not accepted attack, future roll, or damage. */
function rangedLane(s:Snapshot,source:Model,target:Model,w:NonNullable<NonNullable<ReturnType<typeof P.boardModelProfile>>['weapons']>[number]){
 if(w.range===null||!Number.isFinite(w.range)||!w.count||!P.supportsAutomaticShooting(w)||P.weaponTargetIssue(w,[target])||
 P.timedShootingBan(s,source.id)||P.unitStartedAction(s,source.id)&&!P.unitActionPermissions(s,source.id).shooting||
 P.fallBackFor(s,source.id)&&!P.canShootAfterRetreat(s,source)||
 P.advanceFor(s,source.id)&&!P.canShootAfterRetreat(s,source)&&!P.unitRangedAssault(s,source)&&!P.hasKeyword(w.keywords,'ASSAULT'))return false;
 if(P.inMeleeRange(source,living(s)))return false; // conservative: no shortcut for special permissions
 return P.baseDistance(source,target)<=w.range+1e-7&&P.visibleToShooter(s,source,target);
}
function chargeLane(s:Snapshot,members:Model[],seat:Seat,targetUnit:string){
 return members.length>0&&!P.fallBackFor(s,members[0].id)&&!P.unitStartedAction(s,members[0].id)&&
 !P.transportDisembarkBlocksCharge(s,members[0].id)&&!members.some(m=>P.inMeleeRange(m,living(s)))&&
 (!P.advanceFor(s,members[0].id)||P.canChargeAfterAdvance(s,seat,members,true))&&
 P.eligibleChargeTargets(s,seat,members,12).has(targetUnit);
}
function geometricWitness(s:Snapshot,seat:Seat,sourceUnit:string,h:SoftCombatTarget){
 const source=unit(s,sourceUnit,seat).find(m=>m.id===h.sourceModel),target=unit(s,h.targetUnit,other(seat)).find(m=>m.id===h.targetModel);
 if(!source||!target)return {known:false,witness:false,reason:'source/target not living visible board model'};
 const w=P.boardModelProfile(s,source)?.weapons?.[h.weapon];
 if(!w?.count||w.range!==h.printedRange)return {known:false,witness:false,reason:'equipped profile unavailable/changed'};
 if(h.kind==='ranged')return {known:true,witness:rangedLane(s,source,target,w),reason:'printed range/engine LOS and conservative known permissions'};
 return {known:true,witness:w.range===null&&P.supportsAutomaticMelee(w)&&chargeLane(s,unit(s,sourceUnit,seat),seat,h.targetUnit),reason:'protocol charge-target geometry only'};
}
/** Advance only via actual own deterministic request. Exact empty whole-command
 * random tape rejects any new RNG. Stop on any pending window, other owner,
 * phase reversal/turn change or engine rejection. Never fabricate phase. */
async function declarationWitness(s:Snapshot,seat:Seat,sourceUnit:string,h:SoftCombatTarget,cfg:Config){
 const geometry=geometricWitness(s,seat,sourceUnit,h);
 if(!geometry.witness)return {value:0,reason:geometry.reason,steps:0,known:geometry.known};
 let state=structuredClone(s),steps=0;const phase=h.kind==='ranged'?2:3,round=s.round;
 for(;steps<3&&state.phase<phase;steps++){
  if(state.pending||state.active!==seat||state.round!==round||!decisionOwners(state,cfg).includes(seat))return {value:0,reason:'unresolved public transition/owner',steps,known:false};
  try{
   const next=await withExactMatchRandom([],()=>applyAction(structuredClone(state),[],seat,{type:'request'},cfg.layouts,cfg.missionPack).state);
   if(next.phase<=state.phase||next.active!==seat||next.round!==round||next.pending)return {value:0,reason:'transition not deterministic direct owned phase',steps:steps+1,known:false};
   state=observePlayer(next,seat);
  }catch(e){return {value:0,reason:'deterministic request unavailable',steps,known:false};}
 }
 if(state.phase!==phase||state.pending||state.active!==seat||state.round!==round||!decisionOwners(state,cfg).includes(seat))return {value:0,reason:'actual target phase not reached',steps,known:false};
 if(!geometricWitness(state,seat,sourceUnit,h).witness)return {value:0,reason:'geometry/permissions no longer witnessed',steps,known:true};
 const members=unit(state,sourceUnit,seat);
 let action:Action;
 if(h.kind==='ranged'){
  if(!P.manualShootingShooters(state,seat).some(m=>key(m.id)===sourceUnit))return {value:0,reason:'engine shooter permission unavailable',steps,known:true};
  action={type:'proposeShot',attacker:h.sourceModel,target:h.targetModel,weapon:h.weapon,weaponCount:1};
 }else{
  if(P.declareChargeIssue(state,seat,members)||!P.eligibleChargeTargets(state,seat,members,12).has(h.targetUnit))return {value:0,reason:'protocol charge declaration unavailable',steps,known:true};
  action={type:'rollCharge',id:h.sourceModel,targets:[h.targetUnit]};
 }
 try{
  const parsed=P.command.shape.action.parse(action);
  if(!isPracticeAction(parsed))throw Error('not practice action');
  // Acceptance of a declaration only. Discard result completely; never
  // read dice, hit, damage, charge distance/displacement or future state.
  withEvaluationSeed(cfg.plannerSeed,()=>{applyAction(structuredClone(state),[],seat,parsed,cfg.layouts,cfg.missionPack);});
  return {value:1,reason:'accepted matching declaration in actual deterministic public phase',steps,known:true};
 }catch{return {value:0,reason:'engine matching declaration rejected',steps,known:true};}
}
function nextLane(s:Snapshot,seat:Seat,sourceUnit:string,h:SoftCombatTarget){
 const geom=geometricWitness(s,seat,sourceUnit,h);
 // Existing actual board position or independently legal movement endpoint.
 // No next-turn move or range-plus-M inference. Static board only.
 return {value:Number(s.round<5&&geom.witness),known:geom.known,reason:s.round>=5?'no later own round':geom.reason};
}
function hostileIds(s:Snapshot,seat:Seat){
 return [...new Set(living(s).filter(m=>m.owner!==seat&&hasProfile(s,m)).map(m=>key(m.id)))].sort();
}
function exposure(s:Snapshot,seat:Seat,sourceUnit:string,knownHostiles:string[]){
 const targets=unit(s,sourceUnit,seat);let count=0;const witnessed:string[]=[],unknown:string[]=[];
 for(const id of knownHostiles){
  const hostile=unit(s,id,other(seat));
  if(!hostile.length||!hostile.some(m=>hasProfile(s,m))){unknown.push(id);continue;}
  const ranged=hostile.some(m=>(P.boardModelProfile(s,m)?.weapons??[]).some(w=>targets.some(t=>rangedLane(s,m,t,w))));
  const charge=hostile.some(m=>P.boardModelProfile(s,m)?.weapons?.some(w=>w.count&&w.range===null&&P.supportsAutomaticMelee(w)))&&chargeLane(s,hostile,other(seat),sourceUnit);
  if(ranged||charge){count++;witnessed.push(id);}
 }
 return {value:knownHostiles.length?count/knownHostiles.length:0,witnessed,unknown,denominator:knownHostiles.length};
}
function controlContribution(s:Snapshot,seat:Seat,objective:number,sourceUnit?:string){
 const c=P.objectiveControlForState(s)[objective],live=new Set(living(s).filter(m=>m.owner===seat&&(!sourceUnit||key(m.id)===sourceUnit)).map(m=>m.id));
 return {ours:c?.controller===seat,contributing:!!c?.contributing?.some(id=>live.has(id)),oc:c?.oc?.[seat]??0,enemyOC:c?.oc?.[other(seat)]??0};
}
function safety(s:Snapshot,seat:Seat,plan:TurnPlan){
 const rows=plan.objectives.map(o=>{
  const priority=Math.max(0,o.priority)*(o.territory==='home'||plan.assignments.some(a=>a.objective===o.objective&&a.coverageEssential)?2:1);
  const c=controlContribution(s,seat,o.objective);
  const edge=positive((c.oc-c.enemyOC)/Math.max(1,c.oc+c.enemyOC));
  return {objective:o.objective,priority,...c,value:c.ours?.5+.25*Number(c.contributing)+.25*edge:0};
 });
 const den=rows.reduce((n,r)=>n+r.priority,0);
 return {value:den?rows.reduce((n,r)=>n+r.priority*r.value,0)/den:0,rows};
}
function denial(s:Snapshot,seat:Seat,plan:TurnPlan,targetUnit:string){
 const c=P.objectiveControlForState(s),targetIds=new Set(unit(s,targetUnit,other(seat)).map(m=>m.id));
 const den=plan.objectives.reduce((n,r)=>n+Math.max(0,r.priority),0);
 return den?positive(plan.objectives.reduce((n,r)=>n+(c[r.objective]?.controller===other(seat)&&c[r.objective]?.contributing?.some(id=>targetIds.has(id))?Math.max(0,r.priority):0),0)/den):0;
}
function assignment(s:Snapshot,seat:Seat,plan:TurnPlan,sourceUnit:string,h:SoftCombatTarget,access:number){
 const task=plan.assignments.find(a=>a.unit===sourceUnit);
 if(task?.objective!==undefined&&['hold','capture','deny','mission'].includes(task.task)){
  const c=controlContribution(s,seat,task.objective,sourceUnit);return {value:.5*Number(c.ours)+.5*Number(c.ours&&c.contributing),task:task.task,known:true};
 }
 if(task&&['engage','fire-support'].includes(task.task)&&task.targetUnit===h.targetUnit)
  return {value:access,task:task.task,known:true};
 return {value:0,task:task?.task??null,known:false};
}
export async function targetEndpointFeatures(input:Snapshot,successor:Snapshot,seat:Seat,plan:TurnPlan,sourceUnit:string,h:SoftCombatTarget,cfg:Config){
 const before=observePlayer(input,seat),after=observePlayer(successor,seat);
 if(before.phase!==1||before.active!==seat||before.pending||plan.seat!==seat||plan.round!==before.round)throw Error('not ordinary owned movement source');
 const cb=await declarationWitness(before,seat,sourceUnit,h,cfg),ca=await declarationWitness(after,seat,sourceUnit,h,cfg),
  nb=nextLane(before,seat,sourceUnit,h),na=nextLane(after,seat,sourceUnit,h);
 const accB=(2*cb.value+nb.value)/3,accA=(2*ca.value+na.value)/3,attack=clip(accA-accB),d=denial(before,seat,plan,h.targetUnit),
  known=hostileIds(before,seat),eb=exposure(before,seat,sourceUnit,known),ea=exposure(after,seat,sourceUnit,known),
  sb=safety(before,seat,plan),sa=safety(after,seat,plan),ab=assignment(before,seat,plan,sourceUnit,h,accB),aa=assignment(after,seat,plan,sourceUnit,h,accA);
 const vector=[attack,clip(d*attack),clip(eb.value-ea.value),clip(sa.value-sb.value),clip(aa.value-ab.value)];
 if(vector.some(x=>!Number.isFinite(x)||Math.abs(x)>1+1e-9))throw Error('target feature invalid');
 return {features:vector,diagnostics:{before:{declaration:cb,nextLane:nb,exposure:eb,safety:sb,assignment:ab},
  after:{declaration:ca,nextLane:na,exposure:ea,safety:sa,assignment:aa},targetMissionRelevance:d}};
}
