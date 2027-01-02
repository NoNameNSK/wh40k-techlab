/** Opt-in hierarchical execution ledger. Advisory only: the existing engine
 * candidate generator and command dispatcher remain the sole legality authority.
 * Accepts an authoritative event only after it was actually accepted; never
 * feed hypothetical successors or planner previews to this API. */
import * as P from '@techlab/protocol';
import {coherence} from '../../../packages/protocol/geometry.ts';
import {contentHash} from './simulator.ts';
import {observePlayer} from './observation.ts';
import {authorizedForwardObjectiveLoss,type TradeoffEvidence} from './hierarchical-tradeoff.ts';
import type {PracticeEvent} from './simulator.ts';
import type {Candidate} from './candidates.ts';
import type {TurnPlan,UnitAssignment} from './strategy.ts';
import type {PlannedRangedWitness} from './target-package-quality.ts';

export type TaskKind='hold'|'replace-holder'|'stage'|'capture'|'deny'|'mission'|'attack'|'support'|'screen'|'deliver';
export type TaskEvidence={kind:string;detail:string};
export type PlannedTask={id:string;unit:string;kind:TaskKind;objective?:number;targetUnit?:string;target?:{x:number;y:number};dependencies:readonly string[];
 missionKind?:'primary'|'cleanse';rangedWitness?:PlannedRangedWitness;executionOrder?:number;
 deadline:UnitAssignment['deadline'];evidence:TaskEvidence;status:'ready'|'blocked'|'conditional'|'unknown'|'achieved';contingency?:string;
 /** Actual old holder needed to prove safe handoff, never inferred by proximity. */ releaseUnit?:string;
 /** Optional source-backed actual buff requirement. Generic support stays unknown. */
 supportEffect?:{rule:Extract<P.Command['action'],{type:'useRosterStratagem'}>['rule'];targetUnit:string;turn?:true}};
export type ExecutablePlan={id:string;turnPlan:TurnPlan;tasks:readonly PlannedTask[]};
export type ExecutionStatus='waiting'|'ready'|'conditional'|'unknown'|'blocked'|'started'|'achieved'|'cancelled';
export type TaskProgress={task:PlannedTask;status:ExecutionStatus;reason:string;observedVersion?:number;observedStartVersion?:number;
 observedCompletionVersion?:number;observedProgressVersion?:number;observedResolutionVersion?:number;actualDamage?:number;
 /** Shared card award, intentionally not additive per participating task. */
 sharedCleanseAward?:{awardKey:string;turn:number;cardTotalVP:number;matchingActions:number}};
export type ReplanReason='phase-transition'|'turn-transition'|'own-unit-unavailable'|'target-unavailable'|'objective-control-changed'|
 'handoff-lost'|'support-lost'|'mission-interrupted'|'deadline-expired'|'match-terminal';
export type TaskQueue={schema:'practice-task-execution/v1';planId:string;seat:P.Seat;version:number;maskSha:string;round:number;phase:number;active:P.Seat;
 orderedIds:string[];tasks:TaskProgress[];reserveCP:number;replanReasons:ReplanReason[];protectedUnits:string[]};
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const member=(s:P.Snapshot,id:string)=>(s.models??[]).filter(m=>unit(m.id)===id&&m.wounds>0);
const placed=(s:P.Snapshot,id:string)=>member(s,id).filter(m=>!!m.position);
const enemy=(seat:P.Seat):P.Seat=>seat===1?2:1;
const currentPhase=(s:P.Snapshot)=>P.movementPhaseKey(s);
const stable=(a:string,b:string)=>a<b?-1:a>b?1:0;
const queueComparator=(a:PlannedTask,b:PlannedTask)=>a.deadline.round-b.deadline.round||a.deadline.phase-b.deadline.phase||(a.executionOrder??Infinity)-(b.executionOrder??Infinity)||stable(a.id,b.id);
function orderTasks(tasks:readonly PlannedTask[]){
 const byId=new Map(tasks.map(t=>[t.id,t]));if(byId.size!==tasks.length)throw Error('duplicate task id');
 for(const t of tasks)if(!t.id||!t.unit||new Set(t.dependencies).size!==t.dependencies.length||t.dependencies.some(d=>!byId.has(d)||d===t.id))throw Error('invalid task dependency '+t.id);
 const remaining=new Set(tasks.map(t=>t.id)),result:string[]=[];
 while(remaining.size){
  const ready=[...remaining].map(id=>byId.get(id)!).filter(t=>t.dependencies.every(d=>!remaining.has(d))).sort(queueComparator);
  if(!ready.length)throw Error('cyclic task dependencies');
  for(const t of ready){result.push(t.id);remaining.delete(t.id);}
 }
 return result;
}
type ControlFacts={raw:ReturnType<typeof P.objectiveControlForState>;rule:ReturnType<typeof P.objectiveControlForState>};
const controls=(s:P.Snapshot):ControlFacts=>({raw:P.objectiveControlForState(s,false),rule:P.objectiveControlForState(s)});
function actualControl(s:P.Snapshot,f:ControlFacts,index:number){
 const saved=s.objectiveState?.[index];return saved?.override?saved.override.controller:f.rule[index]?.controller??saved?.secured??null;
}
function contributor(s:P.Snapshot,f:ControlFacts,index:number,seat:P.Seat,id:string){
 return f.raw[index]?.controller===seat&&actualControl(s,f,index)===seat&&
  !!f.raw[index]?.contributing.some(m=>unit(m)===id&&placed(s,id).some(x=>x.id===m))&&P.unitHasCurrentPositiveOC(s,seat,id);
}
function safeReplacement(s:P.Snapshot,f:ControlFacts,t:PlannedTask,seat:P.Seat){
 if(t.objective===undefined||!t.releaseUnit||t.releaseUnit===t.unit||!t.releaseUnit.startsWith(seat+'-')||
  !contributor(s,f,t.objective,seat,t.unit))return false;
 // Current static counterfactual only: remove old holder from visible model
 // set, recompute exact OC/aura effects. No predicted move, no guarantee future.
 const without={...s,models:(s.models??[]).filter(m=>unit(m.id)!==t.releaseUnit)};
 return contributor(without,controls(without),t.objective,seat,t.unit);
}
function pastDeadline(s:P.Snapshot,t:PlannedTask,seat:P.Seat){
 if(s.round!==t.deadline.round)return s.round>t.deadline.round;
 // A phase deadline is an own-turn deadline; opponent's phase number alone
 // must not expire it. Actual crossed own turn is checked in event refresh.
 return s.active===seat&&s.phase>t.deadline.phase;
}
function missionState(s:P.Snapshot,t:PlannedTask,seat:P.Seat){
 const entries=(s.primaryObjectiveActions??[]).filter(e=>e.owner===seat&&e.unit===t.unit&&e.objective===t.objective&&
   e.mission===s.missions?.players?.[seat]?.primary);
 // Entries use cpTurn, which doubles round and incorporates active seat.
 // Current window only; stale prior-turn entries cannot satisfy a task.
 return entries.find(e=>e.turn===P.cpTurn(s)&&s.active===seat);
}
function cleanseEntry(s:P.Snapshot,t:PlannedTask,seat:P.Seat,turn=P.cpTurn(s)){
 const card=s.missions?.players?.[seat]?.cleanse;
 return card?.turn===turn?card.actions.find(e=>e.unit===t.unit&&e.objective===t.objective):undefined;
}
function missionOffer(s:P.Snapshot,t:PlannedTask,seat:P.Seat){
 return t.missionKind==='cleanse'?t.objective!==undefined&&P.cleanseOptions(s,seat,t.unit).includes(t.objective):
  P.objectiveMissionActions(s,seat).some(o=>o.unit===t.unit&&o.objective===t.objective);
}
/** The card is one award for one or more completed actions. Require before
 * actual eligibility, same-turn card ledger, exact positive card-earned delta
 * and matching authoritative secondary event award. No inferred VP or credit
 * for protocol offers, a declaration, score-cap zero, or discarded card. */
function settledCleanse(before:P.Snapshot,after:P.Snapshot,event:PracticeEvent,t:PlannedTask,seat:P.Seat){
 if(before.active!==seat||before.phase!==4||!['approve','settleTurnMissions','scoreSecondary'].includes(event.action.type)||
    event.action.type==='scoreSecondary'&&(event.action.card!=='cleanse'||event.actor!==seat))return;
 const turn=P.cpTurn(before),eligible=P.cleansedObjectives(before,seat);
 if(!eligible.some(e=>e.unit===t.unit&&e.objective===t.objective))return;
 const a=before.missions?.players?.[seat],b=after.missions?.players?.[seat];
 if(!a||!b||!a.active.includes('cleanse')||b.active.includes('cleanse')||!b.spent.includes('cleanse')||
    b.scoredAt?.cleanse!==turn||a.scoredAt?.cleanse===turn)return;
 const cardTotalVP=(b.earned.cleanse??0)-(a.earned.cleanse??0);
 const label=before.missions?.pack.secondary.find(c=>c.id==='cleanse')?.name??'cleanse';
 const actualAwards=(event.vp??[]).filter(v=>v.player===seat&&v.category==='secondary'&&v.source===label&&v.round===before.round);
 if(!Number.isInteger(cardTotalVP)||cardTotalVP<=0||actualAwards.reduce((sum,v)=>sum+v.delta,0)!==cardTotalVP||
    (after.scores?.[seat]?.secondary??0)-(before.scores?.[seat]?.secondary??0)<cardTotalVP)return;
 return {awardKey:'cleanse:'+seat+':'+turn,turn,cardTotalVP,matchingActions:eligible.length};
}
function phaseAllows(s:P.Snapshot,t:PlannedTask,seat:P.Seat){
 if(s.active!==seat||s.preBattle||s.finished||s.finalScoring||s.pending||s.proximityMove||s.fallBackInterruption||s.manualMovementDraft||s.proximityMoveDraft?.length)return false;
 switch(t.kind){
  case 'hold':case 'replace-holder':case 'stage':case 'capture':case 'deny':case 'screen':case 'deliver': return s.phase===1;
  case 'mission':return s.phase===2;
  case 'attack':return s.phase===2||s.phase===3||s.phase===4;
  case 'support':return s.phase<=t.deadline.phase;
 }
}
function statusFor(s:P.Snapshot,f:ControlFacts,t:PlannedTask,seat:P.Seat,old?:TaskProgress):TaskProgress{
 const base={task:t,...(old?.observedVersion!==undefined?{observedVersion:old.observedVersion}:{}),
  ...(old?.observedStartVersion!==undefined?{observedStartVersion:old.observedStartVersion}:{}),
  ...(old?.observedResolutionVersion!==undefined?{observedResolutionVersion:old.observedResolutionVersion}:{}),
  ...(old?.observedCompletionVersion!==undefined?{observedCompletionVersion:old.observedCompletionVersion}:{}),
  ...(old?.observedProgressVersion!==undefined?{observedProgressVersion:old.observedProgressVersion}:{}),
  ...(old?.actualDamage!==undefined?{actualDamage:old.actualDamage}:{}),
  ...(old?.sharedCleanseAward?{sharedCleanseAward:old.sharedCleanseAward}:{})};
 const out=(status:ExecutionStatus,reason:string):TaskProgress=>({...base,status,reason});
 if(s.finished||s.finalScoring)return out('cancelled','match terminal');
 if(!t.unit.startsWith(seat+'-')||!member(s,t.unit).length)return out('cancelled','own unit unavailable');
 if(t.kind==='attack'&&t.targetUnit&&(!t.targetUnit.startsWith(enemy(seat)+'-')||!member(s,t.targetUnit).length))
  return old?.status==='achieved'?out('achieved','actual previous matched resolution'):out('cancelled','target unavailable');
 if(old?.status==='cancelled')return old;
 // Position/control conditions are live, not monotonic achievement. Losing
 // the replacement immediately re-protects the original holder.
 if(t.kind==='replace-holder'&&safeReplacement(s,f,t,seat))return out('achieved','actual replacement contributor; static control remains without old holder');
 if((t.kind==='hold'||t.kind==='capture'||t.kind==='deny')&&t.objective!==undefined&&contributor(s,f,t.objective,seat,t.unit))
  return out('achieved','actual current contributing unit and own control');
 if(t.kind==='support'&&t.supportEffect&&t.supportEffect.targetUnit.startsWith(seat+'-')&&member(s,t.supportEffect.targetUnit).length&&
    P.rosterStratagemActive(s,t.supportEffect.rule,t.supportEffect.targetUnit,t.supportEffect.turn===true))
  return out('achieved','actual current specified support effect; no inferred aura');
 if(t.kind==='stage'&&t.objective!==undefined&&
    (contributor(s,f,t.objective,seat,t.unit)||s.active===seat&&s.phase===2&&!s.pending&&missionOffer(s,t,seat)))
  return out('achieved','actual current goal contact/control or current matching protocol mission offer');
 if(old?.status==='achieved'&&!['hold','replace-holder','capture','deny','support','stage'].includes(t.kind))return old;
 if(t.kind==='mission'&&t.missionKind==='cleanse'){
  const entry=cleanseEntry(s,t,seat);
  if(entry?.cancelled||entry&&s.interruptedUnitActions?.[t.unit]===P.cpTurn(s))return out('cancelled','actual Cleanse action interrupted/cancelled');
  if(entry&&s.active===seat)return out('started','actual current Cleanse action entry; card settlement not witnessed');
  if(!s.missions?.players?.[seat]?.active.includes('cleanse'))return out('cancelled','Cleanse card unavailable');
 }
 if(t.kind==='mission'&&t.missionKind!=='cleanse'){
  const entry=missionState(s,t,seat);
  if(entry?.completed===false||entry&&s.interruptedUnitActions?.[t.unit]===entry.turn)return out('cancelled','actual mission failed/interrupted');
  // Even pre-existing completed:true is not proof of this execution ledger;
  // only the exact before->after accepted event grants achievement.
  if(entry)return out('started','actual current mission entry; settlement not yet witnessed');
 }
 if(pastDeadline(s,t,seat))return out('cancelled','deadline expired');
 if(t.kind==='attack'&&exactShot(s,t,seat))return out('started','actual matched pending attack; no resolution yet');
 if(!phaseAllows(s,t,seat))return out('waiting','outside ordinary task phase or pending window');
 if(t.kind==='stage'&&s.phase===1&&s.normalMoveCompleted?.[t.unit]===currentPhase(s))return out('waiting','normal move committed; await actual goal/replan');
 if(t.kind==='support'&&t.supportEffect)return out('conditional','explicit current effect missing; seek engine-validated support action');
 if(t.kind==='support'||t.kind==='screen'||t.kind==='deliver')
  return out('unknown','specific public support/screen/delivery predicate not supplied; no completion inferred');
 if(t.kind==='replace-holder'&&!t.releaseUnit)return out('unknown','missing explicit old holder identity');
 if(t.kind==='mission'){
  const offer=missionOffer(s,t,seat);
  return out(offer?'ready':'conditional',offer?'current protocol offer; still requires engine validation':'no current protocol offer');
 }
 if(t.status==='blocked')return t.dependencies.length?out('conditional','planner conditional on actual dependencies'):out('blocked','planner blocker; wait for defined replan event');
 if(t.status==='unknown')return out('unknown','planner feasibility unknown');
 return out(t.status==='conditional'?'conditional':'ready','ordinary candidate search may investigate; not legality proof');
}
function applyDependencies(rows:TaskProgress[],order:string[]){
 const map=new Map(rows.map(r=>[r.task.id,r]));
 return order.map(id=>{
  const r=map.get(id)!;if(r.status==='achieved'||r.status==='cancelled'||r.status==='started')return r;
  if(r.task.dependencies.some(d=>map.get(d)?.status!=='achieved')){
   const blocked={...r,status:'blocked' as const,reason:'await actual dependency completion'};map.set(id,blocked);return blocked;
  }
  return r;
 });
}
function protectedUnits(rows:TaskProgress[]){
 return [...new Set(rows.flatMap(r=>r.task.kind==='replace-holder'&&r.task.releaseUnit&&r.status!=='achieved'?[r.task.releaseUnit]:[]))].sort(stable);
}
export function createTaskQueue(plan:ExecutablePlan,input:P.Snapshot,seat:P.Seat,version:number):TaskQueue{
 const s=observePlayer(input,seat);
 if(!Number.isInteger(version)||version<1||plan.turnPlan.seat!==seat||plan.turnPlan.round!==s.round||plan.turnPlan.phase!==s.phase)throw Error('stale task plan identity');
 const tasks=structuredClone(plan.tasks).map(t=>({...t,missionKind:t.missionKind??(plan.turnPlan.objectives.find(o=>o.objective===t.objective)?.action==='Cleanse'?'cleanse' as const:'primary' as const),target:t.target??plan.turnPlan.objectives.find(o=>o.objective===t.objective)?.point??plan.turnPlan.assignments.find(a=>a.unit===t.unit)?.target})) as PlannedTask[];
 if(tasks.some(t=>!t.unit.startsWith(seat+'-')||t.objective!==undefined&&!s.layout?.objectives[t.objective]))throw Error('task ownership/objective');
 const orderedIds=orderTasks(tasks),f=controls(s),rows=applyDependencies(tasks.map(t=>statusFor(s,f,t,seat)),orderedIds);
 return {schema:'practice-task-execution/v1',planId:plan.id,seat,version,maskSha:contentHash(s),round:s.round,phase:s.phase,active:s.active,
  orderedIds,tasks:rows,reserveCP:Math.max(0,plan.turnPlan.resources.reserveCP),replanReasons:[],protectedUnits:protectedUnits(rows)};
}
const wounds=(s:P.Snapshot,id:string)=>member(s,id).reduce((sum,m)=>sum+m.wounds,0);
function currentRangedWitness(s:P.Snapshot,t:PlannedTask,seat:P.Seat){
 const w=t.rangedWitness;if(!w)return true;
 const m=(s.models??[]).find(x=>x.id===w.attacker&&x.owner===seat&&x.wounds>0&&x.position);
 const profile=m&&P.boardModelProfile(s,m)?.weapons?.[w.weapon];
 return !!profile&&profile.range!==null&&profile.name===w.weaponName&&profile.count===w.weaponCount&&P.supportsAutomaticShooting(profile);
}
const exactShot=(s:P.Snapshot,t:PlannedTask,seat:P.Seat)=>s.pending?.type==='shot'&&s.pending.player===seat&&unit(s.pending.attacker)===t.unit&&
 !!t.targetUnit&&unit(s.pending.target)===t.targetUnit&&(!t.rangedWitness||(s.pending.mode!=='melee'&&currentRangedWitness(s,t,seat)&&s.pending.attacker===t.rangedWitness.attacker&&s.pending.target===t.rangedWitness.target&&s.pending.weapon===t.rangedWitness.weapon&&(s.pending.weaponCount??1)===t.rangedWitness.weaponCount))&&!s.pending.additionalWeapons?.length&&!s.pending.splitTargets?.length&&
 !s.pending.passenger&&!s.pending.overwatch&&!(s.pending.attackOrder?.some(a=>unit(a.target)!==t.targetUnit));
/** Single pool only. Confirm actual new authoritative attack result rather
 * than a generic HP change or cleared pending window. Split/multi-pool,
 * redirected/passenger, charge movement and manual/external combat remain
 * unsupported here; a zero-damage resolution is not task achievement. */
function matchedAttackDamage(before:P.Snapshot,after:P.Snapshot,t:PlannedTask,seat:P.Seat,event:PracticeEvent){
 if(!t.targetUnit||!exactShot(before,t,seat)||!['approve','resolveAttackRoll'].includes(event.action.type))return undefined;
 const r=after.lastShot;
 if(!r||r.sequence!==(before.lastShot?.sequence??0)+1||r.declarations?.length!==1||
    r.losses.some(l=>unit(l.id)!==t.targetUnit))return undefined;
 const declaration=r.declarations[0],pending=before.pending;
 if(pending?.type!=='shot'||declaration.attacker!==pending.attacker||declaration.targetId!==t.targetUnit||declaration.passenger||
    t.rangedWitness&&(declaration.weapon!==t.rangedWitness.weaponName||(declaration.copies??1)!==t.rangedWitness.weaponCount))return undefined;
 const recorded=r.losses.reduce((sum,l)=>sum+l.wounds,0),actual=wounds(before,t.targetUnit)-wounds(after,t.targetUnit);
 if(recorded<0||actual<0||recorded===0&&actual!==0||recorded>0&&actual===0)return undefined;
 return Math.min(recorded,actual);
}
function committedProgress(before:P.Snapshot,after:P.Snapshot,t:PlannedTask,plan:TurnPlan,seat:P.Seat){
 if(before.active!==seat||after.active!==seat||before.phase!==1||after.phase!==1||currentPhase(before)!==currentPhase(after)||
  before.normalMoveCompleted?.[t.unit]===currentPhase(before)||after.normalMoveCompleted?.[t.unit]!==currentPhase(after)||
  after.lastMovement?.phase!==currentPhase(after)||!after.lastMovement.units.includes(t.unit))return false;
 const a=plan.assignments.find(a=>a.unit===t.unit),target=t.target??a?.target;if(!target)return false;
 const old=placed(before,t.unit),now=placed(after,t.unit);
 if(!old.length||old.length!==now.length||!coherence(now)||P.invalidMovementPositions(after,new Set(now.map(m=>m.id))).length)return false;
 // Same surviving whole group; no credit for removing/moving casualties.
 const pairs=old.map(m=>({old:m.position!,new:now.find(n=>n.id===m.id)?.position}));
 if(pairs.some(p=>!p.new))return false;
 const gap=(p:{x:number;y:number})=>Math.hypot(p.x-target.x,p.y-target.y);
 return pairs.some(p=>Math.hypot(p.old.x-p.new!.x,p.old.y-p.new!.y)>1e-6)&&
  pairs.reduce((sum,p)=>sum+gap(p.old)-gap(p.new!),0)>1e-6;
}
/** Observe a real accepted simulator dispatch, never a preview. The authority
 * caller supplies the actual current event version. No exposed random values. */
export function observeTaskExecution(queue:TaskQueue,plan:ExecutablePlan,event:PracticeEvent):TaskQueue{
 if(event.voided||event.version!==queue.version+1||plan.id!==queue.planId)throw Error('nonconsecutive or voided task event');
 const seat=queue.seat,before=observePlayer(event.before,seat),after=observePlayer(event.after,seat);
 if(contentHash(before)!==queue.maskSha)throw Error('task observation provenance mismatch');
 const f=controls(after),prev=controls(before),reasons=new Set<ReplanReason>();
 if(before.round!==after.round||before.active!==after.active)reasons.add('turn-transition');
 if(before.phase!==after.phase)reasons.add('phase-transition');
 if(after.finished||after.finalScoring)reasons.add('match-terminal');
 const rows=queue.tasks.map(old=>{
  const t=old.task;let row=statusFor(after,f,t,seat,old);
  const complete=(reason:string,extra?:Partial<TaskProgress>)=>({...row,...extra,status:'achieved' as const,reason,observedVersion:event.version,observedCompletionVersion:event.version});
  if(t.kind==='mission'&&t.missionKind==='cleanse'){
   const prior=cleanseEntry(before,t,seat),next=cleanseEntry(after,t,seat,P.cpTurn(before)),award=settledCleanse(before,after,event,t,seat);
   if(award)row=complete('actual matched Cleanse eligible action and shared card settlement',{sharedCleanseAward:award});
   else if(!prior&&next&&!next.cancelled&&before.active===seat&&event.actor===seat&&event.action.type==='beginCleanse'&&unit(event.action.unit)===t.unit&&event.action.objective===t.objective)
    row={...row,status:'started',reason:'actual matched Cleanse start; not settlement',observedVersion:event.version,observedStartVersion:event.version};
   else if(next?.cancelled||next&&after.interruptedUnitActions?.[t.unit]===P.cpTurn(before)){
    row={...row,status:'cancelled',reason:'actual Cleanse interruption/cancellation',observedVersion:event.version};reasons.add('mission-interrupted');
   }
  }
  if(t.kind==='mission'&&t.missionKind!=='cleanse'){
   const prior=missionState(before,t,seat);
   const next=(after.primaryObjectiveActions??[]).find(e=>e.owner===seat&&e.turn===P.cpTurn(before)&&before.active===seat&&e.unit===t.unit&&e.objective===t.objective&&e.mission===before.missions?.players?.[seat]?.primary);
   // Exact action start vs actual settled entry. For Sensor Sweep, require
   // selected marker and actual removal too, not just completed flag.
   const removal=next?.removal;
   const sensorRemoved=!!removal&&(before.sensorOperationMarkers??[]).some(m=>m.owner===removal.owner&&m.area===removal.area)&&
    !(after.sensorOperationMarkers??[]).some(m=>m.owner===removal.owner&&m.area===removal.area);
   if((prior&&prior.completed!==true||!prior&&event.action.type==='beginObjectiveMissionAction'&&event.actor===seat&&event.action.unit===t.unit&&event.action.objective===t.objective)&&next?.completed===true&&(!P.sensorMission(next.mission)||sensorRemoved))
    row=complete('actual matched mission settled; Sensor Sweep marker removal verified where applicable');
   else if(!prior&&next&&next.completed===undefined)row={...row,status:'started',reason:'actual matched mission start',observedVersion:event.version,observedStartVersion:event.version};
   else if(next?.completed===false||next&&after.interruptedUnitActions?.[t.unit]===next.turn){row={...row,status:'cancelled',reason:'actual mission interrupted or failed',observedVersion:event.version};reasons.add('mission-interrupted');}
  }
  // Only an exact matched single-target pending attack and actual wound loss,
  // not declaration, unrelated damage, a passed roll or speculative preview.
  if(t.kind==='attack'&&old.status!=='achieved'){
   const damage=matchedAttackDamage(before,after,t,seat,event);
   if(damage!==undefined&&damage>0)row=complete('actual matched single-pool attack result with target wound loss',{actualDamage:damage,observedResolutionVersion:event.version});
   else if(damage===0)row={...row,status:'cancelled',reason:'actual matched attack resolved without target wound loss',actualDamage:0,observedVersion:event.version,observedResolutionVersion:event.version};
  }
  if(t.kind==='attack'&&old.status!=='achieved'&&t.targetUnit&&!exactShot(before,t,seat)&&exactShot(after,t,seat))
   row={...row,status:'started',reason:'matched attack declared; not resolution',actualDamage:0,observedVersion:event.version,observedStartVersion:event.version};
  if(t.kind==='stage'&&event.actor===seat&&committedProgress(before,after,t,plan.turnPlan,seat)){
   row={...row,observedProgressVersion:event.version,observedVersion:event.version,
    reason:row.status==='achieved'?row.reason:'actual committed coherent Normal Move progress; goal not achieved'};
  }
  if(t.kind==='replace-holder'&&old.status==='achieved'&&row.status!=='achieved')reasons.add('handoff-lost');
  if(t.kind==='support'&&old.status==='achieved'&&row.status!=='achieved')reasons.add('support-lost');
  if(member(before,t.unit).length&&!member(after,t.unit).length)reasons.add('own-unit-unavailable');
  if(t.kind==='attack'&&t.targetUnit&&member(before,t.targetUnit).length&&!member(after,t.targetUnit).length)reasons.add('target-unavailable');
  if(t.objective!==undefined&&actualControl(before,prev,t.objective)!==actualControl(after,f,t.objective))reasons.add('objective-control-changed');
  if(row.status==='cancelled'&&row.reason==='deadline expired'&&old.status!=='cancelled')reasons.add('deadline-expired');
  if(before.active===seat&&(after.active!==seat||after.round!==before.round)&&t.deadline.round<=before.round&&
    !['achieved','cancelled'].includes(row.status)){row={...row,status:'cancelled',reason:'own-turn deadline passed',observedVersion:event.version};reasons.add('deadline-expired');}
  if(row.status!==old.status&&row.observedVersion!==event.version)row={...row,observedVersion:event.version};
  return row;
 });
 const tasks=applyDependencies(rows,queue.orderedIds);
 return {...queue,version:event.version,maskSha:contentHash(after),round:after.round,phase:after.phase,active:after.active,tasks,
   protectedUnits:protectedUnits(tasks),replanReasons:[...new Set([...queue.replanReasons,...reasons])].sort(stable)};
}
/** CP eligibility only from current authoritative candidate enumeration, never
 * CP count alone. This helper does not select/force spending or certify a
 * completed effect. Public-only offers are explicitly not engine-legality. */
export function taskCpEligibility(input:P.Snapshot,seat:P.Seat,task:PlannedTask,candidates:readonly Candidate[],reserveCP=0){
 const s=observePlayer(input,seat),cp=s.scores?.[seat]?.cp??0;
 const legal=candidates.flatMap(c=>{
  if(c.validation!=='engine'||c.action.type!=='useRosterStratagem'||!c.action.units.some(id=>unit(id)===(task.supportEffect?.targetUnit??task.unit))||task.supportEffect&&c.action.rule!==task.supportEffect.rule)return [];
  const a=c.action,payment=P.rosterStratagemPayments(s,seat,a.units,a.rule).find(p=>p.discount===a.discount);
  const cost=payment?Number(/^([0-9]+) CP/.exec(payment.label)?.[1]):NaN;
  return Number.isInteger(cost)&&cost>=0&&cost<=cp?[{action:a,cost,reserveAfter:cp-cost,withinReserve:cp-cost>=reserveCP}]:[];
 });
 return {cp,reserveCP,legal,eligible:legal.length>0};
}
/** Existing tactical executor always remains free to handle mandatory windows,
 * safety reactions, or legal alternatives. Advisory ordering only. */
export function taskExecutionAdvice(queue:TaskQueue,input:P.Snapshot){
 const s=observePlayer(input,queue.seat);
 if(contentHash(s)!==queue.maskSha)throw Error('stale task advice');
 const allowed=queue.replanReasons.length===0&&s.active===queue.seat&&!s.pending&&!s.proximityMove&&!s.fallBackInterruption&&!s.manualMovementDraft&&!s.proximityMoveDraft?.length;
 return {ready:allowed?queue.tasks.filter(r=>r.status==='ready'||r.status==='conditional').map(r=>r.task):[],protectedUnits:[...queue.protectedUnits],
  replanReasons:[...queue.replanReasons],fallbackToLegalExecutor:true as const};
}

/** Annotate actual engine-validated candidates with matching ready task IDs.
 * Order is advisory; return every original candidate/index, including public
 * windows and moves of protected holders, never suppress legal commands.
 * A movement-unit match is not proof of progress toward the goal. */
export function annotateTaskCandidates(queue:TaskQueue,input:P.Snapshot,candidates:readonly Candidate[]){
 const advice=taskExecutionAdvice(queue,input),ready=advice.ready;
 const protectedSet=new Set(advice.protectedUnits);
 return candidates.map((candidate,index)=>{
  const a=candidate.action;
  const moving=a.type==='reformUnit'&&!a.fightMove||a.type==='moveUnit'||a.type==='placeModel'||a.type==='rollAdvance';
  const movingUnit=moving&&'id' in a?unit(a.id):undefined;
  const match=candidate.validation==='engine'?ready.filter(t=>{
   if(movingUnit===t.unit&&['stage','capture','deny','hold','replace-holder','screen','deliver'].includes(t.kind))return !protectedSet.has(t.unit);
   if(a.type==='beginCleanse')return t.kind==='mission'&&t.missionKind==='cleanse'&&unit(a.unit)===t.unit&&a.objective===t.objective;
   if(a.type==='beginObjectiveMissionAction')return t.kind==='mission'&&t.missionKind!=='cleanse'&&unit(a.unit)===t.unit&&a.objective===t.objective;
   if(a.type==='proposeShot')return t.kind==='attack'&&unit(a.attacker)===t.unit&&!!t.targetUnit&&unit(a.target)===t.targetUnit&&
      (!t.rangedWitness||(a.mode!=='melee'&&currentRangedWitness(input,t,queue.seat)&&a.attacker===t.rangedWitness.attacker&&a.target===t.rangedWitness.target&&a.weapon===t.rangedWitness.weapon&&(a.weaponCount??1)===t.rangedWitness.weaponCount))&&
      !a.additionalWeapons?.length&&!a.splitTargets?.length&&!a.passenger&&!a.overwatch&&!a.attackOrder?.some(entry=>unit(entry.target)!==t.targetUnit);
   if(a.type==='rollMeleeAttacks')return t.kind==='attack'&&!t.rangedWitness&&unit(a.attacker)===t.unit&&!!t.targetUnit&&unit(a.target)===t.targetUnit;
   if(a.type==='rollCharge')return t.kind==='attack'&&!t.rangedWitness&&unit(a.id)===t.unit&&!!t.targetUnit&&
      (a.targets?.length===1?unit(a.targets[0])===t.targetUnit:!a.targets?.length&&!!a.target&&unit(a.target)===t.targetUnit);
   if(a.type==='useRosterStratagem'&&t.kind==='support'&&t.supportEffect)return a.rule===t.supportEffect.rule&&
      a.units.some(id=>unit(id)===t.supportEffect!.targetUnit);
   return false;
  }).map(t=>t.id):[];
  return {index,candidate,taskIds:match,protectedDeparture:!!movingUnit&&protectedSet.has(movingUnit),
    priority:match.length?ready.findIndex(t=>t.id===match[0]):null};
 });
}

type RankedTaskCandidate={candidate:Candidate;score:number;next?:P.Snapshot};
function soleHolderDeparture(before:P.Snapshot,after:P.Snapshot,seat:P.Seat,id:string,permittedObjective?:number){
 const a=controls(before),b=controls(after);
 return a.raw.some((c,i)=>i!==permittedObjective&&contributor(before,a,i,seat,id)&&
  new Set(c.contributing.filter(m=>m.startsWith(seat+'-')).map(unit)).size===1&&
  !contributor(after,b,i,seat,id));
}
function previewProgress(before:P.Snapshot,after:P.Snapshot,t:PlannedTask,seat:P.Seat){
 const a=placed(before,t.unit),b=placed(after,t.unit);
 if(!a.length||a.length!==b.length||a.some(m=>!b.some(n=>n.id===m.id))||!coherence(b)||
    P.invalidMovementPositions(after,new Set(b.map(m=>m.id))).length)return false;
 if(t.kind==='replace-holder'&&safeReplacement(after,controls(after),t,seat))return true;
 if(t.objective!==undefined&&contributor(after,controls(after),t.objective,seat,t.unit))return true;
 if(!t.target)return false;
 const gap=(m:typeof a[number])=>Math.hypot(m.position!.x-t.target!.x,m.position!.y-t.target!.y);
 return a.reduce((sum,m)=>sum+gap(m),0)>b.reduce((sum,m)=>sum+gap(m),0)+1e-6;
}
/** Conservative advisory guard for ordinary movement alternatives. No
 * mandatory/reaction/public-window command is suppressed. Actual current
 * holder protection is checked against a legal candidate preview only, never
 * committed to queue. Missing ordinary movement preview fails closed. */
export function preservesTaskObligations(input:P.Snapshot,queue:TaskQueue,entry:RankedTaskCandidate,tradeoff?:TradeoffEvidence){
 const s=observePlayer(input,queue.seat);if(contentHash(s)!==queue.maskSha)throw Error('stale task safety observation');
 const a=entry.candidate.action;
 if(entry.candidate.validation==='public-window'||entry.candidate.kind==='decision'||s.pending||s.proximityMove||s.fallBackInterruption||s.manualMovementDraft||s.proximityMoveDraft?.length||s.phase!==1)return true;
 const moving=a.type==='reformUnit'&&!a.fightMove||a.type==='moveUnit'||a.type==='placeModel'||a.type==='rollAdvance';
 if(!moving)return true;
 if(entry.candidate.validation!=='engine'||!entry.next||!('id' in a))return false;
 const after=observePlayer(entry.next,queue.seat),id=unit(a.id),f=controls(s),g=controls(after);
 const permitted=tradeoff?authorizedForwardObjectiveLoss(s,queue,tradeoff,entry):undefined;
 if(soleHolderDeparture(s,after,queue.seat,id,permitted))return false;
 for(const row of queue.tasks){
  const t=row.task;
  if(t.kind==='hold'&&t.objective!==undefined&&contributor(s,f,t.objective,queue.seat,t.unit)&&!contributor(after,g,t.objective,queue.seat,t.unit)){
   const replacement=queue.tasks.find(r=>r.task.kind==='replace-holder'&&r.task.releaseUnit===t.unit&&r.task.objective===t.objective&&r.status==='achieved');
   if(!replacement||!safeReplacement(after,g,replacement.task,queue.seat))return false;
  }
  if(t.kind==='replace-holder'&&t.releaseUnit===id&&row.status!=='achieved')return false;
  if(t.kind==='replace-holder'&&row.status==='achieved'&&!safeReplacement(after,g,t,queue.seat))return false;
 }
 return true;
}
/** Select a task-aligned recommendation from the *already ranked* engine
 * candidates, never performing a probe. Existing tactical executor may choose
 * any legal candidate, mandatory window or fallback. No predicted effect
 * changes the execution ledger. */
export function rankTaskCandidates<T extends RankedTaskCandidate>(input:P.Snapshot,queue:TaskQueue,ranked:readonly T[],tradeoff?:TradeoffEvidence):T|undefined{
 const s=observePlayer(input,queue.seat);
 // Explicit decision/public-window candidates take precedence even if no
 // pending field exists (e.g. mandatory round openings). Normal executor owns.
 if(ranked.some(r=>r.candidate.validation==='public-window'||r.candidate.kind==='decision'))return undefined;
 const rows=annotateTaskCandidates(queue,s,ranked.map(r=>r.candidate));
 const byId=new Map(queue.tasks.map(r=>[r.task.id,r.task]));
 const legal=rows.flatMap(r=>{
  const entry=ranked[r.index];if(r.priority===null||r.protectedDeparture||!Number.isFinite(entry.score)||!preservesTaskObligations(s,queue,entry,tradeoff))return [];
  const a=entry.candidate.action;
  if(a.type==='useRosterStratagem'&&!r.taskIds.some(id=>taskCpEligibility(s,queue.seat,byId.get(id)!,[entry.candidate],queue.reserveCP).legal.some(p=>p.withinReserve)))return [];
  const moving=a.type==='reformUnit'&&!a.fightMove||a.type==='moveUnit'||a.type==='placeModel'||a.type==='rollAdvance';
  if(moving){
   if(!entry.next||!('id' in a))return [];
   const after=observePlayer(entry.next,queue.seat);
   if(!r.taskIds.some(t=>previewProgress(s,after,byId.get(t)!,queue.seat)))return [];
  }
  return [{entry,priority:r.priority,index:r.index}];
 });
 legal.sort((a,b)=>a.priority-b.priority||b.entry.score-a.entry.score||a.index-b.index);
 return legal[0]?.entry;
}
