/** Per-seat experimental session for hierarchical intent and authoritative feedback.
 * Neither this object nor its planner enters the default or pinned-model policy.
 * One session is created per seat per game; previews never advance its ledger.
 */
import type {Seat,Snapshot} from '@techlab/protocol';
import {observePlayer} from './observation.ts';
import {contentHash,type PracticeEvent} from './simulator.ts';
import type {TurnPlan,UnitAssignment} from './strategy.ts';
import {buildHierarchicalPlans,chooseHierarchicalPlan,commitHierarchicalPlan,type BattleIntent,type PlanAlternative} from './hierarchical-strategy.ts';
import {createTaskQueue,observeTaskExecution,taskExecutionAdvice,type TaskQueue} from './task-execution.ts';

export type HierarchyTrace={version:number;alternative?:string;mode?:PlanAlternative['mode'];
 alternatives:{id:string;mode:PlanAlternative['mode'];assessment:PlanAlternative['assessment']}[];
 ready:string[];protectedUnits:string[];replanReasons:string[];
 status:'ordinary'|'no-source-supported-plan';changed?:boolean;selection?:'task'|'protected-alternative'|'baseline'|'deadline';completed:string[]};
export class HierarchySession {
 private intent?:BattleIntent;
 private plan?:PlanAlternative;
 private queue?:TaskQueue;
 private alternatives:HierarchyTrace['alternatives']=[];
 private lastReplan:string[]=[];
 private completions=new Map<string,number>();
 readonly seat:Seat;
 private firstAlternative?:string;
 readonly targetPackages:boolean;
 readonly forwardTradeoffs:boolean;
 /** Explicit initial alternative is a disclosed exercise seam, not model
  * admission. It must be one of the source-supported alternatives. */
 constructor(seat:Seat,initialAlternative?:string,options:{targetPackages?:true;forwardTradeoffs?:true}={}){
  this.seat=seat;this.firstAlternative=initialAlternative;this.targetPackages=options.targetPackages===true;this.forwardTradeoffs=options.forwardTradeoffs===true;
 }
 /** Call only on a fresh public observation and its real room version.
  * Existing task identity remains fixed throughout a compatible decision window.
  * Phase and concrete observed invalidations trigger a new comparison. */
 prepare(input:Snapshot,version:number,stopped?:()=>boolean):TaskQueue|undefined {
  if(!Number.isInteger(version)||version<1)throw Error('invalid hierarchy version');
  const s=observePlayer(input,this.seat);
  if(this.queue&&(this.queue.version!==version||this.queue.maskSha!==contentHash(s)))throw Error('hierarchy session has not observed the current accepted command');
  if(s.preBattle||s.finished||s.finalScoring||s.active!==this.seat)return;
  // Do not drop a genuinely started mission during movement/shooting/fight
  // transitions before its authoritative settlement. Wait for the actual
  // terminal effect; the ordinary executor handles all intervening windows.
  if(this.queue?.tasks.some(t=>t.status==='started'))return structuredClone(this.queue);
  if(this.queue&&!this.queue.replanReasons.length)return structuredClone(this.queue);
  this.lastReplan=this.queue?.replanReasons.slice()??[];
  const set=buildHierarchicalPlans(s,this.seat,this.intent,this.targetPackages?{targetPackages:true,stopped}:{});
  this.alternatives=set.alternatives.map(a=>({id:a.id,mode:a.mode,assessment:structuredClone(a.assessment)}));
  const selected=this.firstAlternative===undefined?chooseHierarchicalPlan(set):set.alternatives.find(a=>a.id===this.firstAlternative);
  if(this.firstAlternative!==undefined){
    if(!selected)throw Error('requested hierarchy exercise alternative is not supported by current observation');
    this.firstAlternative=undefined;
  }
  this.plan=selected?structuredClone(selected):undefined;
  this.intent=selected?commitHierarchicalPlan(set,selected.id):structuredClone(set.battle);
  this.queue=selected?createTaskQueue(selected,s,this.seat,version):undefined;
  return this.queue?structuredClone(this.queue):undefined;
 }
 /** Feed every accepted consecutive event, including opponent reactions.
  * Only the seat-specific visible before/after is read by the ledger. */
 observe(event:PracticeEvent):void {
  if(!this.queue||!this.plan)return;
  this.queue=observeTaskExecution(this.queue,this.plan,event);
  for(const row of this.queue.tasks)if(row.status==='achieved'&&row.observedVersion===event.version)
    this.completions.set(row.task.id,event.version);
 }
 /** Fresh tactical data with the committed task assignment only. Never use
  * the old plan's cached army strengths/objective state/CP/phase as current. */
 project(current:TurnPlan,input:Snapshot,queue:TaskQueue):TurnPlan{
  const s=observePlayer(input,this.seat);
  if(s.phase===0||s.pending||s.attackRollWindow||s.proximityMove||s.fallBackInterruption||s.manualMovementDraft||s.proximityMoveDraft?.length)return current;
  const advice=taskExecutionAdvice(queue,s);
  const map=new Map<string,typeof queue.tasks[number]['task']>();
  for(const t of advice.ready)if(!map.has(t.unit))map.set(t.unit,t);
  for(const row of queue.tasks)if(row.status==='achieved'&&row.task.kind==='hold'&&!map.has(row.task.unit))map.set(row.task.unit,row.task);
  if(!map.size)return current;
  return {...current,assignments:current.assignments.map(old=>{
    const t=map.get(old.unit);if(!t)return old;
    const objective=current.objectives.find(o=>o.objective===t.objective);
    const enemy=current.enemy.find(u=>u.unit===t.targetUnit);
    const task:UnitAssignment['task']=t.kind==='stage'||t.kind==='replace-holder'?'capture':t.kind==='attack'?(old.role==='fire-support'?'fire-support':'engage'):t.kind;
    return {...old,task,objective:t.objective,target:objective?.point??t.target??enemy?.centre??old.target,targetUnit:t.targetUnit,deadline:t.deadline,
      priority:objective?.priority??old.priority,explanation:'Committed hierarchy '+t.kind+': '+t.evidence.detail};
  })};
 }
 tradeoffEvidence(){
  if(!this.forwardTradeoffs||!this.plan||!this.queue)return;
  return structuredClone({homeObjectives:this.plan.evidence.homeObjectives,risksToCurrentControl:this.plan.evidence.risksToCurrentControl});
 }
 snapshot():TaskQueue|undefined{return this.queue?structuredClone(this.queue):undefined;}
 trace(version:number):HierarchyTrace{
  const q=this.queue;
  return {version,...(this.plan&&q?{alternative:this.plan.id,mode:this.plan.mode}:{}),
   alternatives:structuredClone(this.alternatives),ready:q?q.tasks.filter(t=>t.status==='ready'||t.status==='conditional').map(t=>t.task.id):[],
   protectedUnits:q?[...q.protectedUnits]:[],replanReasons:[...this.lastReplan],
   status:q?'ordinary':'no-source-supported-plan',completed:[...this.completions.keys()]};
 }
}
