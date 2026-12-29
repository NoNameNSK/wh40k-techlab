/**
 * Separate tactical-school curriculum export. No V6/holdout inputs, no
 * automatic merge/training. Labels are actual comparable engine endpoints,
 * never exercise names, hypothesis metrics, or legality rejection outcomes.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildExercises, buildBoundaryExercises, type ExerciseCase } from '../../apps/server/practice/exercises.ts';
import { loadPracticeScenario } from '../../apps/server/practice/scenarios.ts';
import { contentHash, canonicalJson, PracticeSimulator, replayTape, type Action } from '../../apps/server/practice/simulator.ts';
import { comparePracticeAlternatives, practiceActionId, type LeaguePolicy } from '../../apps/server/practice/league.ts';
import { createPracticeSplitManifest, writePracticeComparisons, writePracticeSplitManifest, PRACTICE_FEATURE_VERSION,
  type PracticeComparison, type PracticeParentAssignment } from '../../apps/server/practice/learning.ts';
import { generateCandidates, decisionOwners, isPracticeAction, type Candidate } from '../../apps/server/practice/candidates.ts';

const arg=process.argv.slice(2);
const out=arg.includes('--out')?arg[arg.indexOf('--out')+1]:'.practice-artifacts/curriculum-v1';
if(!out)throw Error('missing output directory');
const seeds=[43,73] as const;
const plannerSeed=0x50524143;
const source=await loadPracticeScenario();
const cases=[...await buildExercises(),...await buildBoundaryExercises()];
if(new Set(cases.map(c=>c.id)).size!==cases.length)throw Error('duplicate case ID');
// Main/boundary twins share their competency split, so a boundary variation
// of a training case is never passed off as a separate validation competency.
const validation=new Set(['control-replacement','deny-secondary']);
const assignments:PracticeParentAssignment[]=cases.map(c=>({
  parentGameId:'curriculum-v1-'+c.id,scenarioId:'tactical-school-v1-'+c.id,
  split:validation.has(c.competency)?'validation':'train',
}));
const manifest=createPracticeSplitManifest(assignments);
const paths=['apps/server/practice/exercises.ts','apps/server/practice/league.ts','apps/server/practice/policy.ts',
  'apps/server/practice/candidates.ts','apps/server/practice/strategy.ts','apps/server/practice/simulator.ts',
  'apps/server/practice/observation.ts','apps/server/practice/learning.ts','apps/server/match.ts',
  'apps/server/command-step.ts','apps/server/match-random.ts','packages/protocol/index.ts','packages/protocol/geometry.ts',
  'packages/protocol/sight.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json',
  'data/armageddon-mission-pack-2026-27.json','scripts/practice/curriculum-data.ts'];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(paths.map(async path=>[path,contentHash((await readFile(path)).toString('utf8'))])));
const fingerprint=await sourceHashes();
const plan={version:'practice-curriculum-v1',purpose:'disclosed synthetic school fixtures only, not independent evaluation',
  rulesVersion:source.config.rulesVersion,featureVersion:PRACTICE_FEATURE_VERSION,sourceHashes:fingerprint,
  manifestSha256:manifest.sha256,seeds,plannerSeed,
  continuation:'common deterministic quiet reply policy; next opponent turn-end or true terminal; no special case metric',
  validationCompetencies:[...validation].sort(),
  selections:cases.map(c=>({id:c.id,competency:c.competency,sourceExerciseRulesVersion:c.config.rulesVersion,
    snapshotHash:contentHash(c.state),firstActionIds:c.variants.map(v=>practiceActionId(v.steps[0].action)),
    ownDecisionSteps:c.variants.map(v=>v.steps.length),evaluation:c.evaluation}))};
await mkdir(out,{recursive:true});
await writeFile(join(out,'plan.json'),canonicalJson(plan)+'\n',{flag:'wx'});
writePracticeSplitManifest(join(out,'split.json'),manifest);
const preference=(type:string)=>type==='settleTurnMissions'?0:type==='approve'?1:type==='finishReaction'?1:
  /^(pass|skip|decline)/i.test(type)?2:type==='request'?3:5;
const quiet:LeaguePolicy=(obs,seat,opts)=>{
  const choices=generateCandidates(obs,seat,{layouts:opts.layouts,missionPack:opts.missionPack,
    seed:plannerSeed,maxCandidates:12,maxEngineProbes:96});
  return choices.slice().sort((a,b)=>preference(a.action.type)-preference(b.action.type))[0]?.action;
};
function ineligible(c:ExerciseCase):string|undefined{
  if(!c.state.firstPlayer)return 'not an active battle position';
  if(c.variants.some(v=>v.steps.some(s=>s.mayReject)))return 'prescribed legality/rejection control, not a pair of successful actions';
  if(c.evaluation==='reply-blocked')return 'separate scripted opponent route and rejection endpoint; not comparable VP labels';
  if(c.variants.some(v=>v.steps.length!==1))return 'unequal or multi-step prescribed actions; first-action attribution not defensible under this script';
  if(c.variants.some(v=>v.steps[0].seat!==c.seat))return 'not same acting seat';
  if(new Set(c.variants.map(v=>practiceActionId(v.steps[0].action))).size!==2)return 'same first action';
  if(c.variants.some(v=>!isPracticeAction(v.steps[0].action)))return 'non-practice action';
}
type ResultRow={id:string;split:string;status:'excluded'|'complete';reason?:string;commands?:number;groups?:number;
  informativeGroups?:number;endpoint?:string;outcomes?:unknown;verifiedReplayBranches?:number;auditFile?:string};
const comparisons:PracticeComparison[]=[];
const rows:ResultRow[]=[];
for(const [index,c] of cases.entries()){
  const assignment=assignments[index];
  const base={id:c.id,split:assignment.split};
  let reason=ineligible(c);
  if(reason){rows.push({...base,status:'excluded',reason});continue;}
  // The exercise uses the same catalogue manifest as the actual engine
  // scenario, but its synthetic layout/config is separate and fingerprinted.
  // Never mislabel a case generated against some other rules catalogue.
  const commit=source.config.rulesVersion.split(':').at(-1)!;
  if(c.config.rulesVersion!=='practice-exercise-gdc-'+commit)throw Error('exercise catalogue differs from active engine');
  const config={...c.config,rulesVersion:source.config.rulesVersion};
  const sim=new PracticeSimulator(config,c.state,seeds[0]);
  const observation=sim.observe(c.seat);
  if(!decisionOwners(observation,{layouts:config.layouts,missionPack:config.missionPack}).includes(c.seat)){
    rows.push({...base,status:'excluded',reason:'seat does not own the first decision'});continue;
  }
  const selected:Action[]=c.variants.map(v=>v.steps[0].action);
  // Confirm both alternatives with an authoritative referee before sending
  // to feature extraction. If either fails, exclude both, not a loss label.
  for(const action of selected){
    try{await sim.fork(plannerSeed).dispatch(c.seat,action);}
    catch(error){reason='first action not legal: '+String(error);break;}
  }
  if(reason){rows.push({...base,status:'excluded',reason});continue;}
  const typed:Candidate[]=selected.map((action,i)=>({action,reason:'prespecified school alternative '+(i+1),kind:'decision',validation:'engine'}));
  const result=await comparePracticeAlternatives(sim,c.seat,{...assignment,decisionId:c.id+'-first',
    generatorVersion:'school-prespecified-v1',opponent:{id:'school-quiet',version:'school-quiet-v1',style:'balanced'},
    seeds:[...seeds],policy:quiet,generate:()=>structuredClone(typed),maxCommands:160,
    maxAlternatives:2,ordinaryLimit:2,expandedLimit:2,timeoutMs:60000,budgetMs:600});
  // Replay each actual branch using its recorded engine dice. Labels are
  // excluded wholesale on any mismatch or incomplete/mixed endpoint.
  let verifiedReplayBranches=0;
  for(const audit of result.audit){
    if(audit.status!=='complete')continue;
    const replay=await replayTape(config,{format:1,rulesVersion:config.rulesVersion,initial:c.state,entries:audit.steps});
    if(replay.ok)verifiedReplayBranches++;else reason='branch exact replay failed at '+replay.step;
  }
  const complete=result.diagnosis.status==='verified-comparison'&&
    verifiedReplayBranches===selected.length*seeds.length&&!reason;
  const auditFile=c.id+'.audit.json';
  // This auxiliary file supports local reproducibility. Only opaque action
  // IDs + feature vectors + engine outcomes go into the ranker dataset.
  await writeFile(join(out,auditFile),canonicalJson({case:c.id,sourceHash:contentHash(c.state),selected,variants:c.variants.map(v=>v.id),
    diagnosis:result.diagnosis,alternatives:result.alternatives,audit:result.audit,verifiedReplayBranches})+'\n',{flag:'wx'});
  const commands=result.audit.reduce((sum,a)=>sum+a.commands,0);
  if(!complete){
    rows.push({...base,status:'excluded',reason:reason??result.diagnosis.reason??'incomplete or mixed endpoint',commands,
      verifiedReplayBranches,auditFile});
    continue;
  }
  const informative=result.groups.filter(g=>{
    const labels=g.alternatives.map(a=>a.outcome?.terminal?a.outcome.win:a.outcome?.vpDiff);
    return new Set(labels).size>1;
  }).length;
  comparisons.push(...result.groups);
  rows.push({...base,status:'complete',commands,groups:result.groups.length,informativeGroups:informative,verifiedReplayBranches,
    endpoint:result.diagnosis.endpoint,outcomes:result.groups.map(g=>({seed:g.seed,alternatives:selected.map(a=>{
      const o=g.alternatives.find(x=>x.actionId===practiceActionId(a));return {actionId:o?.actionId,outcome:o?.outcome};
    })})),auditFile});
  console.log(JSON.stringify({case:c.id,status:'complete',commands,groups:result.groups.length,informative}));
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime changed during curriculum extraction; no dataset exported');
const written=comparisons.length?writePracticeComparisons(join(out,'comparisons.json'),comparisons,manifest):undefined;
const summary={version:plan.version,purpose:plan.purpose,featureVersion:PRACTICE_FEATURE_VERSION,
  rulesVersion:source.config.rulesVersion,plannedCases:cases.length,completedCases:rows.filter(r=>r.status==='complete').length,
  excludedCases:rows.filter(r=>r.status==='excluded').length,groups:written?.exportedGroups??0,
  informativeGroups:rows.reduce((sum,r)=>sum+(r.informativeGroups??0),0),
  actualCommands:rows.reduce((sum,r)=>sum+(r.commands??0),0),verifiedReplayBranches:rows.reduce((sum,r)=>sum+(r.verifiedReplayBranches??0),0),
  perSplit:Object.fromEntries(['train','validation'].map(split=>[split,{
    cases:rows.filter(r=>r.split===split&&r.status==='complete').length,groups:written?.dataset.groups.filter(g=>g.split===split).length??0,
    informative:rows.filter(r=>r.split===split).reduce((sum,r)=>sum+(r.informativeGroups??0),0)}])),
  datasetSha256:written?.sha256,manifestSha256:manifest.sha256,rows};
await writeFile(join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(summary));
