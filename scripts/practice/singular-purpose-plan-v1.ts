/** Source-only fictional tabletop Singular Purpose tie-break prototype.
 * Not wired into runtime. No damage estimates, no blind diversity.
 * Insufficient visible plan evidence keeps baseline order exactly. */
import * as P from '@techlab/protocol';
import type {Snapshot,Seat,Command,Layout,MissionPack} from '@techlab/protocol';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {buildTurnPlan,type TurnPlan,type StrategyStyle} from '../../apps/server/practice/strategy.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';
import {canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
type Action=Extract<Command['action'],{type:'selectSingularPurpose'}>;
type Model=NonNullable<Snapshot['models']>[number];
type Config={layouts:Layout[];missionPack?:MissionPack;plannerSeed:number;style?:StrategyStyle};
type Intent={modelId:string;unit:string;task:string|null;purpose:Action['purpose']|null;confidence:'current-witness'|'conditional'|'unknown';reason:string;evidence:Record<string,unknown>};
const key=(id:string)=>id.split('-').slice(0,2).join('-');
const on=(s:Snapshot)=>s.models?.filter(m=>m.position&&m.wounds>0)??[];
const purposeKey=(p:Action['purpose'])=>'objective' in p?'objective:'+p.objective:'target:'+key(p.target);
const hasSingular=(s:Snapshot,m:Model)=>m.wounds>0&&!!P.boardModelProfile(s,m)&&P.hasModelRule(P.boardModelProfile(s,m)!,'Singular Purpose');
function intentFor(s:Snapshot,seat:Seat,m:Model,plan:TurnPlan):Intent{
 const u=key(m.id),a=plan.assignments.find(a=>a.unit===u),base={modelId:m.id,unit:u,task:a?.task??null};
 if(!a||!m.position||m.battleShocked)return {...base,purpose:null,confidence:'unknown',reason:'no known active assigned living board role',evidence:{}};
 if(a.objective!==undefined&&['hold','capture','deny','mission'].includes(a.task)){
  const o=s.layout?.objectives[a.objective],goal=plan.objectives.find(o=>o.objective===a.objective);
  if(!o||!goal||goal.priority<=0)return {...base,purpose:null,confidence:'unknown',reason:'no meaningful assigned mission objective',evidence:{}};
  const d=P.distanceToObjective(m,o),inRange=P.modelInObjectiveRange(m,o),actual=P.objectiveControlForState(s)[a.objective],
   gap=Math.max(0,d-(P.objectiveAreas(o).length?0:3)),movement=P.movementCharacteristic(s,m,true);
  // Current occupant is real evidence. A printed one-move bound is only
  // a conditional geometric hypothesis; no route/arrival is fabricated.
  const evidence={objective:a.objective,priority:goal.priority,window:a.deadline.window,inRange,controller:actual?.controller??null,
   contributing:actual?.contributing?.some(id=>key(id)===u)??false,currentOC:actual?.oc?.[seat]??0,opponentOC:actual?.oc?.[seat===1?2:1]??0,
   objectiveDistance:Number.isFinite(d)?d:null,normalMovement:movement,straightLineGap:Number.isFinite(gap)?gap:null};
  if(inRange&&m.oc>0)return {...base,purpose:{objective:a.objective},confidence:'current-witness',reason:'assigned objective and current living model in actual objective range',evidence};
  return {...base,purpose:{objective:a.objective},confidence:Number.isFinite(gap)&&gap<=movement?'conditional':'unknown',
   reason:'assigned objective but no witnessed current occupancy or legal future route',evidence};
 }
 if(['engage','fire-support'].includes(a.task)&&a.targetUnit){
  const target=key(a.targetUnit),enemy=on(s).filter(e=>e.owner!==seat&&key(e.id)===target),
   wp=P.boardModelProfile(s,m)?.weapons??[],members=on(s).filter(e=>e.owner===seat&&key(e.id)===u);
  if(!enemy.length)return {...base,purpose:{target},confidence:'unknown',reason:'assigned enemy target not public living board presence',evidence:{target}};
  const shots=wp.flatMap((w,i)=>!w.count||w.range===null||!P.supportsAutomaticShooting(w)?[]:enemy.flatMap(e=>
   P.baseDistance(m,e)<=w.range+1e-7&&P.visibleToShooter(s,m,e)&&!P.weaponTargetIssue(w,[e])?[{weapon:i,range:w.range,targetModel:e.id}]:[]));
  const chargeGeometry=wp.some(w=>w.count&&w.range===null&&P.supportsAutomaticMelee(w))&&
    !members.some(e=>P.inMeleeRange(e,on(s)))&&P.eligibleChargeTargets(s,seat,members,12).has(target);
  const distance=Math.min(...enemy.map(e=>P.baseDistance(m,e))),maxRanged=Math.max(0,...wp.filter(w=>w.count&&w.range!==null&&P.supportsAutomaticShooting(w)).map(w=>w.range??0));
  const los=enemy.some(e=>P.visibleToShooter(s,m,e)),movement=P.movementCharacteristic(s,m,true);
  const evidence={target,printedRangeLOS:shots,chargeTargetGeometry:chargeGeometry,distance:Number.isFinite(distance)?distance:null,maxRanged,visibleLOS:los,normalMovement:movement,
    actualDeclarationUnknown:true,actualDamageUnknown:true};
  if(shots.length||chargeGeometry)return {...base,purpose:{target},confidence:'current-witness',reason:'assigned target with actual printed ranged lane or protocol eligible charge target; no attack guarantee',evidence};
  return {...base,purpose:{target},confidence:los&&distance<=maxRanged+movement?'conditional':'unknown',
   reason:'explicit enemy focus but current public ranged/charge geometry not witnessed; future route unproved',evidence};
 }
 return {...base,purpose:null,confidence:'unknown',reason:'assigned task does not specify a supported objective or enemy target',evidence:{}};
}
/** Deliberately explicit hypothetical plan seam for source fixture tests.
 * Production-like caller should use recommendSingularPurpose below. */
export function evaluatePurposeTiesAgainstPlan(input:Snapshot,seat:Seat,plan:TurnPlan,candidates:readonly {action:Action;base:number}[],cfg:Config){
 const s=observePlayer(input,seat),sourceHash=contentHash(s);
 if(plan.seat!==seat||plan.round!==s.round)throw Error('wrong current plan');
 const intents=(s.models??[]).filter(m=>m.owner===seat&&hasSingular(s,m)).map(m=>intentFor(s,seat,m,plan));
 const existing=intents.flatMap(i=>s.singularPurpose?.[i.modelId]?[{modelId:i.modelId,choice:s.singularPurpose[i.modelId],assigned:i.purpose,
  aligned:i.purpose!==null&&purposeKey(i.purpose)===purposeKey(s.singularPurpose[i.modelId])}]:[]);
 const scored=candidates.flatMap((c,index)=>{
  if(!Number.isFinite(c.base)||!P.canSelectSingularPurpose(s,seat,c.action.id))return [];
  try{
   const before=contentHash(s),next=withEvaluationSeed(cfg.plannerSeed,()=>applyAction(structuredClone(s),[],seat,c.action,cfg.layouts,cfg.missionPack).state);
   if(contentHash(s)!==before||canonicalJson(next.singularPurpose?.[c.action.id])!==canonicalJson('objective' in c.action.purpose?c.action.purpose:{target:key(c.action.purpose.target)}))
    throw Error('purpose precursor/effect mismatch');
   const intent=intents.find(i=>i.modelId===c.action.id),supported=!!intent?.purpose&&intent.confidence==='current-witness'&&purposeKey(intent.purpose)===purposeKey(c.action.purpose);
   return [{...c,index,supported,previewSha:contentHash(observePlayer(next,seat)),intent}];
  }catch{return [];}
 });
 // No change to base score, no duplication penalty: a genuinely supported
 // common enemy focus may deliberately concentrate the whole cohort.
 const ordered=[...scored].sort((a,b)=>b.base-a.base||Number(b.supported)-Number(a.supported)||a.index-b.index);
 const baseline=[...scored].sort((a,b)=>b.base-a.base||a.index-b.index)[0];
 if(contentHash(s)!==sourceHash)throw Error('source mutation');
 return {sourceMaskSha:sourceHash,baseline:baseline?.action??null,proposed:ordered[0]?.action??null,
  changed:canonicalJson(baseline?.action??null)!==canonicalJson(ordered[0]?.action??null),intents,existing,legal:scored.map(c=>({action:c.action,base:c.base,supported:c.supported,previewSha:c.previewSha})),
  policy:'current public plan-supported exact tie break only; unknown/conditional retains baseline; shared purpose not penalized; external opt-in not active'};
}
export function recommendSingularPurpose(input:Snapshot,seat:Seat,candidates:readonly {action:Action;base:number}[],cfg:Config){
 const s=observePlayer(input,seat);
 return evaluatePurposeTiesAgainstPlan(s,seat,buildTurnPlan(s,seat,undefined,cfg.style??'balanced','legacy'),candidates,cfg);
}
