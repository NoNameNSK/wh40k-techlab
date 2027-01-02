/** Experimental same-unit charge-target ranking. Player-visible input only;
 * hypothetical fixed dice are private probes, never the real match stream.
 * A verified stationary-board route is a conditional witness, not promised
 * charge success. Unresolved reactions/modifiers/complex geometry stay neutral. */
import * as P from '@techlab/protocol';
import type {Command,Seat,Snapshot,Layout,MissionPack} from '@techlab/protocol';
import {applyAction} from '../match.ts';
import {withRecordedMatchRandom,withEvaluationSeed} from '../match-random.ts';
import {generateCandidates,type Candidate} from './candidates.ts';
import {observePlayer} from './observation.ts';
import type {TurnPlan} from './strategy.ts';
type Action=Command['action'];
type Roll=Extract<Action,{type:'rollCharge'}>;
type Reform=Extract<Action,{type:'reformUnit'}>;
type Model=NonNullable<Snapshot['models']>[number];
type ProbeBudget={remaining:()=>number;stopped:()=>boolean;onProbe:()=>void;clock:()=>number;deadline:number};
type Context={layouts?:Layout[];missionPack?:MissionPack;seed:number;budget:ProbeBudget};
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const members=(s:Snapshot,id:string)=>s.models?.filter(m=>unit(m.id)===id&&m.position&&m.wounds>0)??[];
const targetOf=(a:Action)=>a.type==='rollCharge'&&a.targets?.length===1?a.targets[0]:undefined;
const clip=(x:number)=>Math.max(0,Math.min(1,x));
function chargeDice(total:number):[number,number]{return [Math.min(6,total-1),total-Math.min(6,total-1)];}
function exactProbe(s:Snapshot,seat:Seat,a:Action,ctx:Context,dice?:[number,number]){
 if(ctx.budget.stopped()||ctx.budget.remaining()<=0)return;
 ctx.budget.onProbe();
 try{
   const run=()=>applyAction(structuredClone(s),[],seat,a,ctx.layouts??(s.layout?[s.layout]:[]),ctx.missionPack??s.missions?.pack).state;
   return observePlayer(dice?withRecordedMatchRandom([...dice],run,true):withEvaluationSeed(ctx.seed,run),seat);
 }catch{return;}
}
const material=(s:Snapshot)=>JSON.stringify((s.models??[]).map(m=>[m.id,m.wounds,m.position,m.angle]));
function ordinaryCharge(s:Snapshot,seat:Seat,a:Roll,ctx:Context,dice:[number,number]){
 const after=exactProbe(s,seat,a,ctx,dice),charge=after&&P.chargeFor(after,a.id);
 if(!after||!charge||charge.moved||charge.failed||charge.countercharge||after.pending||after.pendingChargeDeclaration||after.combatEmbarkation||
    after.forcedMoraleWindow||after.pendingTeslaCharge||material(after)!==material(s)||charge.dice[0]!==dice[0]||charge.dice[1]!==dice[1])return;
 return {after,charge};
}
function routeDistance(g:Model[],move:Reform){
 return Math.max(...g.map(m=>{
   const p=move.moves.find(x=>x.id===m.id);
   return p&&m.position?P.routeLength(m.position,[...(p.waypoints??[]),p.position]):Infinity;
 }));
}
function status(s:Snapshot,seat:Seat,source:string,index:number){
 const c=P.objectiveControlForState(s)[index],holders=(c?.contributing??[]).filter(id=>id.startsWith(seat+'-'));
 return {ours:c?.controller===seat,holder:holders.length>0,source:holders.some(id=>unit(id)===source)};
}
function safe(s:Snapshot,after:Snapshot,seat:Seat,source:string,plan:TurnPlan){
 for(const g of plan.objectives){
   const essential=g.territory==='home'||plan.assignments.some(a=>a.objective===g.objective&&a.coverageEssential);
   if(!essential)continue;
   const a=status(s,seat,source,g.objective),b=status(after,seat,source,g.objective);
   if(a.ours&&a.holder&&(!b.ours||!b.holder)||a.ours&&a.source&&!b.source)return false;
 }
 return true;
}
export interface ChargeRouteProof {
 target:string;distance:number;requiredRoll:number;probability:number;rollLimit:number;move:Reform;after:Snapshot;
}
/** Conservative bounded route witness. Only ordinary single-target declared
 * charges whose maximum and minimum 2D6 prefix resolve without another
 * decision qualify. No synthetic phase change, no live RNG access. */
function routeEvidence(input:Snapshot,seat:Seat,a:Roll,ctx:Context):{upper:number;proof?:ChargeRouteProof}|undefined{
 const s=observePlayer(input,seat),target=targetOf(a),g=members(s,unit(a.id));
 if(!target||Object.keys(a).some(k=>!['type','id','targets'].includes(k))||!g.length||g.some(m=>m.owner!==seat)||P.declareChargeIssue(s,seat,g)||!P.eligibleChargeTargets(s,seat,g).has(target))return;
 if(ctx.budget.stopped()||ctx.budget.remaining()<5)return;
 const maximum=ordinaryCharge(s,seat,a,ctx,[6,6]);if(!maximum)return;
 const geometricUpper=Array.from({length:36},(_,i)=>Math.floor(i/6)+i%6+2).filter(total=>
  P.eligibleChargeTargets(s,seat,g,P.chargeLimit({...maximum.charge,dice:chargeDice(total)})).has(target)).length/36;
 const unknown={upper:geometricUpper};
 const probes=Math.min(6,Math.max(0,ctx.budget.remaining()-2));if(!probes)return unknown;
 const moves=generateCandidates(maximum.after,seat,{layouts:ctx.layouts,missionPack:ctx.missionPack,seed:ctx.seed,
  maxCandidates:4,maxEngineProbes:probes,deadlineMs:ctx.budget.deadline,hardDeadlineMs:ctx.budget.deadline,clock:ctx.budget.clock,
  onEngineProbe:ctx.budget.onProbe});
 const routes=moves.filter(c=>c.action.type==='reformUnit'&&unit(c.action.id)===unit(a.id)).map(c=>c.action as Reform)
  .map(move=>({move,distance:routeDistance(g,move)})).filter(x=>Number.isFinite(x.distance)).sort((a,b)=>a.distance-b.distance);
 const candidate=routes[0];if(!candidate)return unknown;
 const {move,distance}=candidate;
 let threshold=0;
 for(let total=2;total<=12;total++){
  const hypothetical={...maximum.charge,dice:chargeDice(total)};
  const limit=P.chargeLimit(hypothetical);
  if(distance<=limit+1e-7&&P.eligibleChargeTargets(s,seat,g,limit).has(target)){threshold=total;break;}
 }
 if(!threshold)return unknown;
 // Revalidate the very same route at its first qualifying hypothetical roll.
 // If an engine effect or contact constraint differs, leave it unknown.
 const minimum=ordinaryCharge(s,seat,a,ctx,chargeDice(threshold));if(!minimum)return unknown;
 const verified=exactProbe(minimum.after,seat,move,ctx),charge=verified&&P.chargeFor(verified,a.id);
 if(!verified||!charge?.successful||!charge.moved||!P.chargeTargetUnits(charge).includes(target)||
    !members(verified,unit(a.id)).some(m=>P.inMeleeRange(m,members(verified,target))))return unknown;
 const successes=Array.from({length:36},(_,i)=>Math.floor(i/6)+i%6+2).filter(n=>n>=threshold).length;
 return {upper:geometricUpper,proof:{target,distance,requiredRoll:threshold,probability:successes/36,rollLimit:P.chargeLimit(minimum.charge),move,after:verified}};
}
export function chargeRouteProof(input:Snapshot,seat:Seat,a:Roll,ctx:Context):ChargeRouteProof|undefined{
 return routeEvidence(input,seat,a,ctx)?.proof;
}
export type ChargeRanked={candidate:Candidate;score:number};
export type ChargeRankingTrace={baseline:Action;alternate:Action;baselineScore:number;alternateScore:number;baselineBonus:number;alternateBonus:number;
 baselineProbability:number|null;baselineGeometricUpper:number;alternateProbability:number;baselineDistance:number|null;alternateDistance:number;baselineRequiredRoll:number|null;alternateRequiredRoll:number;changed:boolean};
function bonus(s:Snapshot,seat:Seat,source:string,target:string,p:Pick<ChargeRouteProof,'probability'|'distance'>,plan:TurnPlan){
 const a=plan.assignments.find(a=>a.unit===source),own=plan.own.find(u=>u.unit===source),enemy=plan.enemy.find(u=>u.unit===target);
 if(!a||!own||!enemy)return 0;
 const relevance=plan.objectives.some(o=>o.priority>0&&P.objectiveControlForState(s)[o.objective]?.controller===3-seat&&
  P.objectiveControlForState(s)[o.objective]?.contributing?.some(id=>unit(id)===target));
 const risk=clip(Math.max(0,enemy.meleePower-own.meleePower)/(1+own.meleePower));
 // Modest bounded correction to the unchanged prior. No additional charge
 // over pass/mission action; only same-unit target comparison.
 return Math.max(-.35,Math.min(1.5,.8*p.probability+.20*(1-clip(p.distance/12))+
  .35*Number(a.targetUnit===target)+.25*Number(relevance)-.35*risk));
}
/** Compare only the already selected legal charge against one preordered
 * same-unit alternative, never replace phase pass, mission, another unit or
 * attack action. Both routes require actual engine witness and full budget. */
export function rerankChargeTarget<T extends ChargeRanked>(input:Snapshot,seat:Seat,baseline:T,ranked:readonly T[],plan:TurnPlan,ctx:Context):{selected:T;trace?:ChargeRankingTrace}{
 const s=observePlayer(input,seat),a=baseline.candidate.action;
 if(a.type!=='rollCharge'||!targetOf(a)||ctx.budget.stopped()||ctx.budget.remaining()<10)return {selected:baseline};
 const u=unit(a.id),assignment=plan.assignments.find(x=>x.unit===u);
 if(!assignment||assignment.task==='hold'||assignment.role==='holder'||assignment.task==='mission'||assignment.task==='screen'||assignment.task==='deliver')return {selected:baseline};
 // A stale/unassigned plan must remain neutral even when both route
 // witnesses can now be certified. Only a living on-board rival assignment
 // authorizes this opt-in same-unit comparison; do not spend probes otherwise.
 if(!assignment.targetUnit||!members(s,assignment.targetUnit).some(m=>m.owner!==seat))return {selected:baseline};
 const g=members(s,u),others=ranked.filter(x=>x.candidate.action.type==='rollCharge'&&unit(x.candidate.action.id)===u&&targetOf(x.candidate.action)&&targetOf(x.candidate.action)!==targetOf(a));
 const alternative=[...others].sort((x,y)=>Number(targetOf(y.candidate.action)===assignment.targetUnit)-Number(targetOf(x.candidate.action)===assignment.targetUnit)||
  P.chargeDistance(g,members(s,targetOf(x.candidate.action)!))-P.chargeDistance(g,members(s,targetOf(y.candidate.action)!))||y.score-x.score)[0];
 const b=alternative?.candidate.action;if(!alternative||b?.type!=='rollCharge')return {selected:baseline};
 const ea=routeEvidence(s,seat,a,ctx),eb=ea&&routeEvidence(s,seat,b,ctx),pa=ea?.proof,pb=eb?.proof;
 if(!ea||!pb||ctx.budget.stopped())return {selected:baseline};
 // No sampled baseline route is unknown, not impossible. A switch without
 // its route requires the assigned target's certified lower-bound chance
 // to beat the baseline's optimistic geometric upper bound by >= 1/9.
 if(!pa&&(assignment.targetUnit!==pb.target||pb.probability<ea.upper+1/9-1e-9))return {selected:baseline};
 // The competing legal endpoint must not abandon essential actual holders
 // or lose already-achievable assigned objective control/contribution.
 if(!safe(s,pb.after,seat,u,plan))return {selected:baseline};
 if(assignment.objective!==undefined){
  const ga=status(pa?.after??s,seat,u,assignment.objective),gb=status(pb.after,seat,u,assignment.objective);
  if(ga.ours&&!gb.ours||ga.source&&!gb.source)return {selected:baseline};
 }
 const ba=bonus(s,seat,u,targetOf(a)!,pa??{probability:ea.upper,distance:0},plan),bb=bonus(s,seat,u,pb.target,pb,plan);
 const changed=alternative.score+bb>baseline.score+ba+1e-9;
 return {selected:changed?alternative:baseline,trace:{baseline:a,alternate:b,baselineScore:baseline.score,alternateScore:alternative.score,
  baselineBonus:ba,alternateBonus:bb,baselineProbability:pa?.probability??null,baselineGeometricUpper:ea.upper,alternateProbability:pb.probability,
  baselineDistance:pa?.distance??null,alternateDistance:pb.distance,baselineRequiredRoll:pa?.requiredRoll??null,alternateRequiredRoll:pb.requiredRoll,changed}};
}
