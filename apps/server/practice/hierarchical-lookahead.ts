/** Development exercise only: compare genuinely distinct plans from the
 * same accepted source and an equal finite next-phase envelope. No result
 * becomes a default policy or learned label merely because it scored VP.
 * No planner receives a simulator, authoritative snapshot or future tape. */
import {performance} from 'node:perf_hooks';
import type {Seat} from '@techlab/protocol';
import {objectiveControlForState} from '@techlab/protocol';
import {choosePracticeAction} from './policy.ts';
import {HierarchySession} from './hierarchical-session.ts';
import {buildHierarchicalPlans} from './hierarchical-strategy.ts';
import {decisionOwners} from './candidates.ts';
import {contentHash,replayTape,type PracticeSimulator} from './simulator.ts';

export type HierarchyProbeOptions={seed:number;plannerSeed:number;maxCommands:number;maxSimulations:number;targetPackages?:true;onlyAlternative?:string};
const ownerUnit=(id:string)=>id.split('-').slice(0,2).join('-');
function publicFacts(sim:PracticeSimulator,seat:Seat){
 const s=sim.observe(seat),units=new Map<string,number>();
 for(const m of s.models??[])units.set(ownerUnit(m.id),(units.get(ownerUnit(m.id))??0)+Math.max(0,m.wounds));
 return {cp:s.scores?.[seat]?.cp??0,primaryActions:(s.primaryObjectiveActions??[]).filter(a=>a.owner===seat),
  sensorMarkers:s.sensorOperationMarkers??[],woundsByPublicUnit:Object.fromEntries(units)};
}
function visibleControl(sim:PracticeSimulator,seat:Seat){
 const s=sim.observe(seat),raw=objectiveControlForState(s,false),rule=objectiveControlForState(s);
 return raw.map((x,i)=>({objective:i,raw:x.controller,effective:s.objectiveState?.[i]?.override?s.objectiveState[i].override.controller:rule[i]?.controller??s.objectiveState?.[i]?.secured??null,
  contributors:[...new Set(x.contributing.filter(m=>m.startsWith(seat+'-')).map(ownerUnit))]}));
}
/** Uses actual referee dispatches on isolated forks, not policy previews.
 * Each arm ends at the same next-phase boundary or explicitly censors. Same
 * independent seed is a reproducible input, not a promise of equal dice when
 * action trajectories diverge. Outcomes remain vector-valued observations. */
export async function compareHierarchyPhasePlans(source:PracticeSimulator,seat:Seat,opts:HierarchyProbeOptions){
 if(!Number.isInteger(opts.seed)||!Number.isInteger(opts.plannerSeed)||!Number.isInteger(opts.maxCommands)||opts.maxCommands<1||
   !Number.isInteger(opts.maxSimulations)||opts.maxSimulations<1||opts.maxCommands>32)throw Error('invalid bounded hierarchy exercise');
 const initial=source.observe(seat),origin=contentHash(source.snapshot()),version=source.version;
 if(initial.active!==seat||initial.preBattle||!initial.firstPlayer||initial.finished||initial.finalScoring||initial.pending||
   initial.attackRollWindow||initial.proximityMove||initial.fallBackInterruption||initial.manualMovementDraft||initial.proximityMoveDraft?.length||
   (initial.phase!==1&&initial.phase!==2))throw Error('requires ordinary public own Movement or Shooting boundary');
 const available=buildHierarchicalPlans(initial,seat,undefined,opts.targetPackages?{targetPackages:true}:{}).alternatives;
 const alternatives=opts.onlyAlternative?available.filter(a=>a.id===opts.onlyAlternative):available;
 if(opts.onlyAlternative&&!alternatives.length)throw Error('requested comparison alternative unavailable');
 const startControl=visibleControl(source,seat),startFacts=publicFacts(source,seat);
 const arms=[];
 for(const alternative of alternatives){
  const sim=source.fork(opts.seed),session=new HierarchySession(seat,alternative.id,opts.targetPackages?{targetPackages:true}:{}),events=[];
  let failure:string|undefined,illegal=0,fallback=0;
  const started=performance.now();
  for(let i=0;i<opts.maxCommands;i++){
   const s=sim.observe(seat);
   if(sim.finished||s.round!==initial.round||s.active!==seat||s.phase!==initial.phase)break;
   const cfg={layouts:sim.config.layouts,missionPack:sim.config.missionPack};
   const owners=decisionOwners(s,cfg);
   if(!owners.length){failure='no decision owner';break;}
   const actor=owners.includes(s.active)?s.active:owners[0],v=sim.version,view=sim.observe(actor);
   const before=publicFacts(sim,seat),t=performance.now(),decision=await choosePracticeAction(view,actor,{...cfg,clock:()=>0,maxSimulations:opts.maxSimulations,
    plannerSeed:opts.plannerSeed,...(actor===seat?{hierarchy:{session,version:v}}:{})});
   if(!decision){failure='no legal candidate';break;}
   fallback+=Number(decision.fallback);
   let event;
   try{event=await sim.dispatch(actor,decision.action,{version:v});}catch(e){failure=String(e);illegal++;break;}
   try{session.observe(event);}catch(e){failure='accepted command feedback failed: '+String(e);break;}
   const q=session.snapshot();
   events.push({version:event.version,actor,action:decision.action,elapsedMs:performance.now()-t,probes:decision.simulations,
    mode:decision.hierarchyTrace?.mode,choice:decision.hierarchyTrace?.selection,actual:q?.tasks.map(row=>({id:row.task.id,status:row.status,
      progress:row.observedProgressVersion,completion:row.observedCompletionVersion,actualDamage:row.actualDamage})),before,after:publicFacts(sim,seat),control:visibleControl(sim,seat),snapshotHash:contentHash(event.after)});
  }
  const s=sim.observe(seat),endpoint=!failure&&s.round===initial.round&&s.active===seat&&s.phase===initial.phase+1;
  const replay=await replayTape(sim.config,sim.tape());
  arms.push({initialAlternative:alternative.id,commands:events.length,illegal,fallback,failure,
   endpoint,elapsedMs:performance.now()-started,exactReplay:replay.ok?replay.steps:replay,
   events,control:visibleControl(sim,seat),facts:publicFacts(sim,seat),tape:sim.tape()});
 }
 if(contentHash(source.snapshot())!==origin||source.version!==version)throw Error('source mutated during comparison');
 // Different intent labels can produce identical executed command paths.
 // Count equivalence classes, not labels, to avoid fake counterfactual diversity.
 const executionGroups=new Map<string,string[]>();
 for(const a of arms){
  const digest=contentHash(a.events.map(e=>[e.actor,e.action]));
  executionGroups.set(digest,[...(executionGroups.get(digest)??[]),a.initialAlternative]);
 }
 return {version,sourceMaskSha:contentHash(initial),sourceOriginSha:origin,scope:'disclosed-phase-exercise' as const,
  comparable:executionGroups.size>=2&&arms.every(a=>a.endpoint&&!a.failure&&!a.illegal&&!a.fallback&&typeof a.exactReplay==='number'),
  executionGroups:[...executionGroups].map(([commandDigest,alternatives])=>({commandDigest,alternatives})),
  startControl,startFacts,arms,limitation:'Distinct task goals are not interchangeable scores. No automatic alternative admission or strength claim.'};
}
