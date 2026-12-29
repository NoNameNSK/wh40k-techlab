/** Independent closed evaluator. Run from repository root. Never trains. */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  loadEvaluationPool, createPilotPlan, runSealedSeries, savePilotReport, readCandidate, createClosedPlan,
  trainingLineageFromSplit, saveClosedReport, recheckClosedRun, recheckPilotRun, readClosedExclusion, verifyRoleDesignEvidence, verifiedV4SelectionLineage, type EvaluationPoolId,
} from '../../apps/server/practice/evaluation-runner.ts';
import { isPracticeRolePolicy, isTargetAwareGenerationPolicy, isLegacyCorrectedIntentModel } from '../../apps/server/practice/intent-model.ts';
import {verifyTargetAwareDesignEvidence} from '../../apps/server/practice/target-aware-evaluation.ts';
import { artifactFingerprint, canonicalEvaluationJSON, type EvaluationBudget } from '../../apps/server/practice/evaluation.ts';

const args=process.argv.slice(2),command=args.shift();
function opt(name:string,fallback?:string){
  const i=args.indexOf('--'+name);
  if(i<0)return fallback;
  const value=args[i+1];if(!value||value.startsWith('--'))throw Error('Missing --'+name+' value');
  return value;
}
function allOpts(name:string){const values:string[]=[];for(let i=0;i<args.length;i++)if(args[i]==='--'+name){const v=args[i+1];if(!v||v.startsWith('--'))throw Error('Missing --'+name+' value');values.push(v);}return values;}
function required(name:string){const value=opt(name);if(!value)throw Error('Required --'+name);return value;}
const integer=(name:string,fallback:number)=>{const raw=Number(opt(name,String(fallback)));if(!Number.isSafeInteger(raw)||raw<1)throw Error('Invalid positive integer --'+name);return raw;};
const numeric=(name:string,fallback:number)=>{const n=Number(opt(name,String(fallback)));if(!Number.isFinite(n)||n<0)throw Error('Invalid --'+name);return n;};
const budget:EvaluationBudget={decisionMs:integer('decision-ms',2000),maxSimulationsPerDecision:integer('max-simulations',16),
  maxDecisionsPerGame:integer('max-decisions',600),maxGameMs:integer('max-game-ms',180000)};
const show=(g:any,index:number,total:number)=>console.log(JSON.stringify({index,total,id:g.assignmentId,status:g.status,first:g.firstSeat,
  candidate:g.candidate.totalVp,incumbent:g.incumbent.totalVp,decisions:g.candidate.decisions.length+g.incumbent.decisions.length,
  illegal:g.candidate.sentIllegalCommands+g.incumbent.sentIllegalCommands,replayVerified:g.replayVerified,elapsedMs:g.elapsedMs,error:g.error}));
try{
  if(opt('target-aware-design-evidence')&&command!=='closed')throw Error('--target-aware-design-evidence only valid for closed');
  if(opt('selection-split')&&command!=='closed')throw Error('--selection-split is only valid for closed legacy corrected V4');
  const paths=allOpts('exclude-closed-manifest'),shas=allOpts('exclude-closed-sha256');
  if(paths.length!==shas.length||(paths.length&&command!=='closed')||new Set(paths).size!==paths.length||new Set(shas).size!==shas.length)
    throw Error('Supply matching unique --exclude-closed-manifest and --exclude-closed-sha256 pairs, only for closed');
  const previous=await Promise.all(paths.map((path,i)=>readClosedExclusion(path,shas[i])));
  const previousClosed=previous.length>1?previous:previous[0];
  const poolId=opt('pool','original-v1');
  if(poolId!=='original-v1'&&poolId!=='fresh-v1'&&poolId!=='fresh-v2'&&poolId!=='fresh-v3'&&poolId!=='fresh-v4'&&poolId!=='fresh-v5')throw Error('Unknown predeclared pool '+poolId);
  const setupTapes=opt('setup-tapes');
  if(setupTapes&&(command!=='pool'||poolId!=='fresh-v3'&&poolId!=='fresh-v4'))throw Error('--setup-tapes only supports fresh-v3/fresh-v4 source-only pool preflight');
  const pool=await loadEvaluationPool(poolId as EvaluationPoolId,setupTapes);
  if(command==='pool'){
    const info={rulesVersion:pool.rulesVersion,poolId:pool.poolId,poolFingerprint:pool.poolFingerprint,cases:pool.cases.map(c=>({description:c.description,purpose:c.purpose,source:c.source,preflight:c.preflight})),exclusions:pool.exclusions};
    console.log(JSON.stringify(info,null,2));
  }else if(command==='pilot'){
    const dir=required('out'),plan=await createPilotPlan(pool,budget,opt('id','pilot-v1'),{targetEffect:numeric('target-effect',.30),minimumScenarios:integer('min-scenarios',4)});
    console.log(JSON.stringify({kind:'pilot-precommitted',assignments:plan.assignments.length,planFingerprint:plan.fingerprint,poolId:pool.poolId,poolFingerprint:pool.poolFingerprint,excluded:pool.exclusions}));
    const {results}=await runSealedSeries(plan,pool,{outDir:dir,budget},show);
    const result=await savePilotReport(plan,results,dir);
    console.log(JSON.stringify({kind:'pilot-completed',...result},null,2));
  }else if(command==='closed'){
    const dir=required('out'),pilotReport=await recheckPilotRun(dirname(required('pilot')),pool);
    let lineage=await trainingLineageFromSplit(required('split'));
    const file=required('candidate'),candidate=await readCandidate(file,required('candidate-sha256'),pool.rulesVersion);
    if(candidate.splitManifestSha256!==lineage.splitManifestSha256)throw Error('Supplied training split does not match candidate provenance');
    const search=args.includes('--search');
    let candidateArtifactBytes:Buffer|undefined,roleDesignEvidenceBytes:Buffer|undefined;
    let targetAwareDesignEvidenceBytes:Buffer|undefined,targetAwareSplitBytes:Buffer|undefined,targetAwareLineageBytes:Buffer|undefined,targetAwarePlanBytes:Buffer|undefined,targetAwareSummaryBytes:Buffer|undefined;
    let selectionSplitManifestSha256:string|undefined,v4ArtifactSplitBytes:Buffer|undefined,v4SelectionSplitBytes:Buffer|undefined;
    const selectionSplit=opt('selection-split');
    if(selectionSplit){
      if(!isLegacyCorrectedIntentModel(candidate))throw Error('--selection-split is only valid for legacy corrected V4');
      lineage=await verifiedV4SelectionLineage(required('split'),selectionSplit,candidate);
      selectionSplitManifestSha256=lineage.splitManifestSha256;
      v4ArtifactSplitBytes=await readFile(required('split'));v4SelectionSplitBytes=await readFile(selectionSplit);
    }
    if(isTargetAwareGenerationPolicy(candidate)){
      if(search||opt('role-design-evidence'))throw Error('Deterministic target-aware generation requires no search or role evidence');
      candidateArtifactBytes=await readFile(file);
      targetAwareDesignEvidenceBytes=await readFile(required('target-aware-design-evidence'));
      targetAwareSplitBytes=await readFile(required('split'));
      targetAwareLineageBytes=await readFile(join(dirname(required('split')),'training-lineage.json'));
      targetAwarePlanBytes=await readFile('.practice-artifacts/soft-combat-generation-screen-v1/plan.json');
      targetAwareSummaryBytes=await readFile('.practice-artifacts/soft-combat-generation-screen-v1/summary.json');
      verifyTargetAwareDesignEvidence(targetAwareDesignEvidenceBytes,candidate,lineage,targetAwarePlanBytes,targetAwareSummaryBytes,targetAwareSplitBytes,targetAwareLineageBytes);
    }else if(opt('target-aware-design-evidence'))throw Error('Target-aware design evidence is only valid with deterministic target-aware policy');
    if(isPracticeRolePolicy(candidate)){
      if(search)throw Error('Deterministic role policy does not accept --search');
      candidateArtifactBytes=await readFile(file);
      roleDesignEvidenceBytes=await readFile(opt('role-design-evidence',join(dirname(required('split')),'design-evidence.json'))!);
      verifyRoleDesignEvidence(roleDesignEvidenceBytes,candidate,lineage);
    }else if(opt('role-design-evidence'))throw Error('Role design evidence is only valid with deterministic role policy');
    if(isLegacyCorrectedIntentModel(candidate))candidateArtifactBytes=await readFile(file);
    const criterion={targetEffect:numeric('target-effect',pilotReport.sizing.targetEffect),minimumScenarios:integer('min-scenarios',pilotReport.sizing.minimumScenarios),bootstrapSamples:integer('bootstrap-samples',10000),
      bootstrapSeed:integer('bootstrap-seed',72431),p95DecisionMs:integer('p95-ms',Math.floor(budget.decisionMs*.9)),maxFallbackRate:numeric('max-fallback',.25)};
    if(canonicalEvaluationJSON(budget)!==canonicalEvaluationJSON(pilotReport.budget))throw Error('Closed game budget differs from pilot budget');
    if(criterion.targetEffect!==pilotReport.sizing.targetEffect||criterion.minimumScenarios!==pilotReport.sizing.minimumScenarios)throw Error('Closed sizing criterion differs from precommitted pilot');
    // File must be the real checked baseline/correctness evidence, not a token string.
    const evidence=artifactFingerprint(await readFile(required('correctness-evidence')));
    const manifest=await createClosedPlan(pool,pilotReport.pilot,lineage,{candidate,id:required('candidate-id'),search,selectionSplitManifestSha256},budget,criterion,evidence,opt('id','closed-v1')!,previousClosed);
    console.log(JSON.stringify({kind:'closed-precommitted',assignments:manifest.assignments.length,fingerprint:manifest.fingerprint,sizing:manifest.sizing,
      poolId:pool.poolId,poolFingerprint:pool.poolFingerprint,candidatePolicy:isPracticeRolePolicy(candidate)?'role-aware-heuristic':isTargetAwareGenerationPolicy(candidate)?'target-aware-heuristic':search?'model-search':'model',exclusions:pool.exclusions}));
    const {results}=await runSealedSeries(manifest,pool,{outDir:dir,budget,candidateModel:candidate,search,previousClosed,candidateArtifactBytes,roleDesignEvidenceBytes,v4ArtifactSplitBytes,v4SelectionSplitBytes,targetAwareDesignEvidenceBytes,targetAwareSplitBytes,targetAwareLineageBytes,targetAwarePlanBytes,targetAwareSummaryBytes},show);
    const report=await saveClosedReport(manifest,results,dir);
    console.log(JSON.stringify(report,null,2));
    if(report.verdict==='invalid')process.exitCode=1;
  }else if(command==='recheck'){
    const report=await recheckClosedRun(required('out'),pool);
    console.log(JSON.stringify(report,null,2));
    if(report.verdict==='invalid')process.exitCode=1;
  }else throw Error('Usage: evaluate.ts pool [--pool original-v1|fresh-v1|fresh-v2|fresh-v3|fresh-v4|fresh-v5] [--setup-tapes DIR (fresh-v3/fresh-v4 only)] | pilot --out DIR | closed --out DIR --pilot PATH --split PATH --candidate PATH --candidate-sha256 SHA --candidate-id ID --correctness-evidence PATH [--exclude-closed-manifest PATH --exclude-closed-sha256 SHA]... [--pool original-v1|fresh-v1|fresh-v2|fresh-v3|fresh-v4|fresh-v5] [--role-design-evidence PATH] [--target-aware-design-evidence PATH] [--selection-split PATH (V4 only)] | recheck --out DIR');
}catch(error){console.error('Independent evaluation blocked:',error);process.exitCode=1;}
