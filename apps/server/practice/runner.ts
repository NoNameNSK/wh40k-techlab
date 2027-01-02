import {performance} from 'node:perf_hooks';
import type {Seat} from '@techlab/protocol';
import {decisionOwners,candidateCoverage} from './candidates.ts';
import {choosePracticeAction,type PracticePolicyOptions,type PracticeDecision} from './policy.ts';
import {bootstrapPractice,type PracticeScenario} from './scenarios.ts';
import {HierarchySession,type HierarchyTrace} from './hierarchical-session.ts';
import type {TaskQueue} from './task-execution.ts';
import {contentHash,replayTape,type PracticeSimulator,type PracticeEvent} from './simulator.ts';

export type PracticeRunOptions={
 seed:number;swap?:boolean;policies?:Partial<Record<Seat,PracticePolicyOptions>>;
 /** Development-only; each enabled seat receives a fresh per-game ledger. */
 hierarchySeats?:readonly Seat[];
 maxCommands?:number;maxGameMs?:number;
 onDecision?:(sim:PracticeSimulator,seat:Seat,decision:PracticeDecision)=>void|Promise<void>;
 onEvent?:(event:{version:number;actor:Seat;type:string;label:string})=>void|Promise<void>;
};
export type PracticeRunResult=Awaited<ReturnType<typeof runPracticeGame>>;
export async function runPracticeGame(scenario:PracticeScenario,opts:PracticeRunOptions){
 const coverage=candidateCoverage({1:scenario.seats[1].roster,2:scenario.seats[2].roster},{1:[scenario.seats[1].detachment],2:[scenario.seats[2].detachment]});
 if(!coverage.supported)throw Error('Unsupported practice scenario: '+coverage.issues.join('; '));
 const sim=await bootstrapPractice(scenario,opts.seed,opts.swap);
 const sessions=new Map<Seat,HierarchySession>((opts.hierarchySeats??[]).map(seat=>[seat,new HierarchySession(seat)]));
 if(opts.policies?.[1]?.hierarchy||opts.policies?.[2]?.hierarchy)throw Error('use fresh hierarchySeats for practice runs');
 const start=performance.now();const decisions:{seat:Seat;version:number;type:string;elapsedMs:number;fallback:boolean;simulations:number;explanation:string[];intentScored?:boolean;intentFallback?:boolean;intentResidual?:number;roleAllocationUsed?:'legacy'|'role-aware-candidate';hierarchyTrace?:HierarchyTrace;actualTaskLedger?:Partial<Record<Seat,TaskQueue>>}[]=[];
 let failure:string|undefined,illegal=0;
 for(let i=0;i<(opts.maxCommands??1500)&&!sim.finished;i++){
  if(performance.now()-start>(opts.maxGameMs??300000)){failure='game budget expired';break;}
  const owners=decisionOwners(sim.observe(1),{layouts:scenario.layouts,missionPack:scenario.missionPack});
  if(!owners.length){failure='no decision owner';break;}
  let seat:Seat=owners[0];
  // On simultaneous setup windows, each side independently sees its own
  // queued choice. Do not give the policy a combined full observation.
  if(owners.length>1)seat=owners.includes(sim.snapshot().active)?sim.snapshot().active:owners[0];
  const version=sim.version,observation=sim.observe(seat);
  const p=opts.policies?.[seat]??{};
  // The default planner stream is public and wholly independent of the
  // match seed. A sealed evaluation may supply its own separately fixed
  // plannerSeed; never derive a policy's seed from the game entropy.
  const session=sessions.get(seat);
  const decision=await choosePracticeAction(observation,seat,{...p,...(session?{hierarchy:{session,version}}:{}),layouts:scenario.layouts,missionPack:scenario.missionPack,plannerSeed:p.plannerSeed??0x50524143});
  if(!decision){const s=sim.snapshot();failure='no legal candidate: seat '+seat+' round '+s.round+' phase '+s.phase+' pending '+s.pending?.type+' keys '+Object.keys(s).join(',');break;}
  decisions.push({seat,version,type:decision.action.type,elapsedMs:decision.elapsedMs,fallback:decision.fallback,simulations:decision.simulations,explanation:decision.explanation,roleAllocationUsed:decision.roleAllocationUsed,...(decision.hierarchyTrace?{hierarchyTrace:decision.hierarchyTrace}:{}),...(decision.intentScored!==undefined?{intentScored:decision.intentScored,intentFallback:decision.intentFallback,intentResidual:decision.intentResidual}:{})});
  await opts.onDecision?.(sim,seat,decision);
  let event:PracticeEvent;
  try{event=await sim.dispatch(seat,decision.action,{version});}
  catch(error){illegal++;failure='rejected command '+JSON.stringify(decision.action)+': '+String(error);break;}
  try{
   for(const other of sessions.values())other.observe(event);
   const actualTaskLedger:Partial<Record<Seat,TaskQueue>>={};
   for(const [owner,other] of sessions){const ledger=other.snapshot();if(ledger)actualTaskLedger[owner]=ledger;}
   if(Object.keys(actualTaskLedger).length)decisions[decisions.length-1].actualTaskLedger=actualTaskLedger;
   await opts.onEvent?.({version:event.version,actor:seat,type:event.actionType??decision.action.type,label:event.label});
  }catch(error){failure='post-dispatch observation failed at accepted version '+event.version+': '+String(error);break;}
 }
 if(!sim.finished&&!failure)failure='command limit exceeded';
 const state=sim.snapshot();
 const tape=sim.tape();
 return {sim,finished:sim.finished,failure,illegal,decisions,state,tape,metrics:sim.metrics(),digest:contentHash(state)};
}
