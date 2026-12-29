/** Descriptive audit of actual recorded start-of-turn and movement-start plans
 * in disclosed on-policy games. No training from incomplete matches, no hidden
 * evaluation data; each accepted command replayed against the real engine. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {type Seat,type Snapshot,modelInObjectiveRange,objectiveControlForState,distanceToObjective,objectiveAreas} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,canonicalJson,contentHash,type Tape,type PracticeEvent} from '../../apps/server/practice/simulator.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import type {TurnPlan} from '../../apps/server/practice/strategy.ts';
const source='.practice-artifacts/role-onpolicy-v1-run',out='.practice-artifacts/role-onpolicy-plan-audit-v1';
const sha=(v:Buffer|string)=>createHash('sha256').update(v).digest('hex');
const base=await loadPracticeScenario();
const preflight=JSON.parse(await readFile('.practice-artifacts/diversity-v4/preflight.json','utf8'));
const layouts=preflight.scenarios.map((s:any)=>{const l=base.layouts.find(l=>l.id===s.layout);assert.ok(l);assert.equal(contentHash([l]),s.layoutHash);return [l];});
const summ=JSON.parse(await readFile(join(source,'summary.json'),'utf8'));
const files=Array.from({length:6},(_,i)=>'role-onpolicy-v1-parent-'+i+'.json');
const sources=Object.fromEntries(await Promise.all(files.map(async f=>[f,sha(await readFile(join(source,f)))])));
const unit=(id:string)=>id.split('-').slice(0,2).join('-'),other=(s:Seat):Seat=>s===1?2:1;
const board=(s:Snapshot,seat:Seat,id?:string)=>s.models?.filter(m=>m.owner===seat&&m.position&&m.wounds>0&&(!id||unit(m.id)===id))??[];
const ranged=(s:Snapshot,seat:Seat,id:string,i:number)=>!!s.layout?.objectives[i]&&board(s,seat,id).some(m=>modelInObjectiveRange(m,s.layout!.objectives[i]));
const ctrl=(s:Snapshot,i:number)=>s.objectiveState?.[i]?.override?s.objectiveState[i].override!.controller:objectiveControlForState(s)[i]?.controller??null;
function gap(s:Snapshot,seat:Seat,id:string,i:number){const o=s.layout?.objectives[i],models=board(s,seat,id);if(!o||!models.length)return null;if(ranged(s,seat,id,i))return 0;return Math.max(0,Math.min(...models.map(m=>distanceToObjective(m,o)))-(objectiveAreas(o).length?0:3));}
const displacement=(a:Snapshot,b:Snapshot,seat:Seat)=>new Set(board(b,seat).filter(m=>{const p=board(a,seat).find(x=>x.id===m.id)?.position;return p&&Math.hypot(p.x-m.position!.x,p.y-m.position!.y,(p.z??0)-(m.position!.z??0))>1e-5;}).map(m=>unit(m.id)));
type Recorded={round:number;phase:number;seat:Seat;sourceVersion:number;observationHash:string;roleAllocationUsed:string;plan:TurnPlan};
const results:any[]=[],excluded:any[]=[];
for(const f of files){
 const raw=JSON.parse(await readFile(join(source,f),'utf8')),row=raw.row,tape:Tape=raw.tape;
 if(!row.finished){excluded.push({parent:row.assignment.parentGameId,reason:row.failure,commands:row.commands});continue;}
 assert.ok(row.exactReplay);assert.equal(contentHash(tape),row.tapeSha);
 const sim=new PracticeSimulator({...base.config,layouts:layouts[row.assignment.scenario]},tape.initial);
 const records:Recorded[]=raw.turns;
 const snapshots=new Map<number,Snapshot>(),events:PracticeEvent[]=[];
 const versions=new Set(records.map(r=>r.sourceVersion));
 if(versions.has(sim.version))snapshots.set(sim.version,sim.snapshot());
 for(const [i,e] of tape.entries.entries()){
  const step=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});assert.equal(contentHash(step.after),e.digest,'replay '+f+':'+i);assert.equal(canonicalJson(step.vp),canonicalJson(e.vp));
  if(versions.has(step.version))snapshots.set(step.version,step.after);events.push(step);
 }
 assert.ok(sim.finished);assert.equal(events.length,row.commands);
 const plans:any[]=[];
 for(const r of records){
  const full=snapshots.get(r.sourceVersion);assert.ok(full);assert.equal(contentHash(observePlayer(full,r.seat)),r.observationHash);assert.equal(r.plan.round,r.round);assert.equal(r.plan.seat,r.seat);
  const from=events.findIndex(e=>e.version===r.sourceVersion+1);assert.ok(from>=0);
  const inScope=events.slice(from).filter(e=>e.before.round===r.round&&e.before.active===r.seat);
  const trans=inScope.find(e=>r.phase===1?e.before.phase===1&&e.after.phase!==1:e.after.round!==r.round||e.after.active!==r.seat||e.after.finished);assert.ok(trans,'missing phase/turn end '+f+' '+r.round+':'+r.seat+':'+r.phase);
  const scope=inScope.filter(e=>e.version<=trans.version);
  const start=observePlayer(full,r.seat),end=observePlayer(trans.before,r.seat),moved=new Set<string>(),chargeMoved=new Set<string>(),attacks=new Map<string,Set<string>>();
  let shots=0,melee=0,chargeDeclarations=0,missions=0,focusEligible=0,focusMatches=0,assignedTargetEligible=0,assignedTargetMatches=0;
  for(const ev of scope){if(ev.actor!==r.seat)continue;
   const a=ev.action;
   if(['reformUnit','moveUnit','finishFallBack','finishProximityMove','arriveUnit','positionSelection'].includes(a.type)){
    if(ev.before.phase===1)displacement(ev.before,ev.after,r.seat).forEach(m=>moved.add(m));
    if(ev.before.phase===3)displacement(ev.before,ev.after,r.seat).forEach(m=>chargeMoved.add(m));
   }
   const attack=a.type==='proposeShot'||a.type==='rollMeleeAttacks'?{source:unit(a.attacker),targets:[unit(a.target)],melee:a.type==='rollMeleeAttacks'||a.mode==='melee'}:null;
   if(attack){if(attack.melee)melee++;else shots++;const intended=r.plan.assignments.find(x=>x.unit===attack.source)?.targetUnit,focus=r.plan.focusTargets[0];if(intended&&board(ev.before,other(r.seat),intended).length){assignedTargetEligible++;if(attack.targets.includes(intended))assignedTargetMatches++;}if(focus&&board(ev.before,other(r.seat),focus).length){focusEligible++;if(attack.targets.includes(focus))focusMatches++;}
    for(const target of attack.targets){const s=attacks.get(target)??new Set<string>();s.add(attack.source);attacks.set(target,s);}}
   if(a.type==='rollCharge')chargeDeclarations++;
   if(['beginCleanse','beginPlunder','beginDeathTrap','designateBeacon','beginObjectiveMissionAction','beginVanguardOperation','assignBurdenGuards'].includes(a.type))missions++;
  }
  const goals=r.plan.assignments.filter(a=>a.objective!==undefined&&['hold','capture','deny','mission'].includes(a.task)&&board(start,r.seat,a.unit).length).map(a=>{
   const i=a.objective!,startGap=gap(start,r.seat,a.unit,i),endGap=gap(end,r.seat,a.unit,i),startRange=ranged(start,r.seat,a.unit,i),endRange=ranged(end,r.seat,a.unit,i);
   return {unit:a.unit,role:a.role,task:a.task,objective:i,deadline:a.deadline,startGap,endGap,startRange,endRange,startHold:startRange&&ctrl(start,i)===r.seat,endHold:endRange&&ctrl(end,i)===r.seat,met:endRange&&(a.task==='deny'?ctrl(end,i)!==other(r.seat):ctrl(end,i)===r.seat),moved:moved.has(a.unit),straightLowerBound:startGap!==null&&startGap<=(r.plan.own.find(x=>x.unit===a.unit)?.movement??0)+1e-7};
  });
  plans.push({round:r.round,phase:r.phase,seat:r.seat,mode:r.roleAllocationUsed,posture:r.plan.posture,primary:r.plan.primary,secondaries:r.plan.secondaries,startVersion:r.sourceVersion,endVersion:trans.version-1,goals,moved:[...moved],chargeMoved:[...chargeMoved],shots,melee,chargeDeclarations,missions,focusEligible,focusMatches,assignedTargetEligible,assignedTargetMatches,coordinatedTargets:[...attacks.values()].filter(s=>s.size>=2).length});
 }
 assert.equal(plans.filter(p=>p.phase===0).length,10);assert.equal(plans.filter(p=>p.phase===1).length,10);
 results.push({parent:row.assignment.parentGameId,assignment:row.assignment,scores:row.scores,commands:row.commands,plans});
}
const aggregates:Record<string,unknown>={};
for(const mode of ['legacy','role-aware-candidate'])for(const phase of [0,1]){
 const plans=results.flatMap(r=>r.plans).filter(p=>p.mode===mode&&p.phase===phase),g=plans.flatMap(p=>p.goals),outside=g.filter(x=>!x.startRange),holds=g.filter(x=>x.startHold),sum=(k:string)=>plans.reduce((n,p)=>n+p[k],0);
 aggregates[mode+':'+phase]={plans:plans.length,goals:g.length,met:g.filter(x=>x.met).length,priorHolders:holds.length,retained:holds.filter(x=>x.endHold).length,outside:outside.length,arrived:outside.filter(x=>x.endRange).length,straightPossible:outside.filter(x=>x.straightLowerBound).length,movedOutside:outside.filter(x=>x.moved).length,closer:outside.filter(x=>x.startGap!==null&&x.endGap!==null&&x.endGap<x.startGap-1e-6).length,movementUnits:plans.reduce((n,p)=>n+p.moved.length,0),chargeMovementUnits:plans.reduce((n,p)=>n+p.chargeMoved.length,0),shots:sum('shots'),melee:sum('melee'),chargeDeclarations:sum('chargeDeclarations'),missions:sum('missions'),focusMatches:sum('focusMatches'),focusEligible:sum('focusEligible'),assignedTargets:sum('assignedTargetMatches'),assignedEligible:sum('assignedTargetEligible'),coordinatedTargets:sum('coordinatedTargets')};
}
await mkdir(out,{recursive:true});const result={version:'role-onpolicy-plan-audit-v1',sourceFiles:sources,summarySourceSha:sha(await readFile(join(source,'summary.json'))),scope:'five complete disclosed training-side games; role balanced versus legacy varying styles, descriptive only; no independent evaluation/tuning, excluded incomplete game',exactCommands:results.reduce((n,r)=>n+r.commands,0),results,excluded,aggregates};
await writeFile(join(out,'report.json'),canonicalJson(result)+'\n',{flag:'wx'});console.log(JSON.stringify({exactCommands:result.exactCommands,excluded,aggregates}));
