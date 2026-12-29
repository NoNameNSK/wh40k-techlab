/** Source-only prospective observable-contrast curriculum selection. No
 * branch outcome reads, fit, reruns, parent games, or runtime modification.
 * Requires all 24 final source rows and exact SHA, never reads partial rows. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import * as P from '@techlab/protocol';
import type {Seat} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,canonicalJson,replayTape,type Tape,type PracticeConfig} from '../../apps/server/practice/simulator.ts';
import {decisionOwners} from '../../apps/server/practice/candidates.ts';
import {readPracticeSplitManifest,writePracticeSplitManifest} from '../../apps/server/practice/learning.ts';
import {selectObservableEndpointWindow} from './contrast-endpoint-selector-v1.ts';

const src='.practice-artifacts/contrast-curriculum-v1',out='.practice-artifacts/contrast-curriculum-selection-v1';
const declarationPath='.practice-artifacts/contrast-curriculum-selection-v1-predeclared/plan.json';
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex'),fileSha=async(p:string)=>sha(await readFile(p));
const pins:Record<string,string>={};
async function pin(path:string,expected?:string){
 const h=await fileSha(path);
 if(expected&&h!==expected||pins[path]&&pins[path]!==h)throw Error('source SHA mismatch '+path);
 pins[path]=h;return JSON.parse(await readFile(path,'utf8'));
}
const args=process.argv.slice(2),opt=(k:string)=>args.includes(k)?args[args.indexOf(k)+1]:undefined;
// Explicit finalized summary digest required before touching any source row.
for(const k of ['--declaration-sha','--summary-sha'])if(!opt(k)||!/^[0-9a-f]{64}$/.test(opt(k)!))throw Error('explicit sealed '+k+' required');
if(!args.includes('--select-finalized'))throw Error('explicit finalized selection authorization flag required');
const decl=await pin(declarationPath,opt('--declaration-sha')),
 plan=await pin(join(src,'plan.json'),decl.sourcePlanFileSha256),
 execution=await pin(join(src,'execution-plan.json'),decl.executionPlanFileSha256),
 summary=await pin(join(src,'summary.json'),opt('--summary-sha'));
const manifest=readPracticeSplitManifest(join(src,'split.json'));await pin(join(src,'split.json'),decl.splitFileSha256);
if(contentHash(plan)!==decl.sourcePlanCanonicalSha256||execution.sealedPlanSha!==contentHash(plan)||summary.planSha!==contentHash(plan)||
 contentHash(execution)!==summary.executionPlanSha||canonicalJson(execution.assignments)!==canonicalJson(plan.assignments)||
 plan.splitSha!==manifest.sha256||execution.splitSha!==manifest.sha256||manifest.sha256!==decl.splitCanonicalSha256||
 manifest.parents.length!==24||plan.assignments.length!==24||summary.rows.length!==24||summary.noFit!==true||
 new Set(summary.rows.map((r:any)=>r.assignment.parentGameId)).size!==24||manifest.parents.some(p=>p.split==='closed'))
 throw Error('source not complete/finalized or immutable lineage mismatch');
for(const p of manifest.parents){
 const a=plan.assignments.find((a:any)=>a.parentGameId===p.parentGameId);
 if(!a||a.split!==p.split||a.scenarioId!==p.scenarioId)throw Error('parent assignment mismatch');
}
for(const [p,h] of Object.entries(plan.sourceHashes))if(execution.sourceHashes[p]!==h)throw Error('parent execution gameplay/source hash drift '+p);
for(const [p,h] of Object.entries({...execution.sourceHashes,...decl.selectorSourceHashes}))if(await fileSha(p)!==h)throw Error('current source differs from sealed runtime/selector '+p);
const setup=await pin(join(src,'preflight.json'),execution.sourcePreflightFileSha),
 firstTurn=await pin(join(src,'first-turn-preflight.json'),execution.firstTurnPreflightFileSha);
if(setup.planSha!==contentHash(plan)||canonicalJson(setup.plan)!==canonicalJson(plan)||setup.setup.length!==16||
 firstTurn.planSha!==contentHash(plan)||firstTurn.sourcePreflightFileSha!==execution.sourcePreflightFileSha||firstTurn.completed!==16||firstTurn.noBattleActions!==true||firstTurn.rows.length!==16)
 throw Error('sealed setup evidence mismatch');
if(new Set(plan.scenarioRows.map((s:any)=>s.scenarioKey)).size!==8||
 plan.scenarioRows.some((s:any)=>!['train','validation'].includes(s.split)||plan.assignments.some((a:any)=>a.scenarioId===s.id&&a.split!==s.split)))
 throw Error('source scenario split drift');
const base=await loadPracticeScenario();
const configFor=(scenarioId:string):PracticeConfig=>{
 const sc=plan.scenarioRows.find((s:any)=>s.id===scenarioId),layouts=base.layouts.filter(l=>l.id===sc?.layout);
 if(!sc||layouts.length!==1||contentHash(layouts)!==sc.layoutHash||contentHash(base.missionPack)!==sc.missionPackHash||sc.rulesVersion!==base.config.rulesVersion)
  throw Error('source scenario config drift '+scenarioId);
 return {...base.config,layouts};
};
// Setup proofs are immutable; verify their tape digest and full replay
// before source windows. No score or victory meaning used.
for(const row of setup.setup){
 const tape=await pin(join(src,row.filename));if(contentHash(tape)!==row.tapeSha||!row.exactReplay||!(await replayTape(configFor(row.id),tape)).ok)throw Error('preflight tape replay mismatch');
}
for(const row of firstTurn.rows){
 const tape=await pin(join(src,row.filename));
 if(contentHash(tape)!==row.tapeSha||!row.exactReplay||!(await replayTape(configFor(row.id??row.scenarioId),tape)).ok)throw Error('first-turn proof mismatch');
}
const sourceRows:any[]=[];
for(const a of plan.assignments){
 const row=summary.rows.find((r:any)=>r.assignment.parentGameId===a.parentGameId);
 if(!row||canonicalJson(row.assignment)!==canonicalJson(a))throw Error('missing/discrepant summary row');
 const finished=!!row.finished&&row.exactReplay&&!row.illegal&&!row.roleMismatch;
 if(row.error){
  if(finished||row.commands!==0||row.exactReplay)throw Error('inconsistent explicit source error');
  const path=join(src,a.parentGameId+'.error.json'),raw=await pin(path);
  if(canonicalJson(raw)!==canonicalJson(row))throw Error('source error row mismatch');
  sourceRows.push({assignment:a,row,finished,path,sourceFileSha:pins[path],game:null});continue;
 }
 const path=join(src,a.parentGameId+'.json'),game=await pin(path),tape=game.tape as Tape;
 if(canonicalJson(game.row)!==canonicalJson(row)||canonicalJson(game.row.assignment)!==canonicalJson(a)||
 contentHash(tape)!==row.tapeSha||tape.entries.length!==row.commands||
 !!game.replay.ok!==!!row.exactReplay||(row.exactReplay&&game.replay.steps!==tape.entries.length))throw Error('source tape integrity mismatch '+a.parentGameId);
 sourceRows.push({assignment:a,row,finished,path,sourceFileSha:pins[path],game});
}
if(sourceRows.filter(r=>r.finished).length!==summary.finished||sourceRows.reduce((n,r)=>n+r.row.commands,0)!==summary.commands)throw Error('source aggregate mismatch');
// Output plan frozen before selection iteration, includes all original 24
// source identities including missing, incomplete and explicit errors.
const selectorPlan={version:'contrast-curriculum-selection-v1',declarationSha:opt('--declaration-sha'),sourcePlanSha:contentHash(plan),
 executionPlanSha:contentHash(execution),sourceSummaryFileSha:opt('--summary-sha'),sourceSplitSha:manifest.sha256,
 sourceHashes:{...pins,...execution.sourceHashes,...decl.selectorSourceHashes},
 parents:sourceRows.map(r=>({assignment:r.assignment,sourceFileSha:r.sourceFileSha,tapeSha:r.row.tapeSha??null,commands:r.row.commands,sourceComplete:r.finished})),
 comparison:plan.comparison,selectionRule:decl.selectionRule,coverageGate:decl.coverageGate};
await mkdir(out,{recursive:true});
const write=(name:string,d:unknown)=>writeFile(join(out,name),canonicalJson(d)+'\n',{flag:'wx'});
await write('plan.json',selectorPlan);writePracticeSplitManifest(join(out,'split.json'),manifest);
const selected:any[]=[],rows:any[]=[];
for(const {assignment:a,row,finished,game,path,sourceFileSha} of sourceRows){
 const seat=a.actor as Seat,config=configFor(a.scenarioId),style=seat===1?a.style1:a.style2;
 let chosen:any,verified=0,windows=0,reason:string|undefined,rejected:any[]=[];
 if(!finished){
  reason=row.error??row.failure??'source game not complete/legal/exact';
  // Preserve explicit incomplete source. If collector asserted exact
  // partial replay, verify it but never select from an incomplete game.
  if(game&&row.exactReplay){
   const check=await replayTape(config,game.tape);
   if(!check.ok||check.steps!==row.commands)throw Error('asserted partial exact replay drift '+a.parentGameId);
   verified=check.steps;
  }
 }else{
  const tape=game.tape as Tape,sim=new PracticeSimulator(config,tape.initial);
  for(const [index,e] of tape.entries.entries()){
   try{
    const obs=sim.observe(seat),actual=e.action;
    if(!chosen&&!reason&&windows<12&&e.actor===seat&&actual.type==='reformUnit'&&!actual.fightMove&&obs.firstPlayer&&!obs.preBattle&&obs.active===seat&&obs.phase===1&&!obs.pending&&
     !P.advanceFor(obs,actual.id.split('-').slice(0,2).join('-'))&&!P.fallBackFor(obs,actual.id.split('-').slice(0,2).join('-'))&&decisionOwners(obs,config).includes(seat)){
     windows++;
     const options={family:a.family,style,plannerSeed:plan.plannerSeed,layouts:config.layouts,missionPack:config.missionPack};
     const selection=await selectObservableEndpointWindow(obs,seat,actual,options);
     if(selection.eligible){
      // Source selection module has accepted both independent mask
      // previews. Independently require authoritative current simulator
      // approval and exact visibility parity before recording candidate.
      const actualSim=sim.fork(plan.plannerSeed),altSim=sim.fork(plan.plannerSeed);
      try{
       await actualSim.dispatch(seat,selection.actual);await altSim.dispatch(seat,selection.alternative);
       if(contentHash(actualSim.observe(seat))!==selection.actualPreviewMaskSha||contentHash(altSim.observe(seat))!==selection.alternatePreviewMaskSha)
         throw Error('authoritative/seat preview mismatch');
       chosen={assignment:a,index,actor:seat,family:a.family,sourceVersion:sim.version,sourcePrefixSha:contentHash(sim.tape()),sourceFileSha,
        maskedObservation:obs,maskedObservationSha:contentHash(obs),actual:selection.actual,alternative:selection.alternative,
        actualActionId:selection.actualActionId,alternativeActionId:selection.alternativeActionId,
        actualPreviewSha:contentHash(actualSim.snapshot()),alternatePreviewSha:contentHash(altSim.snapshot()),
        actualPreviewMaskSha:selection.actualPreviewMaskSha,alternatePreviewMaskSha:selection.alternatePreviewMaskSha,
        turnPlan:selection.plan,execution:{roleAllocation:'legacy',style,opponentStyle:seat===1?a.style2:a.style1,plannerSeed:plan.plannerSeed,combatGenerationAlternative:selection.targetAware?'target-aware-v1':'ordinary'},
        goal:{unit:selection.sourceUnit,assignment:selection.plan.assignments.find((x:any)=>x.unit===selection.sourceUnit)??null},
        evidence:{attack:selection.attack,mission:selection.mission,priorFeatureContrast:selection.priorFeatureContrast,separation:selection.separation,
          generatorReason:selection.generatorReason,targetAware:selection.targetAware,actualHeuristic:selection.actualHeuristic,alternativeHeuristic:selection.alternativeHeuristic,
          consideredCandidates:selection.consideredCandidates,eligibleCount:selection.eligibleCount,rejected:selection.rejected}};
      }catch(error){
       // Frozen rule: an authoritative disagreement on selected pair
       // excludes this parent; no next candidate or later window rescue.
       reason='selected authoritative preview parity failure '+String(error);
      }
     }else rejected.push({sourceVersion:sim.version,reason:selection.reason,consideredCandidates:selection.consideredCandidates??0,rejected:selection.rejected??{}});
    }
    const event=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
    if(contentHash(event.after)!==e.digest||canonicalJson(event.vp)!==canonicalJson(e.vp))throw Error('source digest/VP replay mismatch');
    verified++;
   }catch(error){reason='source replay/selection failure step '+(index+1)+': '+String(error);break;}
  }
  if(verified!==tape.entries.length||!sim.finished){reason=reason??'source did not fully replay terminal';chosen=undefined;}
  if(reason)chosen=undefined;
  if(chosen)selected.push(chosen);
  else reason=reason??'no observable contrast in first twelve owned ordinary normal reforms';
 }
 const result={assignment:a,sourceFileSha,sourceComplete:finished,verified,expected:row.commands,windows,selected:chosen?{sourceVersion:chosen.sourceVersion,actualActionId:chosen.actualActionId,alternativeActionId:chosen.alternativeActionId,targetAware:chosen.evidence.targetAware}:null,
  reason:chosen?null:reason,rejected};
 rows.push(result);console.log(JSON.stringify({parentGameId:a.parentGameId,split:a.split,family:a.family,verified,expected:row.commands,windows,selected:!!chosen,reason:result.reason}));
}
for(const [p,h] of Object.entries(selectorPlan.sourceHashes))if(await fileSha(p)!==h)throw Error('source/runtime drift during selection '+p);
if(new Set(selected.map(s=>s.assignment.parentGameId)).size!==selected.length||selected.some(s=>!s.evidence||s.sourceVersion!==s.index+1))throw Error('selected source identity mismatch');
const coverage:any={};
for(const split of ['train','validation'])for(const family of ['attack-staging','mission-staging']){
 const q=selected.filter(s=>s.assignment.split===split&&s.family===family);
 (coverage[split]??={})[family]={selectedParents:q.length,distinctScenarios:new Set(q.map(s=>s.assignment.scenarioId)).size,
  relevantContrastParents:q.length,targetAwareParents:q.filter(s=>s.evidence.targetAware).length};
}
const enough=Object.values(coverage).every((fam:any)=>Object.values(fam).every((x:any)=>x.selectedParents>=decl.coverageGate.minPotentialInformativeParentsPerFamilyPerSplit&&
 x.relevantContrastParents>=decl.coverageGate.minPotentialRelevantContrastParentsPerFamilyPerSplit&&x.distinctScenarios>=decl.coverageGate.minDistinctScenariosPerFamilyPerSplit));
await write('selections.json',{planSha:contentHash(selectorPlan),selected,parentRows:rows,coverage,enough,noLabels:true});
await write('summary.json',{planSha:contentHash(selectorPlan),selectionFileSha:await fileSha(join(out,'selections.json')),coverage,enough,selected:selected.length,
 sourceParents:24,sourceComplete:sourceRows.filter(r=>r.finished).length,sourceExactReplayedCommands:rows.reduce((n,r)=>n+r.verified,0),noLabels:true,noFit:true});
console.log(JSON.stringify({status:'selection-only-complete',coverage,enough,selected:selected.length,sourceExactReplayedCommands:rows.reduce((n,r)=>n+r.verified,0),selectionFileSha:await fileSha(join(out,'selections.json'))}));
