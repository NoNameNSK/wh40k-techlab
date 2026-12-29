import assert from 'node:assert/strict';
import {test} from 'node:test';
import {existsSync,readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readCandidate,legacyV4Descriptor,checkLegacyV4Artifact,LEGACY_V4_MODEL_COPY,captureLegacyV4Decision,
  makeLegacyV4DecisionAudit,checkLegacyV4DecisionAudit,replayLegacyV4DecisionTape,verifiedV4SelectionLineage,LEGACY_V4_ARTIFACT_SPLIT_COPY,LEGACY_V4_SELECTION_SPLIT_COPY,
  type LegacyV4DecisionRecord} from '../apps/server/practice/evaluation-runner.ts';
import {artifactFingerprint,type EvaluationAssignment} from '../apps/server/practice/evaluation.ts';
import {isLegacyCorrectedIntentModel,loadAnyPracticeModel,PRACTICE_LEGACY_CORRECTED_INTENT_MODEL_VERSION,
  PRACTICE_LEGACY_CORRECTED_INTENT_FEATURE_VERSION,type PracticeLegacyCorrectedIntentModel} from '../apps/server/practice/intent-model.ts';
import {INTENT_FEATURE_NAMES} from '../apps/server/practice/intent-features-v3.ts';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';
import {runPracticeGame} from '../apps/server/practice/runner.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest} from '../apps/server/practice/learning.ts';

const H=artifactFingerprint;
const artifact='.practice-artifacts/paired-intent-v4-fit/legacy-cap-2.0-l2-0.01.json';
const digest='74aca320f80f455c06863c8f0e9e5098ad83a2bd84d119ff781c096599c899dc';
const rules='f27bc41:ba562bb81036eab954eaecf602011a4b7b213243';
function syntheticBytes(){
 const n=INTENT_FEATURE_NAMES.length,features=Array(n).fill(0),weights=Array(n).fill(0);
 features[0]=1;weights[0]=.3;
 const metric={changedVsCorrectedLegacy:1,distinctParents:1,groups:1,informativeGroups:1,informativePairs:1,informativeOptimalChoiceRate:1,
  meanLossDiff:0,optimalChoiceRate:1,pairwiseAccuracy:1,shortGroups:1,shortMeanVpDiff:4,shortVpRegret:0,terminalGroups:0,
  terminalLabels:{},terminalMeanWinScore:null,terminalRegret:null};
 return Buffer.from(JSON.stringify({version:PRACTICE_LEGACY_CORRECTED_INTENT_MODEL_VERSION,
  featureVersion:PRACTICE_LEGACY_CORRECTED_INTENT_FEATURE_VERSION,roleAllocation:'legacy',featureNames:[...INTENT_FEATURE_NAMES],
  rulesVersion:rules,datasetSha256:H('dataset'),splitManifestSha256:H('split'),cap:2,l2:.01,epochs:100,learningRate:.15,
  trainingPairs:1,mean:Array(n).fill(0),scale:Array(n).fill(1),weights,
  metrics:{train:metric,validation:metric},parity:[{actionId:H('parity'),features,heuristic:3,score:3+2*Math.tanh(.3)}]}));
}
const assignmentFor=(model:PracticeLegacyCorrectedIntentModel):EvaluationAssignment=>{
 const roster={id:'disclosed-roster',fingerprint:H('roster'),faction:'Tyranids',detachment:'Talons of the Norn Queen'};
 return {id:'disclosed-regression',scenarioId:'disclosed',scenarioKey:H('disclosed'),seed:52731,candidateSeat:1,firstSeat:1,candidateArmy:0,
  seatRosters:[roster,roster],candidate:{id:'v4',rulesVersion:model.rulesVersion,fingerprint:model.sha256,legacyCorrectedV4:legacyV4Descriptor(model)},
  incumbent:{id:'baseline',rulesVersion:model.rulesVersion,fingerprint:H('baseline')},
  budget:{decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000}};
};
test('V4 manifest pin and immutable copied artifact are mutually required; legacy no-copy remains valid',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'practice-v4-audit-')),path=join(dir,LEGACY_V4_MODEL_COPY);
 try{
  const bytes=syntheticBytes(),sha=H(bytes);writeFileSync(path,bytes);
  const model=loadAnyPracticeModel(path,{rulesVersion:rules,sha256:sha});assert.ok(isLegacyCorrectedIntentModel(model));
  const a=assignmentFor(model);
  const manifest={candidate:a.candidate,rulesVersion:rules};
  const execution={kind:'closed' as const,candidatePolicy:'model' as const,
    legacyCorrectedV4:legacyV4Descriptor(model),v4ModelArtifactSha256:sha};
  assert.deepEqual(checkLegacyV4Artifact(dir,manifest,execution),model);
  assert.throws(()=>checkLegacyV4Artifact(dir,manifest,{kind:'closed',candidatePolicy:'model'}),/execution descriptor/);
  assert.throws(()=>checkLegacyV4Artifact(dir,{...manifest,candidate:{...manifest.candidate,legacyCorrectedV4:undefined}},execution),/Unbound/);
  assert.throws(()=>checkLegacyV4Artifact(dir,manifest,{...execution,legacyCorrectedV4:{...execution.legacyCorrectedV4,cap:1}}),/execution descriptor/);
  assert.throws(()=>checkLegacyV4Artifact(dir,manifest,{...execution,v4ModelArtifactSha256:H('fake')}),/execution descriptor/);
  assert.throws(()=>checkLegacyV4Artifact(dir,manifest,{...execution,candidatePolicy:'role-aware-heuristic'}),/execution descriptor/);
  writeFileSync(path,Buffer.from('bad'));
  assert.throws(()=>checkLegacyV4Artifact(dir,manifest,execution),/checksum/);
  rmSync(path);
  assert.throws(()=>checkLegacyV4Artifact(dir,manifest,execution),/ENOENT/);
  assert.equal(checkLegacyV4Artifact(dir,{...manifest,candidate:a.incumbent},{kind:'closed',candidatePolicy:'model'}),undefined);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('actual V4 pin audits real legal disclosed decisions, exact tape/observation and residual parity; negative controls fail',async()=>{
 const base=await loadPracticeScenario(),dir=mkdtempSync(join(tmpdir(),'practice-v4-actual-audit-')),path=join(dir,'model.json');
 try{
  // Actual candidate if available; fresh checkout still exercises equivalent
  // typed/residual dispatch using a strict synthetic model file.
  const actual=existsSync(artifact),bytes=actual?readFileSync(artifact):syntheticBytes(),sha=H(bytes);
  if(actual)assert.equal(sha,digest);
  writeFileSync(path,bytes);
  const model=await readCandidate(path,sha,base.config.rulesVersion);
  assert.ok(isLegacyCorrectedIntentModel(model));
  const records:LegacyV4DecisionRecord[]=[];
  const run=await runPracticeGame(base,{seed:52731,maxCommands:32,maxGameMs:90000,
    policies:{1:{model,budgetMs:3000,maxSimulations:256,plannerSeed:111},2:{budgetMs:3000,maxSimulations:256,plannerSeed:222}},
    onDecision:(sim,seat,decision)=>{records.push(captureLegacyV4Decision(sim,seat,decision));}});
  assert.equal(run.illegal,0,run.failure);assert.equal(run.decisions.length,32);
  const assignment=assignmentFor(model);
  const expected={candidate:run.decisions.filter(d=>d.seat===1),incumbent:run.decisions.filter(d=>d.seat===2),illegal:0};
  const audit=makeLegacyV4DecisionAudit(records,1,model);
  assert.ok(audit.candidateScoredDecisions>0&&audit.incumbentLegacyDecisions>0);
  assert.equal(checkLegacyV4DecisionAudit(audit,assignment,run.tape,model,expected),undefined);
  const replay=await replayLegacyV4DecisionTape(base.config,run.tape,audit);
  assert.ok(replay.ok);assert.equal(contentHash(replay.snapshot),run.digest);
  assert.throws(()=>checkLegacyV4DecisionAudit(undefined,assignment,run.tape,model,expected),/Missing/);
  assert.throws(()=>checkLegacyV4DecisionAudit({...audit,candidateScoredDecisions:0},assignment,run.tape,model,expected),/fingerprint/);
  assert.throws(()=>checkLegacyV4DecisionAudit(audit,assignment,run.tape,model,{...expected,candidate:[]}),/count/);
  const mutate=(f:(r:LegacyV4DecisionRecord[])=>void)=>{
    const next=structuredClone(records);f(next);return makeLegacyV4DecisionAudit(next,1,model);
  };
  const firstScored=(r:LegacyV4DecisionRecord[])=>r.find(d=>d.seat===1&&d.intentScored)!;
  assert.equal(checkLegacyV4DecisionAudit(mutate(r=>firstScored(r).mode='role-aware-candidate'),assignment,run.tape,model,expected),
    'Legacy corrected V4 decision allocation mismatch');
  assert.equal(checkLegacyV4DecisionAudit(mutate(r=>r.find(d=>d.seat===2)!.intentResidual=.2),assignment,run.tape,model,expected),
    'Legacy corrected V4 incumbent residual mismatch');
  assert.equal(checkLegacyV4DecisionAudit(mutate(r=>firstScored(r).intentResidual=model.cap+1),assignment,run.tape,model,expected),
    'Legacy corrected V4 invalid scored residual');
  assert.equal(checkLegacyV4DecisionAudit(mutate(r=>firstScored(r).intentResidual=firstScored(r).intentResidual===0?.3:0),assignment,run.tape,model,expected),
    'Legacy corrected V4 residual parity mismatch');
  assert.equal(checkLegacyV4DecisionAudit(mutate(r=>firstScored(r).intentFallback=true),assignment,run.tape,model,expected),
    'Legacy corrected V4 missing score telemetry or intent fallback');
  assert.equal(checkLegacyV4DecisionAudit(mutate(r=>{
    const d=firstScored(r);d.intentScored=false;delete d.intentResidual;delete d.intentFeatures;
  }),assignment,run.tape,model,expected),'Legacy corrected V4 silent unscored ordinary decision');
  assert.throws(()=>checkLegacyV4DecisionAudit(mutate(r=>r[0].version++),assignment,run.tape,model,expected),/command sequence/);
  assert.throws(()=>checkLegacyV4DecisionAudit(mutate(r=>r[0].action={type:'request'}),assignment,run.tape,model,expected),/command sequence/);
  const publicIndex=records.findIndex(d=>d.seat===1&&d.intentScored),publicTape=structuredClone(run.tape);
  const publicAction={type:'resolveAttackRoll' as const,choice:'keep' as const};
  publicTape.entries[publicIndex+2].action=publicAction;
  const publicAudit=mutate(r=>{
    const d=r[publicIndex];d.action=publicAction;d.intentScored=false;delete d.intentResidual;delete d.intentFeatures;
    d.explanation=['keep resolved roll','legacy corrected V4 unavailable for public-only decision or budget fallback'];
  });
  assert.equal(checkLegacyV4DecisionAudit(publicAudit,assignment,publicTape,model,expected),undefined);
  const unmarkedPublic=makeLegacyV4DecisionAudit(publicAudit.records.map((d,i)=>i===publicIndex?{...d,explanation:['keep resolved roll']}:d),1,model);
  assert.equal(checkLegacyV4DecisionAudit(unmarkedPublic,assignment,publicTape,model,expected),'Legacy corrected V4 unscored decision missing explicit reason');
  const hiddenMutation=mutate(r=>r[0].observationSha256=H('fabricated observation'));
  assert.equal(checkLegacyV4DecisionAudit(hiddenMutation,assignment,run.tape,model,expected),undefined);
  const observed=await replayLegacyV4DecisionTape(base.config,run.tape,hiddenMutation);
  assert.ok(!observed.ok);assert.match(observed.reason,/observation mismatch/);
  const zero=mutate(rs=>rs.filter(d=>d.seat===1).forEach(d=>{d.intentScored=false;d.intentFallback=false;d.fallback=true;d.explanation=['legacy corrected V4 unavailable for public-only decision or budget fallback'];delete d.intentResidual;delete d.intentFeatures;}));
  assert.equal(checkLegacyV4DecisionAudit(zero,assignment,run.tape,model,{...expected,candidate:expected.candidate.map(d=>({...d,fallback:true}))}),
    'Legacy corrected V4 missing actual learned/legacy decisions');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('V4 combined selection lineage is a verified same-split superset, pinned alongside original fitted split',async()=>{
 const base=await loadPracticeScenario(),dir=mkdtempSync(join(tmpdir(),'practice-v4-selection-split-'));
 try{
  const before=createPracticeSplitManifest([
    {parentGameId:'disclosed-train-original',scenarioId:base.id,split:'train'},
    {parentGameId:'disclosed-validation-original',scenarioId:base.id,split:'validation'},
  ]);
  const after=createPracticeSplitManifest([...before.parents,
    {parentGameId:'disclosed-train-extra',scenarioId:base.id,split:'train'},
    {parentGameId:'disclosed-validation-extra',scenarioId:base.id,split:'validation'},
  ]);
  const beforePath=join(dir,'split-original.json'),afterPath=join(dir,'split-selection.json');
  writePracticeSplitManifest(beforePath,before);writePracticeSplitManifest(afterPath,after);
  const path=join(dir,LEGACY_V4_MODEL_COPY),body=JSON.parse(syntheticBytes().toString('utf8'));
  body.splitManifestSha256=before.sha256;const bytes=Buffer.from(JSON.stringify(body)),sha=H(bytes);writeFileSync(path,bytes);
  const model=loadAnyPracticeModel(path,{rulesVersion:rules,sha256:sha});assert.ok(isLegacyCorrectedIntentModel(model));
  const lineage=await verifiedV4SelectionLineage(beforePath,afterPath,model);
  assert.equal(lineage.splitManifestSha256,after.sha256);
  assert.equal(lineage.training.parentGameIds.length,2);assert.equal(lineage.validation.parentGameIds.length,2);
  const pin=legacyV4Descriptor(model,lineage.splitManifestSha256);
  assert.equal(pin.artifactSplitManifestSha256,before.sha256);assert.equal(pin.selectionSplitManifestSha256,after.sha256);
  const a=assignmentFor(model);
  const manifest={candidate:{...a.candidate,legacyCorrectedV4:pin},rulesVersion:rules,trainingLineage:lineage.training,validationLineage:lineage.validation};
  const execution={kind:'closed' as const,candidatePolicy:'model' as const,legacyCorrectedV4:pin,v4ModelArtifactSha256:sha};
  assert.throws(()=>checkLegacyV4Artifact(dir,manifest,execution),/ENOENT/);
  writeFileSync(join(dir,LEGACY_V4_ARTIFACT_SPLIT_COPY),readFileSync(beforePath));
  writeFileSync(join(dir,LEGACY_V4_SELECTION_SPLIT_COPY),readFileSync(afterPath));
  assert.deepEqual(checkLegacyV4Artifact(dir,manifest,execution),model);
  const reassigned=createPracticeSplitManifest(before.parents.map(p=>({...p,split:p.split==='train'?'validation':'train'})));
  const reassignedPath=join(dir,'split-reassigned.json');writePracticeSplitManifest(reassignedPath,reassigned);
  await assert.rejects(verifiedV4SelectionLineage(beforePath,reassignedPath,model),/reassigns or omits/);
  await assert.rejects(verifiedV4SelectionLineage(afterPath,beforePath,model),/artifact split differs/);
  assert.throws(()=>checkLegacyV4Artifact(dir,{...manifest,trainingLineage:{...lineage.training,parentGameIds:['disclosed-train-original']}},execution),/selection split differs/);
  writeFileSync(join(dir,LEGACY_V4_SELECTION_SPLIT_COPY),readFileSync(reassignedPath));
  assert.throws(()=>checkLegacyV4Artifact(dir,manifest,execution),/split SHA mismatch/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
