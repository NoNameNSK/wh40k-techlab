/** Source-only roster/mission holder potential diagnostic. No future games,
 * no active allocator/role change, no inferred damage or route proof. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import * as P from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
import {buildTurnPlan} from '../../apps/server/practice/strategy.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';
const dir='.practice-artifacts/fullsize-transfer-v1/baseline-game-resume-v3',out='.practice-artifacts/singular-purpose-holder-audit-v1',
 read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
assert.equal(await sha(dir+'/checkpoint.json'),'52a65264ea8d36e7ea3e1a97acc9a06d3193ca2cecaab65e81dbb05e14069cea');
const sourcePlan=await read(dir+'/plan.json'),raw=await read(dir+'/checkpoint.json'),
 tape={...raw.tape,entries:raw.tape.entries.slice(0,38)},base=await loadPracticeScenario(),config={...base.config,layouts:base.layouts.filter(l=>l.id===sourcePlan.layout)},
 sim=new PracticeSimulator(config,tape.initial);
for(const [i,e] of tape.entries.entries()){
 const ev=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
 if(contentHash(ev.after)!==e.digest||canonicalJson(ev.vp)!==canonicalJson(e.vp))throw Error('source prefix mismatch '+(i+1));
}
const s=sim.observe(1),plan=buildTurnPlan(s,1,undefined,'balanced','legacy'),sourceMaskSha=contentHash(s),
 controls=P.objectiveControlForState(s),unit=(id:string)=>id.split('-').slice(0,2).join('-');
const catalogueManifest=await read('data/gdc-11th/manifest.json'),cataloguePath='data/gdc-11th/'+catalogueManifest.commit+'/tyranids.json',catalogue=await read(cataloguePath);
const ownCount=controls.filter(c=>c.controller===1).length,enemyCount=controls.filter(c=>c.controller===2).length;
const objectives=plan.objectives.map(o=>{
 const c=controls[o.objective],actualUnits=[...new Set(c.contributing.map(unit))].filter(u=>u.startsWith('1-')).sort(),
    assigned=plan.assignments.filter(a=>a.objective===o.objective).map(a=>{
      const m=(s.models??[]).filter(m=>m.owner===1&&unit(m.id)===a.unit&&m.wounds>0&&m.position),u=plan.own.find(u=>u.unit===a.unit)!,
       d=Math.min(...m.map(m=>P.distanceToObjective(m,s.layout!.objectives[o.objective])));
      return {unit:a.unit,name:u.name,task:a.task,deadline:a.deadline,actualContributor:actualUnits.includes(a.unit),inRange:m.some(m=>P.modelInObjectiveRange(m,s.layout!.objectives[o.objective])),
       normalMovement:u.movement,straightLineDistance:Number.isFinite(d)?d:null,normalMovesLowerBound:Number.isFinite(d)&&u.movement>0?Math.ceil(d/u.movement):null};
    });
 return {...o,actualContributors:c.contributing,actualFriendlyUnits:actualUnits,assigned,
  currentFriendlyPlans:actualUnits.map(u=>({unit:u,assignment:plan.assignments.find(a=>a.unit===u)})),
  actualAssignedHolderPresent:assigned.some(a=>a.actualContributor&&a.inRange&&['hold','mission'].includes(a.task))};
});
const norns=(s.models??[]).filter(m=>m.owner===1&&m.wounds>0&&m.position&&P.hasModelRule(P.boardModelProfile(s,m)!,'Singular Purpose')).map(m=>{
 const profile=P.boardModelProfile(s,m)!,u=plan.own.find(u=>u.unit===unit(m.id))!,card=catalogue.datasheets.find((x:any)=>x.name.en===u.name),
  singular=card.abilities.other.find((x:any)=>x.name.en==='Singular Purpose'),unnatural=card.abilities?.other?.find((x:any)=>x.name.en==='Unnatural Resilience');
 assert(singular&&profile.rules?.includes('Singular Purpose'));
 if(unnatural)assert(profile.rules?.includes('Unnatural Resilience'));
 const currentFnp={normal:P.feelNoPainThreshold(s,m)??null,mortal:P.feelNoPainThreshold(s,m,true)??null};
 const goalOptions=objectives.map(o=>{
  const goal=s.layout!.objectives[o.objective],gap=P.distanceToObjective(m,goal),
   inRange=P.modelInObjectiveRange(m,goal),move=P.movementCharacteristic(s,m,true),
   directCentreIssues=P.validateTerrain(s.layout!,m,{...o.point},m.angle??0,[],false);
  const existingAssignedHolder=o.actualAssignedHolderPresent&&o.actualFriendlyUnits.some(x=>x!==u.unit);
  let confidence='unknown-route';
  if(inRange)confidence='current-occupancy';
  else if(Number.isFinite(gap)&&gap<=move)confidence='conditional-one-normal-move-geometry-only';
  const next=withEvaluationSeed(sourcePlan.plannerSeed,()=>applyAction(structuredClone(s),[],1,{type:'selectSingularPurpose',id:m.id,purpose:{objective:o.objective}},config.layouts,config.missionPack).state),
   n=next.models!.find(q=>q.id===m.id)!,ctrl=P.objectiveControlForState(next)[o.objective];
  assert.equal(P.singularPurposeObjectiveActive(next,n),inRange);
  const preview={choiceLegal:true,activeAtCurrentPosition:P.singularPurposeObjectiveActive(next,n),normalFnp:P.feelNoPainThreshold(next,n)??null,mortalFnp:P.feelNoPainThreshold(next,n,true)??null,
   actualOCDelta:ctrl.oc[1]-controls[o.objective].oc[1],controller:ctrl.controller};
  // No irreversible purpose/role change merely from a geometry lower
  // bound. Current home has adequate explicit actual assigned holder.
  const candidateNow=inRange&&o.priority>0&&(!existingAssignedHolder||o.projectedControl!==1)&&o.territory!=='home';
  return {objective:o.objective,territory:o.territory,priority:o.priority,gap,normalMovement:move,normalMovesLowerBound:move>0?Math.ceil(gap/move):null,
   currentInRange:inRange,confidence,directCentreIssues,notRouteProof:true,existingAssignedHolder,preview,candidateNow};
 });
 return {id:m.id,unit:u.unit,name:u.name,points:u.points,registered:{toughness:profile.toughness,save:profile.save,invulnerable:profile.invulnerable,wounds:profile.wounds,oc:profile.oc,
  movement:profile.movement,rules:profile.rules},legacyRole:u.role,legacyAssignment:plan.assignments.find(a=>a.unit===u.unit),
  capability:'conditional durable objective holder OR assault; do not inflate raw OC globally',
  printedSingularPurpose:{objectiveOC:15,objectiveFnp:5,targetHitAndWoundRerolls:true},
  printedUnnaturalResilience:unnatural?{againstMortalFnp:4}:null,currentEngineFnp:currentFnp,
  possibleUnnaturalResilienceMismatch:!!unnatural&&currentFnp.mortal!==4,goalOptions};
});
assert.equal(contentHash(s),sourceMaskSha);assert.equal(norns.length,3);
const report={version:'singular-purpose-holder-audit-v1',sourceCheckpointFileSha:await sha(dir+'/checkpoint.json'),sourcePrefixTapeSha:contentHash(tape),sourceMaskSha,exactPrefixCommands:38,
 catalogueFileSha:await sha(cataloguePath),mission:{primary:plan.primary,secondaries:plan.secondaries,actualOwnControlCount:ownCount,actualEnemyControlCount:enemyCount,
  ruleSource:'apps/server/mission-options.ts primaryVP Inescapable Dominion and endOfBattlePrimaryOption',regular:'R2+ command/R5 end: >=2 own +5, own>enemy +4',ownEnd:'>=3 own +4',terminalEnemyHome:'+5',
  currentThreeObjectiveThresholdNotMet:ownCount<3},terrainFeatureCount:s.layout!.terrain.length,objectives,norns,
 advisory:{currentRoleOverrideJustified:norns.some(n=>n.goalOptions.some(g=>g.candidateNow)),actualCurrentNornHoldCandidateObjectives:norns.flatMap(n=>n.goalOptions.filter(g=>g.candidateNow).map(g=>({unit:n.unit,objective:g.objective}))),
  rationale:'Conditional durable holder potential omitted by static assault role; no witnessed forward legal route in current phase; home already adequate actual assigned holder; maintain no role/purpose change until evidence. Current actual objective contributors should persist until witnessed replacement.'},
 noFutureOutcomes:true,noRuntimeChange:true,noFit:true};
await mkdir(out,{recursive:true});await writeFile(out+'/report.json',canonicalJson(report)+'\n',{flag:'wx'});console.log(JSON.stringify({exactPrefixCommands:38,ownCount,enemyCount,terrain:report.terrainFeatureCount,
 roleOverride:report.advisory.currentRoleOverrideJustified,possibleUnnaturalResilienceMismatch:norns.filter(n=>n.possibleUnnaturalResilienceMismatch).map(n=>n.id)}));
