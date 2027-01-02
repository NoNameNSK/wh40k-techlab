/** Training-only opportunity harvest from immutable diversity-v4 real parent
 * tapes. A parent failing exact replay under the new runtime is excluded,
 * never reconstructed or re-run. No holdout or V6 inputs. */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadPracticeScenario } from '../../apps/server/practice/scenarios.ts';
import { PracticeSimulator, contentHash, canonicalJson, replayTape, type Action, type Tape, type PracticeConfig } from '../../apps/server/practice/simulator.ts';
import { generateCandidates, decisionOwners, isPracticeAction, type Candidate } from '../../apps/server/practice/candidates.ts';
import { choosePracticeAction } from '../../apps/server/practice/policy.ts';
import { comparePracticeAlternatives, practiceActionId } from '../../apps/server/practice/league.ts';
import { createPracticeSplitManifest, writePracticeSplitManifest, writePracticeComparisons, PRACTICE_FEATURE_VERSION,type PracticeComparison } from '../../apps/server/practice/learning.ts';
import type { Seat, Snapshot } from '@techlab/protocol';

const root='.practice-artifacts/diversity-v4',out='.practice-artifacts/diversity-opportunity-v1';
const read=async(path:string)=>JSON.parse(await readFile(path,'utf8'));
const write=async(path:string,data:unknown)=>writeFile(join(out,path),canonicalJson(data)+'\n',{flag:'wx'});
const preflight=await read(join(root,'preflight.json')), parentPlan=await read(join(root,'plan.json')), manifest=await read(join(root,'split.json'));
if(contentHash(parentPlan)!=='69213933fa7053b5b4c47fe454ab9d5052a8167eaf5c108500c14e278368da9f'||contentHash(preflight)!==parentPlan.preflightSha||createPracticeSplitManifest(manifest.parents).sha256!==manifest.sha256||manifest.parents.some((p:any)=>p.split==='closed')||parentPlan.assignments.length!==6)throw Error('invalid training parent source');
const base=await loadPracticeScenario();
const sourceFiles=['scripts/practice/diversity-opportunities.ts','apps/server/practice/candidates.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/intent-features-v3.ts','apps/server/practice/intent-model.ts','apps/server/practice/learning.ts','apps/server/practice/league.ts','apps/server/practice/simulator.ts','apps/server/practice/observation.ts','apps/server/practice/scenarios.ts','apps/server/command-step.ts','apps/server/match.ts','apps/server/match-random.ts','apps/server/mission-options.ts','apps/server/roster.ts','apps/server/army-reference.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/missions.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json'];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async p=>[p,contentHash(await readFile(p,'utf8'))])));
const fingerprint=await sourceHashes();
const parents=await Promise.all(parentPlan.assignments.map(async (assignment:any)=>{
 const game=await read(join(root,assignment.parentGameId+'.json'));
 if(canonicalJson(game.row.assignment)!==canonicalJson(assignment)||!game.row.finished||game.row.illegal||!game.row.exactReplay||contentHash(game.tape)!==game.row.tapeSha)throw Error('invalid parent tape '+assignment.parentGameId);
 const scenario=preflight.scenarios.find((s:any)=>s.id===assignment.scenarioId);
 if(!scenario||!manifest.parents.some((p:any)=>p.parentGameId===assignment.parentGameId&&p.split===assignment.split&&p.scenarioId===scenario.id))throw Error('wrong parent assignment');
 const layouts=base.layouts.filter(l=>l.id===scenario.layout);
 if(contentHash(layouts)!==scenario.layoutHash||contentHash(base.missionPack)!==scenario.missionPackHash||scenario.rulesVersion!==base.config.rulesVersion)throw Error('configuration drift');
 return {assignment,game,config:{...base.config,layouts} as PracticeConfig};
}));
const seeds=[905651,905699];
if(seeds.some(s=>parentPlan.assignments.some((a:any)=>a.seed===s)))throw Error('seed collision');
await mkdir(out,{recursive:true});
const plan={version:'diversity-opportunity-v1',runtimeCommit:'1bab9f2',purpose:'real training-side diversity parent tapes only; no model fit',sourcePlanSha:contentHash(parentPlan),sourceSplitSha:manifest.sha256,
 sourceHashes:fingerprint,rulesVersion:base.config.rulesVersion,featureVersion:PRACTICE_FEATURE_VERSION,seeds,
 parents:parents.map(({assignment,game})=>({assignment,tapeSha:game.row.tapeSha})),
 rule:'At most one novel decision per seat per parent. Prefer earliest owned actual proposeShot with distinct same-mode weapon/target/attacker, then actual rollCharge and different target set, then actual primary mission action vs different mission/shot, then actual reformUnit vs same-unit legal movement endpoint separated >=1 inch, with at least one candidate reducing distance to a non-home objective. Prefer alternatives with more non-home progress, then geometric separation, then SHA. Check all actual and alternates via authoritative independent fixed seed fork. No label-driven decisions, no replacement on branch failure. Consider at most earliest 12 eligible actual actions per seat prioritized by category then tape index. Exclude entire parent on corrected-runtime exact replay mismatch. Select and seal before outcomes.',
 budgetMs:600,maxBranchCommands:220,timeoutMs:90000,maxBranches:48,probeCap:192,candidateCap:64,endpoint:'common opponent-turn-end or terminal'};
await write('plan.json',plan);writePracticeSplitManifest(join(out,'split.json'),manifest);
const priority=(a:Action)=>a.type==='proposeShot'?0:a.type==='rollCharge'?1:a.type==='beginObjectiveMissionAction'?2:a.type==='reformUnit'?3:99;
const sameTargetSet=(a:readonly string[],b:readonly string[])=>canonicalJson([...a].sort())===canonicalJson([...b].sort());
const dist=(a:{x:number,y:number},b:{x:number,y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
function preference(actual:Action,alt:Action,obs:Snapshot,seat:Seat):number[]|undefined{
 if(actual.type==='proposeShot'&&alt.type==='proposeShot'&&actual.mode===alt.mode){
   if(actual.attacker===alt.attacker&&actual.target!==alt.target)return [0];
   if(actual.attacker===alt.attacker&&actual.weapon!==alt.weapon)return [1];
   if(actual.attacker!==alt.attacker)return [2];
 }
 if(actual.type==='rollCharge'&&alt.type==='rollCharge'&&!sameTargetSet(actual.targets,alt.targets))return [0];
 if(actual.type==='beginObjectiveMissionAction'){
   if(alt.type==='beginObjectiveMissionAction'&&(alt.objective!==actual.objective||alt.unit!==actual.unit))return [0];
   if(alt.type==='proposeShot')return [1];
 }
 if(actual.type==='reformUnit'&&alt.type==='reformUnit'&&actual.id===alt.id){
   const origin=obs.models?.find(m=>m.id===actual.id)?.position;
   const a=actual.moves.find(m=>m.id===actual.id)?.position,b=alt.moves.find(m=>m.id===actual.id)?.position;
   if(!origin||!a||!b||dist(a,b)<1)return;
   const home='Домашняя цель '+(obs.setup?.defender===seat?'защитника':'атакующего');
   const objectives=obs.layout?.objectives.filter(o=>!o.name.startsWith(home))??[];
   if(!objectives.length)return;
   const near=(p:{x:number,y:number})=>Math.min(...objectives.map(o=>dist(o,p)));
   const progressA=near(origin)-near(a),progressB=near(origin)-near(b);
   if(Math.max(progressA,progressB)<=0.2)return;
   return [-progressB,-dist(a,b)];
 }
}
const selected:any[]=[];const parentRows:any[]=[];
for(const {assignment,game,config} of parents){
 const tape=game.tape as Tape;
 const potential:any[]=[];let failure:string|undefined,verified=0;
 const indices=new Set<number>();
 for(const seat of [1,2] as const)for(const p of tape.entries.map((e,index)=>({e,index})).filter(x=>x.e.actor===seat&&priority(x.e.action)<99).sort((a,b)=>priority(a.e.action)-priority(b.e.action)||a.index-b.index).slice(0,12))indices.add(p.index);
 const sim=new PracticeSimulator(config,tape.initial);
 for(const [index,e] of tape.entries.entries()){
   try{
     if(indices.has(index)&&sim.snapshot().firstPlayer&&!sim.finished){
       const obs=sim.observe(e.actor);
       if(decisionOwners(obs,{layouts:config.layouts,missionPack:config.missionPack}).includes(e.actor)){
         const options=generateCandidates(obs,e.actor,{layouts:config.layouts,missionPack:config.missionPack,expanded:true,maxCandidates:64,maxEngineProbes:192,seed:0x50524143});
         const alternatives=options.filter(c=>isPracticeAction(c.action)&&practiceActionId(c.action)!==practiceActionId(e.action)).map(c=>({action:c.action,p:preference(e.action,c.action,obs,e.actor)})).filter((a):a is {action:Action,p:number[]}=>a.p!==undefined)
           .sort((a,b)=>a.p[0]-b.p[0]||(a.p[1]??0)-(b.p[1]??0)||practiceActionId(a.action).localeCompare(practiceActionId(b.action)));
         for(const alt of alternatives.slice(0,3)){
           try{for(const action of [e.action,alt.action])await sim.fork(0x50524143).dispatch(e.actor,action);
             potential.push({assignment,index,actor:e.actor,actual:e.action,alt:alt.action,observation:obs,sourceVersion:sim.version,sourceTapeSha256:contentHash(sim.tape())});break;
           }catch(error){console.log(JSON.stringify({stage:'candidate-rejected',parent:assignment.parentGameId,index,reason:String(error)}));}
         }
       }
     }
     const ev=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
     if(contentHash(ev.after)!==e.digest||canonicalJson(ev.vp)!==canonicalJson(e.vp))throw Error('snapshot/VP digest mismatch');
     verified++;
   }catch(error){failure='step '+(index+1)+': '+String(error);break;}
 }
 const admitted=!failure&&sim.finished&&verified===tape.entries.length;
 if(admitted){
   for(const seat of [1,2] as const){
     const s=potential.filter(x=>x.actor===seat).sort((a,b)=>priority(a.actual)-priority(b.actual)||a.index-b.index)[0];
     if(s)selected.push(s);
   }
 }
 const row={assignment,verified,expected:tape.entries.length,admitted,failure,eligibleIndices:indices.size,candidateOpportunities:potential.length,selected:admitted?selected.filter(x=>x.assignment.parentGameId===assignment.parentGameId).map(x=>({index:x.index,actor:x.actor,type:x.actual.type,action:practiceActionId(x.actual),alternative:practiceActionId(x.alt)})):[]};
 parentRows.push(row);console.log(JSON.stringify({stage:'parent',...row}));
}
await write('selections.json',{planSha:contentHash(plan),selected,parentRows});
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift before branches');
const results:any[]=[],groups:PracticeComparison[]=[];
for(const sel of selected){
 const parent=parents.find(p=>p.assignment.parentGameId===sel.assignment.parentGameId)!;
 const tape=parent.game.tape as Tape,prefix=tape.entries.slice(0,sel.index),sim=new PracticeSimulator(parent.config,tape.initial);
 for(const e of prefix)await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
 if(contentHash(sim.tape())!==sel.sourceTapeSha256||canonicalJson(sim.observe(sel.actor))!==canonicalJson(sel.observation))throw Error('prefix mismatch');
 const candidates:Candidate[]=[sel.actual,sel.alt].map((action,i)=>({action,reason:i===0?'actual parent action':'predeclared opportunity',kind:'decision',validation:'engine'}));
 // Continue with actual parent styles on respective seats.
 const styleOf=(seat:Seat)=>seat===1?'balanced':sel.assignment.style;
 const result=await comparePracticeAlternatives(sim,sel.actor,{parentGameId:sel.assignment.parentGameId,scenarioId:sel.assignment.scenarioId,split:sel.assignment.split,
  decisionId:'diversity-opportunity-v1-'+sel.sourceVersion,generatorVersion:'diversity-opportunity-v1-'+contentHash(plan).slice(0,16),
  opponent:{id:styleOf(sel.actor===1?2:1),style:styleOf(sel.actor===1?2:1),version:'diversity-opportunity-v1-'+styleOf(sel.actor===1?2:1)},learnerStyle:styleOf(sel.actor),
  selectedAction:sel.actual,seeds,policy:choosePracticeAction,generate:()=>structuredClone(candidates),maxAlternatives:2,ordinaryLimit:2,expandedLimit:2,maxCommands:220,timeoutMs:90000,budgetMs:600});
 let exact=0;
 for(const audit of result.audit)if(audit.status==='complete'&&(await replayTape(parent.config,{...tape,entries:[...prefix,...audit.steps]})).ok)exact++;
 const complete=result.diagnosis.status==='verified-comparison'&&exact===4;
 const informative=complete?result.groups.filter(g=>new Set(g.alternatives.map(a=>a.outcome?.terminal?a.outcome.win:a.outcome?.vpDiff)).size>1).length:0;
 if(complete)groups.push(...result.groups);
 const row={parent:sel.assignment.parentGameId,split:sel.assignment.split,actor:sel.actor,index:sel.index,type:sel.actual.type,exact,branches:result.audit.length,commands:result.audit.reduce((n,a)=>n+a.commands,0),complete,informative,reason:result.diagnosis.reason??(!complete?'exact replay mismatch':null)};
 await write(sel.assignment.parentGameId+'-seat-'+sel.actor+'.audit.json',{selection:sel,result,row});
 results.push(row);console.log(JSON.stringify({stage:'comparison',...row}));
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during branches');
const saved=groups.length?writePracticeComparisons(join(out,'comparisons.json'),groups,manifest):undefined;
const summary={planSha:contentHash(plan),parentRows,results,selected:selected.length,complete:results.filter(r=>r.complete).length,actualBranches:results.reduce((n,r)=>n+r.branches,0),exactBranches:results.reduce((n,r)=>n+r.exact,0),commands:results.reduce((n,r)=>n+r.commands,0),informative:results.reduce((n,r)=>n+r.informative,0),groups:saved?.exportedGroups??0,datasetSha:saved?.sha256,noFit:true};
await write('summary.json',summary);console.log(JSON.stringify(summary));
