/** Opt-in, public-state hierarchical plan construction. No engine commands,
 * private state, future outcomes, or policy/default mutation. A planned task
 * is an intention; only the existing authoritative executor may prove it. */
import * as P from '@techlab/protocol';
import {observePlayer} from './observation.ts';
import {rankVisibleTargetPackages,type TargetPackageReport,type PlannedRangedWitness} from './target-package-quality.ts';
import {buildTurnPlan,buildSoftCombatIntents,type TurnPlan,type UnitAssignment,type UnitRole,type UnitAnalysis,type ObjectivePlan,type SoftCombatTarget} from './strategy.ts';

export const HIERARCHY_VERSION='practice-hierarchy-v1' as const;
export type HierarchicalTaskKind='hold'|'replace-holder'|'stage'|'capture'|'deny'|'mission'|'attack'|'support'|'screen'|'deliver';
export type TaskStatus='ready'|'blocked'|'conditional'|'unknown'|'achieved';
export type TaskEvidenceKind='actual-contributor'|'actual-control'|'protocol-offer'|'range-los'|'charge-lower-bound'|'normal-contact-lower-bound'|'unknown';
export type HierarchicalTask={id:string;unit:string;kind:HierarchicalTaskKind;objective?:number;targetUnit?:string;dependencies:string[];deadline:UnitAssignment['deadline'];
  evidence:{kind:TaskEvidenceKind;detail:string};status:TaskStatus;contingency?:string;releaseUnit?:string;targetPoint?:{x:number;y:number;z?:number};
  rangedWitness?:PlannedRangedWitness;executionOrder?:number;markerOptions?:SensorMarkerIntent[];actionHint?:P.Command['action'];actionWindow?:{round:number;phase:2};};
export type SensorMarkerIntent={area:number;owner:P.Seat;point?:{x:number;y:number};presence:'ours-only'|'enemy-only'|'contested'|'empty'|'unknown';offer:'current'|'conditional'};
export type PlanMode='assault-interference'|'staging-capture'|'hold-response';
export type PlanAlternative={id:string;mode:PlanMode;turnPlan:TurnPlan;tasks:HierarchicalTask[];
  evidence:{homeObjectives:number[];uncoveredHome:number[];protectedHomeUnits:string[];targetWitnesses:SoftCombatTarget[];notes:string[];retainedOpportunity?:{unit:string;objective:number;deferredObjective?:number;forgoneTargets:string[]};
    risksToCurrentControl:{unit:string;objective:number;reason:string}[];
    targetPackage?:{targetUnit:string;pressure:TargetPackageReport['packages'][number]['pressure'];objectiveContribution:TargetPackageReport['packages'][number]['objectiveContribution'];protocolChecks:number;uncertainties:string[]}};
  assessment:{actualHome:number;homeGaps:number;missionOffers:number;conditionalMission:number;retainedMission:number;directCombat:number;conditionalCombat:number;heldForward:number;unknown:number};
  /** Semantic task identity, no speculative outcome or scalar VP prediction. */ semanticKey:string;continuityKey:string};
export type BattleIntent={version:typeof HIERARCHY_VERSION;seat:P.Seat;round:number;primary?:string;detachments:string[];faction?:string;roles:{unit:string;role:UnitRole}[];
  selected?:{mode:PlanMode;semanticKey:string;continuityKey:string;alternativeId:string;turnPlan:TurnPlan;tasks:HierarchicalTask[]}};
export type HierarchicalPlanSet={version:typeof HIERARCHY_VERSION;battle:BattleIntent;alternatives:PlanAlternative[];continuity:'new-turn'|'compatible'|'invalidated'|'no-prior';notes:string[]};
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const other=(seat:P.Seat):P.Seat=>seat===1?2:1;
const key=(a:string,b:string)=>a<b?-1:a>b?1:0;
const uniq=<T>(a:T[])=>[...new Set(a)];
const living=(s:P.Snapshot,seat:P.Seat,id?:string)=>(s.models??[]).filter(m=>m.owner===seat&&m.wounds>0&&m.position&&(!id||unit(m.id)===id));
function deadline(s:P.Snapshot,o?:ObjectivePlan):UnitAssignment['deadline']{
  return {round:o?.window==='next-command'?Math.min(5,s.round+1):s.round,phase:o?.window==='next-command'?0:4,window:o?.window??'turn-end'};
}
function makeTask(s:P.Snapshot,kind:HierarchicalTaskKind,u:string,evidence:TaskEvidenceKind,detail:string,status:TaskStatus,goal?:ObjectivePlan,targetUnit?:string,dependencies:string[]=[],contingency?:string):HierarchicalTask{
  return {id:`${s.round}:${kind}:${u}:${goal?.objective??targetUnit??'none'}`,unit:u,kind,...(goal?{objective:goal.objective}:{}),...(targetUnit?{targetUnit}:{}),dependencies:[...dependencies],deadline:deadline(s,goal),evidence:{kind:evidence,detail},status,...(contingency?{contingency}:{})};
}
function effective(s:P.Snapshot,idx:number,controls:ReturnType<typeof P.objectiveControlForState>){const saved=s.objectiveState?.[idx];return saved?.override?saved.override.controller:controls[idx]?.controller??saved?.secured??null;}
/** Optimistic contact lower bound for any positive-OC member; not a route,
 * coherency, formation, controller, advance, or action legality guarantee. */
function contact(s:P.Snapshot,seat:P.Seat,u:UnitAnalysis,o:ObjectivePlan){
  const goal=s.layout?.objectives[o.objective],members=living(s,seat,u.unit);
  if(!goal||!members.length||!u.oc||u.battleShocked)return 'unknown' as const;
  if(members.some(m=>!m.battleShocked&&m.oc>0&&P.modelInObjectiveRange(m,goal)))return 'present' as const;
  const ordinary=s.active===seat&&(s.phase===0||s.phase===1)&&!s.pending&&!s.preBattle&&!P.arrivalBlocksMovement(s,u.unit)&&!P.advanceFor(s,u.unit)&&!P.fallBackFor(s,u.unit)&&
    s.normalMoveCompleted?.[u.unit]!==P.movementPhaseKey(s)&&!members.some(m=>P.movementSpent(m,P.movementPhaseKey(s))>0||P.inMeleeRange(m,s.models??[]));
  if(!ordinary)return 'unknown' as const;
  const limit=Math.min(...members.map(m=>P.movementCharacteristic(s,m,true)));
  if(!Number.isFinite(limit)||limit<=0)return 'unknown' as const;
  const gap=Math.min(...members.filter(m=>!m.battleShocked&&m.oc>0).map(m=>Math.max(0,P.distanceToObjective(m,goal)-(P.objectiveAreas(goal).length?0:3))));
  return gap<=limit+1e-7?'lower-bound' as const:'unknown' as const;
}
function missionOffer(s:P.Snapshot,seat:P.Seat,id:string,o:ObjectivePlan){
  if(!o.action||o.action==='Guard'||s.active!==seat||s.phase!==2||s.pending||s.preBattle)return false;
  return o.action==='Cleanse'?P.cleanseOptions(s,seat,id).includes(o.objective):P.objectiveMissionActions(s,seat,id).some(x=>x.unit===id&&x.objective===o.objective&&x.name===o.action);
}
/** Terrain marker is not the objective marker. Record exact protocol area/owner
 * and current base contact; representative polygon point is NOT a waypoint. */
function markerIntents(s:P.Snapshot,seat:P.Seat,markers:{area:number;owner:P.Seat}[],offer:SensorMarkerIntent['offer']):SensorMarkerIntent[]{
  return markers.map(marker=>{const polygon=s.layout?.terrainAreas?.[marker.area];if(!polygon?.length)return {...marker,offer,presence:'unknown'};
    const present=(s.models??[]).filter(m=>m.position&&m.wounds>0&&P.touchesZone(m,m.position,m.angle??0,polygon));
    const ours=present.some(m=>m.owner===seat),theirs=present.some(m=>m.owner!==seat);
    return {...marker,offer,point:{x:polygon.reduce((sum,p)=>sum+p.x,0)/polygon.length,y:polygon.reduce((sum,p)=>sum+p.y,0)/polygon.length},presence:ours?theirs?'contested':'ours-only':theirs?'enemy-only':'empty'};});
}
function markerDecision(s:P.Snapshot,seat:P.Seat,options:SensorMarkerIntent[]):P.Command['action']|undefined{
  // Only an exact current protocol marker choice. With exactly two markers,
  // prefer leaving the one with actual uncontested own presence. No guess
  // when both/neither occupied or no choice yet; no claim of scoring.
  if(options.length!==2||options.some(o=>o.offer!=='current')||options[0].owner!==options[1].owner)return;
  const own=options.filter(o=>o.presence==='ours-only');if(own.length!==1)return;
  const remove=options.find(o=>o.area!==own[0].area);if(remove&&P.sensorSweepRemovalOptions(s,seat).some(o=>o.area===remove.area&&o.owner===remove.owner))return {type:'resolveSensorSweep',area:remove.area,owner:remove.owner};
}
function existingAssignment(base:TurnPlan,u:string){return base.assignments.find(a=>a.unit===u);}
function overrideAssignment(base:TurnPlan,t:HierarchicalTask):UnitAssignment|undefined{
  const old=existingAssignment(base,t.unit),o=base.objectives.find(x=>x.objective===t.objective);if(!old)return;
  const task:UnitAssignment['task']=t.kind==='stage'||t.kind==='replace-holder'?'capture':t.kind==='attack'?(old.role==='fire-support'?'fire-support':'engage'):t.kind;
  const target=t.targetUnit?base.enemy.find(e=>e.unit===t.targetUnit)?.centre:undefined;
  return {...old,task,objective:t.objective,target:o?.point??t.targetPoint??target??old.target,targetUnit:t.targetUnit,deadline:t.deadline,
    priority:Math.max(old.priority,o?.priority??0,t.kind==='hold'?8:0),explanation:`Hierarchy ${t.kind}: ${t.evidence.detail}`};
}
function projection(base:TurnPlan,tasks:HierarchicalTask[]){
  const by=new Map<string,HierarchicalTask>();
  for(const t of tasks)if(t.status!=='blocked'&&t.status!=='unknown'&&(!by.has(t.unit)||t.kind==='mission'&&t.status==='ready'&&t.evidence.kind==='protocol-offer'))by.set(t.unit,t);
  return {...base,assignments:base.assignments.map(a=>{const t=by.get(a.unit);return t?overrideAssignment(base,t)??a:a;})};
}
function continuityCore(tasks:HierarchicalTask[]){
  const missionUnits=new Set(tasks.filter(t=>t.kind==='mission').map(t=>t.unit)),attackUnits=new Set(tasks.filter(t=>t.kind==='attack').map(t=>t.unit));
  const main=tasks.flatMap(t=>{
    if(t.kind==='mission')return [`mission:${t.unit}:${t.objective}`];
    if(t.kind==='attack')return [`attack:${t.unit}:${t.targetUnit}`];
    if((t.kind==='stage'||t.kind==='capture'||t.kind==='deny')&&!missionUnits.has(t.unit)&&!attackUnits.has(t.unit))return [`goal:${t.unit}:${t.objective??t.targetUnit}`];
    return [];
  });
  return (main.length?uniq(main):tasks.filter(t=>t.kind==='hold').map(t=>`hold:${t.unit}:${t.objective}`)).sort().join('|');
}
function semantic(tasks:HierarchicalTask[]){return tasks.map(t=>`${t.kind}:${t.unit}:${t.objective??'-'}:${t.targetUnit??'-'}:${t.dependencies.join(',')}`).sort().join('|');}
function compareCandidate(a:{u:UnitAnalysis;contact:string},b:{u:UnitAnalysis;contact:string}){
  const role=(r:UnitRole)=>r==='holder'?3:r==='runner'?2:r==='screen'?1:0;
  return Number(b.contact==='present')-Number(a.contact==='present')||role(b.u.role)-role(a.u.role)||b.u.oc-a.u.oc||key(a.u.unit,b.u.unit);
}

export function buildHierarchicalPlans(input:P.Snapshot,seat:P.Seat,previous?:BattleIntent,options:{targetPackages?:true;stopped?:()=>boolean}={}):HierarchicalPlanSet{
  const s=observePlayer(input,seat),sameArmy=previous?.seat===seat&&previous.faction===s.armyFactions?.[seat]&&JSON.stringify(previous.detachments)===JSON.stringify(s.rosterDetachments?.[seat]??[]);
  const prior=sameArmy?previous?.selected?.turnPlan:undefined;
  const base=buildTurnPlan(s,seat,prior,'balanced','legacy'),notes:string[]=[];
  const battle:BattleIntent={version:HIERARCHY_VERSION,seat,round:s.round,primary:base.primary,detachments:[...base.detachments.own],faction:s.armyFactions?.[seat],roles:base.own.map(u=>({unit:u.unit,role:sameArmy?previous?.roles.find(r=>r.unit===u.unit)?.role??u.role:u.role}))};
  if(!s.firstPlayer||s.preBattle||s.finished||s.finalScoring||s.active!==seat){const retained=s.active!==seat&&sameArmy&&previous?.round===s.round&&previous.selected;return {version:HIERARCHY_VERSION,battle:{...battle,...(retained?{selected:structuredClone(previous!.selected)}:{})},alternatives:[],continuity:retained?'compatible':'invalidated',notes:['Own ordinary turn not established; suspend task queue, no forced response.']};}
  const controls=P.objectiveControlForState(s),home=base.objectives.filter(o=>o.territory==='home'),protectedUnits=new Set<string>(),common:HierarchicalTask[]=[],uncovered:number[]=[];
  const own=base.own.filter(u=>u.living&&u.board),already=new Set<string>();
  const candidates=(o:ObjectivePlan,exclude:Set<string>)=>own.filter(u=>!exclude.has(u.unit)&&u.oc>0&&!u.battleShocked).map(u=>({u,contact:contact(s,seat,u,o)})).filter(c=>c.contact!=='unknown').sort(compareCandidate);
  const sourceContributors=(o:ObjectivePlan,cs=controls)=>uniq((cs[o.objective]?.contributing??[]).flatMap(id=>living(s,seat,unit(id)).some(m=>m.id===id)?[unit(id)]:[])).sort(key);
  const homeContributors=uniq(home.flatMap(o=>sourceContributors(o)));
  const preserved=base.objectives.filter(o=>effective(s,o.objective,controls)===seat&&sourceContributors(o).length>0);
  // Static removal witness, not a movement preview: recalculate actual engine
  // objective control/auras with proposed leavers off-board simultaneously.
  // A release is conditional on rechecking this predicate at actual execution.
  const release=new Set<string>(),handoffs=new Map<string,{goal:ObjectivePlan;successor:string}[]>();
  const preference=(id:string)=>{const u=own.find(x=>x.unit===id);return u?.role==='fire-support'||u?.role==='assault'?2:u?.role==='runner'||u?.role==='screen'?1:0;};
  const without=(ids:Set<string>)=>({...s,models:(s.models??[]).map(m=>ids.has(unit(m.id))&&m.owner===seat?{...m,position:null}:m)});
  for(const id of homeContributors.slice().sort((a,b)=>preference(b)-preference(a)||key(a,b))){
    if(home.some(o=>sourceContributors(o).includes(id)&&effective(s,o.objective,controls)!==seat))continue;
    const proposal=new Set([...release,id]),absent=without(proposal),cs=P.objectiveControlForState(absent);
    if(preserved.every(o=>effective(absent,o.objective,cs)===seat&&(cs[o.objective]?.contributing??[]).some(m=>!proposal.has(unit(m))&&living(absent,seat,unit(m)).some(x=>x.id===m))))release.add(id);
  }
  for(const id of release){const obligations=home.filter(o=>sourceContributors(o).includes(id)).map(goal=>({goal,successor:sourceContributors(goal).find(u=>!release.has(u))!}));
    if(obligations.every(o=>o.successor))handoffs.set(id,obligations);else release.delete(id);
  }
  for(const o of home){
    const contributors=sourceContributors(o).filter(u=>!release.has(u));
    for(const u of contributors){protectedUnits.add(u);already.add(u);common.push(makeTask(s,'hold',u,'actual-contributor','Actual living objective contributor; retain until verified replacement/control.',effective(s,o.objective,controls)===seat?'ready':'conditional',o,undefined,[],'If lost, activate feasible replacement; no automatic departure.'));}
    if(effective(s,o.objective,controls)!==seat||!contributors.length){
      uncovered.push(o.objective);const replacement=candidates(o,already)[0];
      if(replacement){const u=replacement.u.unit;already.add(u);protectedUnits.add(u);common.push(makeTask(s,'replace-holder',u,replacement.contact==='present'?'actual-control':'normal-contact-lower-bound','Re-establish home contributor/control; verify exact route and effective control before considering release.',replacement.contact==='present'?'ready':'conditional',o,undefined,[],'No viable replacement leaves home gap unknown.'));}
      else notes.push(`Home ${o.objective} lacks actual contributor/control and no bounded replacement witness.`);
    }
  }
  const commonUsed=new Set(already),alts:PlanAlternative[]=[];
  let packageReport:TargetPackageReport|undefined;
  function add(mode:PlanMode,extra:HierarchicalTask[],witnesses:SoftCombatTarget[]=[],extraNotes:string[]=[],retainedOpportunity?:PlanAlternative['evidence']['retainedOpportunity']){
    if(!extra.length&&!common.length)return;
    const handoffTasks:HierarchicalTask[]=[],conditionalExtra=extra.map(t=>{
      const obligations=handoffs.get(t.unit);if(!obligations||t.kind==='hold')return t;
      if(t.dependencies.length)return t; // upstream staging already carries handoff dependency
      const deps:string[]=[];
      for(const {goal,successor} of obligations){const r=makeTask(s,'replace-holder',successor,'actual-contributor','Successor already contributes; static removal retains effective control, exact execution recheck required.','conditional',goal,undefined,[],'Do not release old holder before actual successor/control recheck.');r.releaseUnit=t.unit;r.id+=`:${t.unit}`;if(!handoffTasks.some(x=>x.id===r.id))handoffTasks.push(r);deps.push(r.id);}
      return {...t,status:'blocked' as const,dependencies:[...t.dependencies,...deps],contingency:'Release only after actual home replacement/control proof; otherwise hold.'};
    });
    // Keep all not-yet-released contributors in the tactical projection.
    const risksToCurrentControl=extra.flatMap(t=>t.kind==='hold'||t.kind==='mission'?[]:preserved.filter(o=>sourceContributors(o).length===1&&sourceContributors(o)[0]===t.unit&&t.objective!==o.objective).map(o=>({unit:t.unit,objective:o.objective,reason:'Sole actual current contributor: alternative action may abandon current control; no withdrawal or loss claimed.'})));
    const retained:HierarchicalTask[]=[];for(const u of release){const obligations=handoffs.get(u);if(!obligations?.length)continue;const goal=obligations[0].goal;retained.push(makeTask(s,'hold',u,'actual-contributor','Maintain current home contribution until verified release dependency.','ready',goal));}
    const tasks=[...common,...retained,...handoffTasks,...conditionalExtra],semanticKey=semantic(tasks);if(alts.some(a=>a.semanticKey===semanticKey))return;
    const heldForward=new Set(tasks.filter(t=>t.kind==='hold'&&t.objective!==undefined&&!home.some(o=>o.objective===t.objective)&&t.evidence.kind==='actual-contributor').map(t=>t.objective)).size;
    const rankedPackage=packageReport?.complete?packageReport.packages.find(p=>witnesses.some(w=>w.targetUnit===p.targetUnit)):undefined;
    alts.push({id:`${s.round}:${mode}`,mode,turnPlan:projection(base,tasks),tasks,
      evidence:{homeObjectives:home.map(o=>o.objective),uncoveredHome:[...uncovered],protectedHomeUnits:[...protectedUnits].sort(key),targetWitnesses:structuredClone(witnesses),notes:[...notes,...extraNotes],risksToCurrentControl,...(rankedPackage?{targetPackage:{targetUnit:rankedPackage.targetUnit,pressure:rankedPackage.pressure,
        objectiveContribution:rankedPackage.objectiveContribution,protocolChecks:packageReport!.protocolChecks,uncertainties:rankedPackage.uncertainties}}:{}),...(retainedOpportunity?{retainedOpportunity}:{})},
      assessment:{actualHome:home.length-uncovered.length,homeGaps:uncovered.length,missionOffers:tasks.filter(t=>t.kind==='mission'&&t.evidence.kind==='protocol-offer').length,
        conditionalMission:tasks.filter(t=>t.kind==='mission'&&t.status==='conditional').length,retainedMission:retainedOpportunity?1:0,directCombat:witnesses.filter(w=>w.feasibility==='observed-range-los').length,
        conditionalCombat:witnesses.filter(w=>w.feasibility!=='observed-range-los').length,heldForward,unknown:tasks.filter(t=>t.status==='unknown').length+uncovered.filter(o=>!common.some(t=>t.kind==='replace-holder'&&t.objective===o)).length},semanticKey,continuityKey:continuityCore(tasks)});
  }
  // Mission-first alternative: one concrete non-home goal, no unproven
  // future route. Stage/capture prerequisite precedes mission declaration.
  const remembered=sameArmy&&previous?.round===s.round?previous.selected:undefined;
  const rememberedGoal=remembered?.mode==='staging-capture'||remembered?.mode==='hold-response'?remembered.tasks.find(t=>t.kind==='mission')??remembered.tasks.find(t=>t.kind==='stage'||t.kind==='capture'||t.kind==='deny'):undefined;
  const forward=base.objectives.filter(o=>o.territory!=='home'&&o.priority>.1).sort((a,b)=>Number(b.objective===rememberedGoal?.objective)-Number(a.objective===rememberedGoal?.objective)||Number(!!b.action)-Number(!!a.action)||b.priority-a.priority||a.objective-b.objective);
  for(const o of forward){
    const ready=own.filter(u=>!commonUsed.has(u.unit)&&missionOffer(s,seat,u.unit,o)).sort((a,b)=>Number(b.unit===rememberedGoal?.unit)-Number(a.unit===rememberedGoal?.unit)||key(a.unit,b.unit));
    if(ready.length){add('staging-capture',[makeTask(s,'mission',ready[0].unit,'protocol-offer',`Current ${o.action} protocol offer; requires actual authority/settlement.`, 'ready',o)]);break;}
    const available=candidates(o,commonUsed),c=available.find(x=>o.objective===rememberedGoal?.objective&&x.u.unit===rememberedGoal?.unit)??available[0];if(!c)continue;
    if(c.contact==='present'&&effective(s,o.objective,controls)===seat&&(!o.action||s.phase>=2))continue;
    if(s.phase>2)continue;
    const id=c.u.unit,kind=effective(s,o.objective,controls)===other(seat)?'deny':'capture';
    const first=makeTask(s,c.contact==='present'?kind:'stage',id,c.contact==='present'?'actual-control':'normal-contact-lower-bound',c.contact==='present'?'Present objective contact; effective control and competing OC still authoritative.':'Optimistic normal movement contact only; route/formation/control unproved.','conditional',o);
    const extra=[first];
    if(o.action&&o.action!=='Guard'&&s.phase<2)extra.push(makeTask(s,'mission',id,'unknown',`Recheck ${o.action} after actual contact/control and in exact phase.`, 'conditional',o,undefined,[first.id],'If not offered, keep objective task or replan.'));
    add('staging-capture',extra);break;
  }
  // Combat package from observed public target/weapon witnesses only. Prefer
  // two distinct source units against one target; never invent hit/damage.
  // SoftCombatIntent emits only own Movement-phase witnesses. Outside it,
  // preserve unknown rather than infer later attack eligibility.
  const rememberedTarget=remembered?.mode==='assault-interference'?remembered.tasks.find(t=>t.kind==='attack')?.targetUnit:undefined;
  const tacticalBase={...base,focusTargets:uniq([...(rememberedTarget?[rememberedTarget]:[]),...base.focusTargets])};
  const intents=buildSoftCombatIntents(s,seat,tacticalBase).filter(i=>!commonUsed.has(i.unit));
  const links=intents.flatMap(i=>i.targets.filter(w=>w.feasibility!=='unavailable'&&w.feasibility!=='later-own-move-lower-bound').map(w=>({u:i.unit,w})));
  if(options.targetPackages&&s.phase===2&&!s.pending&&!options.stopped?.()){
    packageReport=rankVisibleTargetPackages(s,seat,tacticalBase,{reservedUnits:[...commonUsed],stopped:options.stopped});
    if(packageReport.complete&&packageReport.packages.length){
      for(const pkg of packageReport.packages)for(const link of pkg.links)links.push({u:link.unit,w:link.witness});
    }
  }
  if(s.phase===2&&!s.pending&&!(packageReport?.complete&&packageReport.packages.length)&&(!options.targetPackages||!options.stopped?.())){
    // Actual current public range/LOS witness, not declaration permission or
    // future damage. Conservative ordinary restrictions; no inferred Indirect.
    const models=(s.models??[]).filter(m=>m.position&&m.wounds>0);
    for(const u of own.filter(u=>!commonUsed.has(u.unit))){
      const members=living(s,seat,u.unit);if(P.timedShootingBan(s,u.unit)||s.lastRangedAttackTurn?.[u.unit]===P.cpTurn(s)||P.unitStartedAction(s,u.unit)||members.some(m=>P.inMeleeRange(m,models)))continue;
      const targets=tacticalBase.focusTargets.slice(0,6);
      for(const targetUnit of targets){let witness:SoftCombatTarget|undefined;
        for(const source of members.slice(0,3)){if(P.fallBackFor(s,u.unit)&&!P.canShootAfterRetreat(s,source))continue;const profile=P.boardModelProfile(s,source);
          const targets=models.filter(m=>m.owner!==seat&&unit(m.id)===targetUnit).sort((a,b)=>P.baseDistance(source,a)-P.baseDistance(source,b)||key(a.id,b.id)).slice(0,2);
          for(const target of targets){for(const [weapon,w] of (profile?.weapons??[]).entries()){if(!w.count||w.range===null||!P.supportsAutomaticShooting(w)||P.advanceFor(s,u.unit)&&!w.keywords.some(k=>k.toLowerCase()==='assault')||P.baseDistance(source,target)>w.range+1e-7||!P.visibleToShooter(s,source,target))continue;
              witness={targetUnit,sourceModel:source.id,targetModel:target.id,weapon,kind:'ranged',printedRange:w.range,feasibility:'observed-range-los'};break;}if(witness)break;}if(witness)break;}
        if(witness)links.push({u:u.unit,w:witness});
      }
    }
  }
  const targetKeys=uniq(links.map(l=>l.w.targetUnit));
  const qualityOrder=new Map((packageReport?.complete?packageReport.packages:[]).map((p,i)=>[p.targetUnit,i]));
  const targetRanks=targetKeys.map(t=>({t,links:links.filter(l=>l.w.targetUnit===t),interference:base.objectives.some(o=>effective(s,o.objective,controls)===other(seat)&&(controls[o.objective]?.contributing??[]).some(id=>unit(id)===t))})).sort((a,b)=>(qualityOrder.get(a.t)??Infinity)-(qualityOrder.get(b.t)??Infinity)||Number(b.t===rememberedTarget)-Number(a.t===rememberedTarget)||Number(b.interference)-Number(a.interference)||uniq(b.links.map(l=>l.u)).length-uniq(a.links.map(l=>l.u)).length||key(a.t,b.t));
  if(targetRanks.length){
    const target=targetRanks[0],rememberedUnits=new Set(remembered?.tasks.filter(t=>t.kind==='attack').map(t=>t.unit)??[]),chosen=target.links.filter((l,i,a)=>a.findIndex(x=>x.u===l.u)===i).sort((a,b)=>qualityOrder.has(target.t)?0:Number(rememberedUnits.has(b.u))-Number(rememberedUnits.has(a.u))||key(a.u,b.u)).slice(0,2),tasks:HierarchicalTask[]=[];
    for(const [index,{u,w}] of chosen.entries()){
      const now=w.feasibility==='observed-range-los',charge=w.feasibility==='charge-target-lower-bound';
      const deps:string[]=[];
      if(!now&&!charge){const st=makeTask(s,'stage',u,'normal-contact-lower-bound','Move toward printed target range lower bound; exact route and firing lane not known.','conditional',undefined,w.targetUnit);st.targetPoint=(s.models??[]).find(m=>m.id===w.targetModel)?.position??undefined;tasks.push(st);deps.push(st.id);}
      const attack=makeTask(s,'attack',u,now?'range-los':charge?'charge-lower-bound':'unknown',now?'Observed printed range and sight lane; actual attack eligibility later must be checked.':charge?'Current public charge-target lower bound, not a successful charge.':'Attack only after verified staging and current legal target.', 'conditional',undefined,w.targetUnit,deps,'If target disappears or is inaccessible, replan; never force attack.');attack.targetPoint=(s.models??[]).find(m=>m.id===w.targetModel)?.position??undefined;
      const packageLink=packageReport?.complete?packageReport.packages.find(p=>p.targetUnit===w.targetUnit)?.links.find(l=>l.unit===u&&l.witness.sourceModel===w.sourceModel&&l.witness.weapon===w.weapon):undefined;
      if(packageLink&&w.kind==='ranged'){
        attack.rangedWitness={attacker:w.sourceModel,target:w.targetModel,weapon:w.weapon,weaponName:packageLink.weaponName,weaponCount:packageLink.printedCopies};
        attack.executionOrder=index;
      }
      tasks.push(attack);
    }
    add('assault-interference',tasks,chosen.map(x=>x.w),[target.interference?'Visible target currently contributes to enemy controlled objective; removal effect unknown.':'Shared combat target; mission interference not established.']);
  }
  // Hold alternative: retain real forward contributors instead of sending
  // them to remote objectives. Skip if no distinct concrete coverage task.
  const holds:HierarchicalTask[]=[],used=new Set([...commonUsed,...release]);
  for(const o of forward.filter(o=>effective(s,o.objective,controls)===seat))for(const u of uniq((controls[o.objective]?.contributing??[]).map(unit)).sort(key)){
    if(used.has(u)||!own.some(x=>x.unit===u))continue;used.add(u);holds.push(makeTask(s,'hold',u,'actual-contributor','Current real forward contributor; retain pending response; no inferred VP.', 'ready',o));
  }
  // Retain and exploit: the sole actual forward contributor is a real
  // mission opportunity, distinct from assigning it to an unheld marker.
  // The retained actor stays in place until actual offer/settlement, and any
  // deferred alternative is recorded rather than scored as guaranteed VP.
  const liveRemoval=P.sensorSweepRemovalOptions(s,seat),removalEntry=liveRemoval.length?s.primaryObjectiveActions?.find(e=>P.sensorSweepCompletion(s,seat,e)):undefined;
  if(removalEntry&&!holds.some(h=>h.unit===removalEntry.unit&&h.objective===removalEntry.objective)){const goal=base.objectives.find(o=>o.objective===removalEntry.objective);if(goal)holds.push(makeTask(s,'hold',removalEntry.unit,'actual-contributor','Actual Sensor Sweep completion contributor; preserve through removal window.','ready',goal));}
  const retainedCandidates=holds.flatMap(h=>{const originalGoal=base.objectives.find(o=>o.objective===h.objective),u=own.find(x=>x.unit===h.unit),isRemoval=removalEntry?.unit===h.unit&&removalEntry?.objective===h.objective;
    const goal=isRemoval&&originalGoal?{...originalGoal,action:'Sensor Sweep'}:originalGoal;if(!goal?.action||goal.action==='Guard'||!u)return [];
    const current=missionOffer(s,seat,u.unit,goal);
    const sensor=goal.action==='Sensor Sweep'&&P.sensorMission(base.primary);
    const actualEntry=s.primaryObjectiveActions?.find(e=>e.owner===seat&&e.unit===u.unit&&e.objective===goal.objective&&e.turn===P.cpTurn(s)&&!e.completed);
    const removal=sensor&&actualEntry&&P.sensorSweepCompletion(s,seat,actualEntry)?P.sensorSweepRemovalOptions(s,seat):[];
    const eligibleFuture=s.phase<2&&!s.pending&&P.unitHasCurrentPositiveOC(s,seat,u.unit)&&!u.battleShocked&&!P.unitStartedAction(s,u.unit)&&!P.missionActionAttackDeclared(s,u.unit)&&!P.advanceFor(s,u.unit)&&!P.fallBackFor(s,u.unit)&&(!sensor||(s.sensorOperationMarkers?.length??0)>=2);
    return current||eligibleFuture||removal.length?[{h,goal,u,current,removal,sensor}]:[];
  }).sort((a,b)=>Number(b.current||b.removal.length>0)-Number(a.current||a.removal.length>0)||Number(b.u.unit===rememberedGoal?.unit&&b.goal.objective===rememberedGoal?.objective)-Number(a.u.unit===rememberedGoal?.unit&&a.goal.objective===rememberedGoal?.objective)||b.goal.priority-a.goal.priority||key(a.u.unit,b.u.unit));
  const retained=retainedCandidates[0];
  if(retained){const {h,goal,u,current,removal,sensor}=retained,actualRemoval=removal.length>0;
    const offer=current||actualRemoval;
    const m=makeTask(s,'mission',u.unit,offer?'protocol-offer':'actual-contributor',actualRemoval?'Actual Sensor Sweep removal window; choose only exact offered terrain area/owner.':current?`Current ${goal.action} protocol offer from actual retained contributor; settlement unproven.`:`Actual contributor controls ${goal.objective}; retain for conditional ${goal.action} at own Shooting. No future offer assumed.`,offer?'ready':'conditional',goal,undefined,offer?[]:[h.id],'If control/eligibility is lost, do not force mission; replan.');
    m.actionWindow={round:s.round,phase:2};if(sensor){m.markerOptions=markerIntents(s,seat,actualRemoval?removal:s.sensorOperationMarkers??[],actualRemoval?'current':'conditional');if(actualRemoval)m.actionHint=markerDecision(s,seat,m.markerOptions);}
    const old=existingAssignment(base,u.unit),forgoneTargets=uniq(links.filter(l=>l.u===u.unit).map(l=>l.w.targetUnit));
    // A distinct combat unit may keep a concrete public firing lane while
    // the holder acts. No invented buff, legal shot, damage or rescue claim.
    const supportLink=links.find(l=>l.u!==u.unit&&!holds.some(x=>x.unit===l.u)&&l.w.feasibility==='observed-range-los');
    const support:HierarchicalTask[]=[];if(supportLink){const w=supportLink.w,t=makeTask(s,'support',supportLink.u,'range-los','Distinct unit has observed printed range and LOS to exact target; independent combat cover, not proof of protecting mission or legal declaration.','conditional',undefined,w.targetUnit,[],'Recheck actual shooting proposal; do not spend retained mission actor.');t.targetPoint=(s.models??[]).find(x=>x.id===w.targetModel)?.position??undefined;support.push(t);}
    add('hold-response',[...holds,m,...support],supportLink?[supportLink.w]:[],['Retaining the current objective contributor foregoes its alternative movement/attack until mission is settled or invalidated.'],{unit:u.unit,objective:goal.objective,...(old?.objective!==undefined&&old.objective!==goal.objective?{deferredObjective:old.objective}:{}),forgoneTargets});
  }else add('hold-response',holds);
  const continuity=!sameArmy||!previous?.selected?'no-prior':previous.round!==s.round?'new-turn':alts.some(a=>a.mode===previous.selected!.mode&&(a.semanticKey===previous.selected!.semanticKey||a.continuityKey===previous.selected!.continuityKey))?'compatible':'invalidated';
  if(!alts.length)notes.push('No distinct source-supported alternative; retain incumbent rather than invent an objective or attack.');
  return {version:HIERARCHY_VERSION,battle:{...battle,...(continuity==='compatible'?{selected:structuredClone(previous!.selected)}:{})},alternatives:alts,continuity,notes};
}
/** Bounded source-visible lexicographic comparison, NOT learned strength or
 * expected VP. Retain compatible committed plan; choose alternatives on real
 * offer/coverage/target witnesses and posture, not speculative casualty value. */
export function chooseHierarchicalPlan(set:HierarchicalPlanSet){
  const old=set.battle.selected;if(set.continuity==='compatible'&&old){const same=set.alternatives.find(a=>a.mode===old.mode&&(a.semanticKey===old.semanticKey||a.continuityKey===old.continuityKey));if(same)return same;}
  const band=(a:PlanAlternative)=>a.turnPlan.posture==='protect-lead'?[a.assessment.heldForward,a.assessment.missionOffers,a.assessment.retainedMission,a.assessment.directCombat,a.assessment.conditionalMission]:[a.assessment.missionOffers,a.assessment.retainedMission,a.assessment.directCombat,a.assessment.conditionalMission,a.assessment.conditionalCombat,a.assessment.heldForward];
  return set.alternatives.slice().sort((a,b)=>a.assessment.homeGaps-b.assessment.homeGaps||(()=>{const x=band(a),y=band(b);for(let i=0;i<x.length;i++)if(x[i]!==y[i])return y[i]-x[i];return 0;})()||a.assessment.unknown-b.assessment.unknown||key(a.id,b.id))[0];
}
export function commitHierarchicalPlan(set:HierarchicalPlanSet,alternativeId:string):BattleIntent{
  const selection=set.alternatives.find(a=>a.id===alternativeId);if(!selection)throw Error('Unknown hierarchy alternative');
  return structuredClone({...set.battle,selected:{mode:selection.mode,semanticKey:selection.semanticKey,continuityKey:selection.continuityKey,alternativeId:selection.id,turnPlan:selection.turnPlan,tasks:selection.tasks}});
}
/** Future actual branch probe contract: every alternative has same public
 * origin and fixed comparable endpoint. No simulated outputs asserted here. */
export function nextHierarchyProbeRequests(set:HierarchicalPlanSet){return set.alternatives.map(a=>({alternativeId:a.id,firstTasks:a.tasks.filter(t=>t.dependencies.length===0&&t.status!=='unknown'&&t.status!=='blocked').map(t=>t.id),turnPlan:structuredClone(a.turnPlan),endpoint:'first actual own-turn-end and subsequent opponent-turn-end common boundary; censor if incomplete' as const,responsePolicy:'masked-current-incumbent' as const}));}
