/**
 * Equal-budget policy ablation on the already disclosed training scenario.
 * This is neither a training run nor an independent admission tournament.
 * It must not read the closed pool. Freeze the assignments before play,
 * report every attempted game, retain exact replay and do not promote.
 */
import {readFile, mkdir, writeFile, access, rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {runPracticeGame,type PracticeRunResult} from '../../apps/server/practice/runner.ts';
import {loadAnyPracticeModel} from '../../apps/server/practice/intent-model.ts';
import {replayTape,contentHash,canonicalJson,type PracticeSimulator} from '../../apps/server/practice/simulator.ts';
import type {PracticePolicyOptions} from '../../apps/server/practice/policy.ts';
import type {Seat,Snapshot} from '@techlab/protocol';

type Mode = 'baseline'|'model'|'model-search';
type Assignment = {id:string;seed:number;seats:Record<Seat,Mode>;swap:false};
const args=process.argv.slice(2);
const opt=(name:string,defaultValue:string)=>args.includes('--'+name)?args[args.indexOf('--'+name)+1]:defaultValue;
const out=opt('out','.practice-artifacts/policy-comparison-current');
let stopAfterGame=false;
process.on('SIGINT',()=>{if(stopAfterGame)process.exit(130);stopAfterGame=true;console.log(JSON.stringify({kind:'pause-requested',reason:'SIGINT; current game will checkpoint, no next assignment'}));});
const paused=async()=>stopAfterGame||await access(join(out,'PAUSE')).then(()=>true,()=>false);
const modelPath=opt('model',''),modelSha=opt('model-sha256',''),candidateId=opt('candidate-id','candidate');
if(!modelPath||!/^[a-f0-9]{64}$/i.test(modelSha))throw Error('Supply frozen --model PATH --model-sha256 SHA --candidate-id LABEL and a new --out directory');
const exposedTrainingPlanPath='.practice-artifacts/league-v3/plan.json';
const seeds=[52731,60650] as const;
const policyBudget={budgetMs:3000,maxSimulations:256,style:'balanced' as const};
const gameBudget={maxCommands:1500,maxGameMs:300000};
const pairs:readonly [Mode,Mode][]=[['baseline','model'],['baseline','model-search'],['model','model-search']];
const assignments:Assignment[]=pairs.flatMap(([a,b],index)=>[
  {id:`A${index+1}-1`,seed:seeds[0],seats:{1:a,2:b},swap:false},
  {id:`A${index+1}-2`,seed:seeds[1],seats:{1:b,2:a},swap:false},
]);
const sha=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex');
const runtimePaths=[
  'apps/server/practice/policy.ts','apps/server/practice/runner.ts','apps/server/practice/strategy.ts',
  'apps/server/practice/intent-features-v3.ts','apps/server/practice/intent-model.ts',
  'apps/server/practice/candidates.ts','apps/server/practice/scenarios.ts','apps/server/practice/simulator.ts',
  'apps/server/practice/learning.ts','apps/server/practice/observation.ts',
  'apps/server/command-step.ts','apps/server/match.ts','apps/server/match-random.ts',
  'packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/sight.ts',
  'apps/server/mission-scoring.ts','apps/server/mission-scoring-hook.ts','apps/server/mission-options.ts',
  'apps/server/army-reference.ts','apps/server/casualties.ts','apps/server/charge-modifiers.ts','apps/server/chivalry.ts',
  'apps/server/configuration.ts','apps/server/core-stratagems.ts','apps/server/detachment-attacks.ts','apps/server/gdc-files.ts',
  'apps/server/gdc-transport.ts','apps/server/hulls.ts','apps/server/model-deployment.ts','apps/server/roster.ts','apps/server/replay-view.ts',
  'packages/protocol/armageddon-territories.ts','packages/protocol/army-reference.ts','packages/protocol/combat.ts',
  'packages/protocol/footprint-clearance.ts','packages/protocol/keywords.ts','packages/protocol/missions.ts','packages/protocol/objective-stratagems.ts',
  'packages/protocol/reserve-exit-stratagems.ts','packages/protocol/roster.ts','packages/protocol/weapon-stratagems.ts',
  'data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json','data/hull-inventory.json',
];
const runtime=async()=>Object.fromEntries(await Promise.all(runtimePaths.map(async p=>[p,sha(await readFile(p))])));
const manifest=JSON.parse(await readFile('data/gdc-11th/manifest.json','utf8')) as {commit:string};
runtimePaths.push('data/gdc-11th/'+manifest.commit+'/tyranids.json','data/gdc-11th/'+manifest.commit+'/emperors_children.json');
const current=await runtime();
const scenario=await loadPracticeScenario();
const trainPlan=JSON.parse(await readFile(exposedTrainingPlanPath,'utf8'));
if(!seeds.every(seed=>trainPlan.assignments.some((a:any)=>a.seed===seed&&a.split==='train'&&a.scenarioId===scenario.id)))
  throw Error('Predetermined seeds are not explicitly in the disclosed training split');
const model=loadAnyPracticeModel(modelPath,{rulesVersion:scenario.config.rulesVersion,sha256:modelSha});
const plan={type:'practice-equal-budget-training-ablation-v2',purpose:'disclosed training ablation only; never admission',
  scenarioId:scenario.id,scenarioHash:contentHash({seats:scenario.seats,layouts:scenario.layouts,missionPack:scenario.missionPack}),
  exposedTrainingPlanHash:sha(await readFile(exposedTrainingPlanPath)),modelSha,candidateId,modelFeatureVersion:model.featureVersion,modelDatasetHash:'datasetSha256' in model?model.datasetSha256:model.designEvidenceSha256,modelSplitHash:model.splitManifestSha256,
  rulesVersion:scenario.config.rulesVersion,runtime:current,policyBudget,gameBudget,assignments,
  constraint:'one sequential game at a time; same budgets and balanced style for both seats; fixed two training seeds; seats reversed on second seed; compare all three pairs; no promotion',
  criteria:{onlyCompletedVerifiedGamesInWDL:true,incompleteGamesRetained:true,latencyP95:'nearest rank',reportElapsedOverBudget:true,recordProbeCounts:true}};
await mkdir(out,{recursive:true});
await writeFile(join(out,'plan.json'),canonicalJson(plan)+'\n',{flag:'wx'});
const planHash=sha(await readFile(join(out,'plan.json')));
console.log(JSON.stringify({kind:'precommitted',out,planHash,assignments}));
function policy(mode:Mode):PracticePolicyOptions {
  return {...policyBudget,...(mode==='baseline'?{}:{model}),...(mode==='model-search'?{search:true}:{})};
}
type Decision=PracticeRunResult['decisions'][number]&{completedReplyComparisons?:number;searchChanged?:boolean};
function stats(decisions:Decision[]) {
  const ms=decisions.map(d=>d.elapsedMs).sort((a,b)=>a-b);
  const p95=ms.length?ms[Math.ceil(.95*ms.length)-1]:null;
  const fallbacks=decisions.filter(d=>d.fallback).length;
  return {decisions:ms.length,p95Ms:p95,maxMs:ms.at(-1)??null,
    totalMs:ms.reduce((a,b)=>a+b,0),fallbacks,fallbackRate:ms.length?fallbacks/ms.length:null,
    budgetOverruns:ms.filter(t=>t>policyBudget.budgetMs).length,
    engineProbes:decisions.reduce((sum,d)=>sum+d.simulations,0),
    maxProbes:Math.max(0,...decisions.map(d=>d.simulations)),
    probeOverruns:decisions.filter(d=>d.simulations>policyBudget.maxSimulations).length,
    completedReplyComparisons:decisions.reduce((sum,d)=>sum+(d.completedReplyComparisons??0),0),
    decisionsWithCompletedComparisons:decisions.filter(d=>(d.completedReplyComparisons??0)>0).length,
    decisionsSearchChanged:decisions.filter(d=>d.searchChanged).length,
    intentScoredDecisions:decisions.filter(d=>d.intentScored).length,
    intentFallbackDecisions:decisions.filter(d=>d.intentFallback).length,
    intentMaxAbsResidual:Math.max(0,...decisions.map(d=>Math.abs(d.intentResidual??0)))};
}
const seatScore=(state:Snapshot,seat:Seat)=>{const score=state.scores?.[seat];return {primary:score?.primary??0,
  secondary:score?.secondary??0,battleReady:score?.battleReady??0,cp:score?.cp??0,
  total:(score?.primary??0)+(score?.secondary??0)+(score?.battleReady??0)};};
type GameSummary={assignment:Assignment;finished:boolean;failure?:string;illegal:number;replayVerified:boolean;
  runtimeUnchanged:boolean;exactReplay?:unknown;digest?:string;tapeSteps:number;elapsedMs:number;scoreboard?:Record<Seat,ReturnType<typeof seatScore>>;
  participants:Record<Seat,ReturnType<typeof stats>>;firstPlayer?:Seat;layout?:string;round?:number;phase?:number;file?:string;artifactSha?:string};
const summaries:GameSummary[]=[];
const decisionsByMode:Record<Mode,Decision[]>={baseline:[],model:[],'model-search':[]};
async function saveSummary(){
  const modes=Object.fromEntries((Object.keys(decisionsByMode) as Mode[]).map(mode=>{
    const rows=summaries.flatMap(g=>([1,2] as const).filter(s=>g.assignment.seats[s]===mode).map(seat=>({g,seat})));
    const completed=rows.filter(({g})=>g.finished&&!g.illegal&&g.replayVerified&&g.runtimeUnchanged&&g.scoreboard);
    return [mode,{planned:assignments.filter(a=>a.seats[1]===mode||a.seats[2]===mode).length,attempted:rows.length,
      verified:completed.length,incomplete:rows.length-completed.length,
      wins:completed.filter(({g,seat})=>g.scoreboard![seat].total>g.scoreboard![seat===1?2:1].total).length,
      draws:completed.filter(({g,seat})=>g.scoreboard![seat].total===g.scoreboard![seat===1?2:1].total).length,
      losses:completed.filter(({g,seat})=>g.scoreboard![seat].total<g.scoreboard![seat===1?2:1].total).length,
      vpTotal:completed.reduce((t,{g,seat})=>t+g.scoreboard![seat].total,0),
      vpDiffTotal:completed.reduce((t,{g,seat})=>t+g.scoreboard![seat].total-g.scoreboard![seat===1?2:1].total,0),
      ...stats(decisionsByMode[mode])}];
  }));
  const report={type:plan.type,purpose:plan.purpose,planHash,scenarioId:scenario.id,modelSha,candidateId,modelFeatureVersion:model.featureVersion,policyBudget,gameBudget,
    finished:summaries.filter(g=>g.finished&&!g.illegal&&g.replayVerified&&g.runtimeUnchanged).length,
    planned:assignments.length,attempted:summaries.length,ablationOnly:true,admission:false,
    games:summaries,modes,searchAttribution:'Completed reply comparisons and changed selections logged directly. These establish activity of bounded search; pairwise game outcomes compare the search flag, not its internal causal contribution or population-level strength. Model determines shortlist and tie-breaking, endpoint utility ranks complete comparable branches.'};
  await writeFile(join(out,'summary.json'),JSON.stringify(report,null,2)+'\n');
  return report;
}
for(const assignment of assignments){
  if(await paused()){console.log(JSON.stringify({kind:'paused-before',assignment:assignment.id}));break;}
  const begin=performance.now();
  console.log(JSON.stringify({kind:'start',assignment}));
  let summary:GameSummary;
  try{
    if(canonicalJson(await runtime())!==canonicalJson(current))throw Error('runtime changed after precommit before game');
    if(sha(await readFile(modelPath))!==modelSha)throw Error('model changed after precommit');
    let count=0;
    const checkpointDecisions:(Decision&{action:unknown})[]=[];
    const checkpoint=async (sim:PracticeSimulator,decisionCount:number)=>{
      const file=join(out,assignment.id+'.checkpoint.json');
      await writeFile(file+'.tmp',canonicalJson({assignment,planHash,decisionCount,version:sim.version,tape:sim.tape(),snapshot:sim.snapshot(),decisions:checkpointDecisions})+'\n');
      await rename(file+'.tmp',file);
    };
    const result=await runPracticeGame(scenario,{seed:assignment.seed,swap:false,...gameBudget,
      policies:{1:policy(assignment.seats[1]),2:policy(assignment.seats[2])},
      onDecision:async(sim,seat,d)=>{checkpointDecisions.push({seat,version:sim.version,type:d.action.type,action:d.action,elapsedMs:d.elapsedMs,simulations:d.simulations,fallback:d.fallback,explanation:d.explanation,completedReplyComparisons:d.completedReplyComparisons,searchChanged:d.searchChanged,intentScored:d.intentScored,intentFallback:d.intentFallback,intentResidual:d.intentResidual});
      if(++count%50===0){await checkpoint(sim,count);console.log(JSON.stringify({kind:'progress',game:assignment.id,count,seat,last:d.action.type,elapsedMs:Math.round(performance.now()-begin)}));}}});
    const runtimeUnchanged=canonicalJson(await runtime())===canonicalJson(current);
    if(result.decisions.length!==checkpointDecisions.length||result.decisions.some((d,i)=>d.version!==checkpointDecisions[i].version||d.seat!==checkpointDecisions[i].seat))
      throw Error('Decision observer checkpoint mismatch');
    const measured=checkpointDecisions;
    const proof=await replayTape(scenario.config,result.tape);
    const replayVerified=proof.ok&&contentHash(proof.snapshot)===contentHash(result.state);
    summary={assignment,finished:result.finished,failure:result.failure,illegal:result.illegal,runtimeUnchanged,
      replayVerified,exactReplay:proof.ok?{ok:replayVerified,steps:proof.steps}:proof,
      digest:result.digest,tapeSteps:result.tape.entries.length,elapsedMs:performance.now()-begin,firstPlayer:result.state.firstPlayer,layout:result.state.layout?.id,round:result.state.round,phase:result.state.phase,
      scoreboard:{1:seatScore(result.state,1),2:seatScore(result.state,2)},
      participants:{1:stats(measured.filter(d=>d.seat===1)),2:stats(measured.filter(d=>d.seat===2))}};
    for(const seat of [1,2] as const)decisionsByMode[assignment.seats[seat]].push(...measured.filter(d=>d.seat===seat));
    const file=join(out,assignment.id+'.json');
    await writeFile(file,canonicalJson({summary,tape:result.tape,decisions:measured,final:result.state,metrics:result.metrics})+'\n',{flag:'wx'});
    summary.file=file;summary.artifactSha=sha(await readFile(file));
  }catch(error){
    const failure=String(error);
    summary={assignment,finished:false,failure,illegal:0,replayVerified:false,runtimeUnchanged:canonicalJson(await runtime())===canonicalJson(current),
      tapeSteps:0,elapsedMs:performance.now()-begin,participants:{1:stats([]),2:stats([])}};
  }
  summaries.push(summary);
  console.log(JSON.stringify({kind:'result',...summary}));
  await saveSummary();
  if(!summary.runtimeUnchanged)break;
}
console.log(JSON.stringify({kind:'completed',...await saveSummary()},null,2));
if(summaries.length!==assignments.length||summaries.some(g=>!g.finished||g.illegal||!g.replayVerified||!g.runtimeUnchanged))process.exitCode=1;
