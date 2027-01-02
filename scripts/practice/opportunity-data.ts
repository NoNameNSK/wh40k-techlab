/** Revisit immutable V6 parent tapes; no pilot or holdout input. Predeclare
 * exact sampling rule, then seal all actual legal selections before labels. */
import { readFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadPracticeScenario } from '../../apps/server/practice/scenarios.ts';
import { PracticeSimulator, contentHash, canonicalJson, replayTape, type Action, type Tape } from '../../apps/server/practice/simulator.ts';
import { generateCandidates, decisionOwners, isPracticeAction, type Candidate } from '../../apps/server/practice/candidates.ts';
import { comparePracticeAlternatives, practiceActionId } from '../../apps/server/practice/league.ts';
import { choosePracticeAction } from '../../apps/server/practice/policy.ts';
import { PRACTICE_FEATURE_VERSION, writePracticeComparisons, writePracticeSplitManifest, createPracticeSplitManifest, type PracticeComparison, type PracticeParentAssignment } from '../../apps/server/practice/learning.ts';

const src='.practice-artifacts/league-v6';
const out='.practice-artifacts/opportunity-v1';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const write=async(p:string,v:unknown)=>writeFile(join(out,p),canonicalJson(v)+'\n',{flag:'wx'});
const manifest=await read(join(src,'split.json'));
const plan=await read(join(src,'plan.json'));
const parents=manifest.parents as PracticeParentAssignment[];
if(manifest.sha256!==createPracticeSplitManifest(parents).sha256||parents.length!==12||parents.some(p=>p.split==='closed'))throw Error('wrong V6 assignment manifest');
const scenario=await loadPracticeScenario();
const config=scenario.config;
const paths=['scripts/practice/opportunity-data.ts','apps/server/practice/candidates.ts','apps/server/practice/policy.ts','apps/server/practice/simulator.ts','apps/server/practice/learning.ts','apps/server/practice/league.ts','apps/server/practice/observation.ts','apps/server/practice/strategy.ts','apps/server/practice/scenarios.ts','apps/server/match.ts','apps/server/command-step.ts','apps/server/match-random.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json'];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(paths.map(async p=>[p,contentHash(await readFile(p,'utf8'))])));
const fingerprint=await sourceHashes();
const seeds=[487651,487699];
if(seeds.some(seed=>plan.comparisonSeeds.includes(seed)||plan.assignments.some((a:any)=>a.seed===seed)))throw Error('reuse seed');
const games=await Promise.all((await readdir(join(src,'games'))).sort().map(async file=>{
  const g=await read(join(src,'games',file)),c=await read(join(src,'comparisons',file));
  for(const x of [g,c]){const {sha256,...body}=x;if(contentHash(body)!==sha256||x.planFingerprint!==plan.fingerprint)throw Error('invalid checkpoint');}
  if(g.assignmentId!==c.assignmentId||g.content.status!=='finished'||g.content.illegal!==0)throw Error('invalid parent');
  const assignment=plan.assignments.find((a:any)=>a.id===g.assignmentId);
  if(!parents.some(a=>a.parentGameId===assignment.parentGameId&&a.split===assignment.split&&a.scenarioId===assignment.scenarioId))throw Error('split mismatch');
  return {file,g,c,assignment};
}));
games.sort((a,b)=>a.assignment.id.localeCompare(b.assignment.id));
if(new Set(games.map(g=>g.assignment.id)).size!==12)throw Error('missing V6 parents');
await mkdir(out,{recursive:true});
const samplingPlan={version:'opportunity-v1',purpose:'V6 same-parent tactical coverage, no fresh independent games, no model fitting',
  sourcePlanFingerprint:plan.fingerprint,sourceSplitSha256:manifest.sha256,featureVersion:PRACTICE_FEATURE_VERSION,rulesVersion:config.rulesVersion,
  sourceHashes:fingerprint,parents:games.map(({g,c,assignment})=>({assignment,gameCheckpointSha:g.sha256,comparisonCheckpointSha:c.sha256,tapeSha:contentHash(g.content.tape)})),
  seeds,rule:'One new decision per learner seat parent. Among actual battle actions choose earliest replay-exact legal proposeShot with distinct legal target/weapon/attacker alternative; prefer same attacker, different target then weapon. If none, earliest actual rollCharge with distinct target or actual mission action with distinct mission action. No old V6 sourceVersion. Sort alternatives by preference, then canonical action SHA; first two alternatives total incl actual. No outcome-driven selection. Recheck both on authoritative fork; skip invalid. Missing opportunities explicitly recorded. Scan max 20 eligible actual decisions per parent. No replacement on branch failure.',
  candidateCap:64,probeCap:192,continuationBudgetMs:600,commandsPerBranch:220,timeoutPerBranchMs:90000,endpoint:'same opponent-turn-end or terminal for all branches',absoluteBranchCap:48};
await write('plan.json',samplingPlan);
writePracticeSplitManifest(join(out,'split.json'),manifest);
const rows:any[]=[], selections:any[]=[];
const category=(a:Action)=>a.type==='proposeShot'?0:a.type==='rollCharge'?1:/mission|secondary|cleanse/i.test(a.type)?2:99;
function altPreference(actual:Action,alt:Action):number{
  if(actual.type==='proposeShot'&&alt.type==='proposeShot'){
    if(actual.mode!==alt.mode)return 99;
    if(actual.attacker===alt.attacker&&actual.target!==alt.target)return 0;
    if(actual.attacker===alt.attacker&&actual.weapon!==alt.weapon)return 1;
    if(actual.attacker!==alt.attacker)return 2;
    return 99; // no mere weapon count/serialization variants
  }
  if(actual.type==='rollCharge'&&alt.type==='rollCharge')return 0;
  return category(actual)===2&&category(alt)===2?0:99;
}
for(const {g,c,assignment} of games){
  const tape=g.content.tape as Tape;
  const prior=new Set(c.content.comparisons.map((x:any)=>x.sourceVersion));
  const eligible=tape.entries.map((e,index)=>({e,index})).filter(({e,index})=>e.actor===assignment.learnerSeat&&category(e.action)<99&&!prior.has(index+1))
    .sort((a,b)=>category(a.e.action)-category(b.e.action)||a.index-b.index).slice(0,20);
  const indices=new Set(eligible.map(x=>x.index));
  const potential:any[]=[];
  const sim=new PracticeSimulator(config,tape.initial);
  // Exact replay full parent, snapshot candidate pool only on owned position.
  for(const [index,entry] of tape.entries.entries()){
    if(indices.has(index)&&sim.snapshot().firstPlayer&&!sim.finished){
      const obs=sim.observe(entry.actor);
      if(decisionOwners(obs,{layouts:config.layouts,missionPack:config.missionPack}).includes(entry.actor)){
        const actual=entry.action;
        const others=generateCandidates(obs,entry.actor,{layouts:config.layouts,missionPack:config.missionPack,expanded:true,maxCandidates:64,maxEngineProbes:192,seed:0x50524143})
          .filter(c=>isPracticeAction(c.action)&&practiceActionId(c.action)!==practiceActionId(actual)&&altPreference(actual,c.action)<99)
          .sort((a,b)=>altPreference(actual,a.action)-altPreference(actual,b.action)||practiceActionId(a.action).localeCompare(practiceActionId(b.action)));
        const alt=others[0]?.action;
        if(alt) {
          try{for(const a of [actual,alt])await sim.fork(0x50524143).dispatch(entry.actor,a);
            potential.push({index,actor:entry.actor,actual,alt,observation:obs,sourceVersion:sim.version,sourceTapeSha256:contentHash(sim.tape())});
          }catch(e){console.log(JSON.stringify({parent:assignment.id,index,rejected:String(e)}));}
        }
      }
    }
    const event=await sim.dispatch(entry.actor,entry.action,{exactRandom:entry.random,human:true});
    if(contentHash(event.after)!==entry.digest||canonicalJson(event.vp)!==canonicalJson(entry.vp))throw Error('parent replay mismatch '+assignment.id+' '+index);
  }
  if(!sim.finished)throw Error('parent not terminal');
  potential.sort((a,b)=>category(a.actual)-category(b.actual)||a.index-b.index);
  const selected=potential[0];
  rows.push({assignmentId:assignment.id,split:assignment.split,parentGameId:assignment.parentGameId,parentReplaySteps:tape.entries.length,eligible:eligible.length,legalDecisions:potential.length,selected:selected?{index:selected.index,type:selected.actual.type,actualId:practiceActionId(selected.actual),alternativeId:practiceActionId(selected.alt)}:null});
  if(selected)selections.push({assignment, ...selected});
  console.log(JSON.stringify({stage:'parent',...rows.at(-1)}));
}
await write('selections.json',{planSha:contentHash(samplingPlan),rows,selections});
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime changed before continuations');
const results:any[]=[],comparisons:PracticeComparison[]=[];
for(const sel of selections){
  const game=games.find(g=>g.assignment.id===sel.assignment.id)!;
  const tape=game.g.content.tape as Tape;
  const prefix=tape.entries.slice(0,sel.index);
  const sim=new PracticeSimulator(config,tape.initial);
  for(const e of prefix)await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
  if(contentHash(sim.tape())!==sel.sourceTapeSha256||canonicalJson(sim.observe(sel.actor))!==canonicalJson(sel.observation))throw Error('selected observation mismatch');
  const candidates:Candidate[]=[sel.actual,sel.alt].map((action,i)=>({action,reason:i===0?'real parent action':'predeclared distinct opportunity',kind:'attack',validation:'engine'}));
  const style=sel.assignment.opponentId==='baseline'?'balanced':sel.assignment.opponentId;
  const result=await comparePracticeAlternatives(sim,sel.actor,{parentGameId:sel.assignment.parentGameId,scenarioId:sel.assignment.scenarioId,split:sel.assignment.split,
    decisionId:'opportunity-v1-'+sel.sourceVersion,generatorVersion:'opportunity-v1-'+contentHash(samplingPlan).slice(0,16),
    opponent:{id:sel.assignment.opponentId,style,version:'opportunity-v1-'+sel.assignment.opponentId},
    selectedAction:sel.actual,seeds,policy:choosePracticeAction,generate:()=>structuredClone(candidates),
    maxAlternatives:2,ordinaryLimit:2,expandedLimit:2,maxCommands:220,timeoutMs:90000,budgetMs:600});
  let verified=0;
  for(const audit of result.audit){
    if(audit.status!=='complete')continue;
    const replay=await replayTape(config,{...tape,entries:[...prefix,...audit.steps]});
    if(replay.ok)verified++;
  }
  const complete=result.diagnosis.status==='verified-comparison'&&verified===4;
  const informative=complete?result.groups.filter(g=>new Set(g.alternatives.map(a=>a.outcome?.terminal?a.outcome.win:a.outcome?.vpDiff)).size>1).length:0;
  if(complete)comparisons.push(...result.groups);
  const row={assignmentId:sel.assignment.id,split:sel.assignment.split,index:sel.index,actionType:sel.actual.type,mode:sel.actual.mode??null,verified,branches:result.audit.length,commands:result.audit.reduce((n,a)=>n+a.commands,0),complete,informative,endpoint:result.diagnosis.endpoint,reason:result.diagnosis.reason??(!complete?'exact replay mismatch':null)};
  await write(sel.assignment.id+'.audit.json',{selection:sel,result,row});
  results.push(row);
  console.log(JSON.stringify({stage:'comparison',...row}));
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime changed during labels');
const saved=comparisons.length?writePracticeComparisons(join(out,'comparisons.json'),comparisons,manifest):undefined;
const summary={planSha:contentHash(samplingPlan),sourceSplitSha:manifest.sha256,parents:rows,results,selected:selections.length,completed:results.filter(r=>r.complete).length,actualBranches:results.reduce((n,r)=>n+r.branches,0),verifiedBranches:results.reduce((n,r)=>n+r.verified,0),commands:results.reduce((n,r)=>n+r.commands,0),informativeGroups:results.reduce((n,r)=>n+r.informative,0),groups:saved?.exportedGroups??0,datasetSha256:saved?.sha256};
await write('summary.json',summary);
console.log(JSON.stringify(summary));
