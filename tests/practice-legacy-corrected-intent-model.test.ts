import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {existsSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {Snapshot} from '@techlab/protocol';
import {loadAnyPracticeModel,loadIntentModel,loadLegacyCorrectedIntentModel,scoreIntentResidual,isPracticeIntentModel,
  isLegacyCorrectedIntentModel,isPracticeRolePolicy,PRACTICE_LEGACY_CORRECTED_INTENT_MODEL_VERSION,
  PRACTICE_LEGACY_CORRECTED_INTENT_FEATURE_VERSION} from '../apps/server/practice/intent-model.ts';
import {INTENT_FEATURE_NAMES,intentFeaturesFromPreview} from '../apps/server/practice/intent-features-v3.ts';
import {choosePracticeAction,evaluatePracticeCandidate} from '../apps/server/practice/policy.ts';
import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash} from '../apps/server/practice/simulator.ts';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';

const rules='f27bc41:ba562bb81036eab954eaecf602011a4b7b213243';
const nominated='.practice-artifacts/paired-intent-v4-fit/legacy-cap-2.0-l2-0.01.json';
const nominatedSha='74aca320f80f455c06863c8f0e9e5098ad83a2bd84d119ff781c096599c899dc';
const sha=(x:string|Buffer)=>createHash('sha256').update(x).digest('hex');
function synthetic(){
 const n=INTENT_FEATURE_NAMES.length,features=Array(n).fill(0) as number[],weights=Array(n).fill(0) as number[];
 features[0]=1;weights[0]=.4;
 const metric={changedVsCorrectedLegacy:1,distinctParents:1,groups:2,informativeGroups:1,informativePairs:1,
   informativeOptimalChoiceRate:1,meanLossDiff:0,optimalChoiceRate:1,pairwiseAccuracy:1,
   shortGroups:1,shortMeanVpDiff:4,shortVpRegret:0,terminalGroups:1,terminalLabels:{'1.0':1},
   terminalMeanWinScore:1,terminalRegret:0};
 return {version:PRACTICE_LEGACY_CORRECTED_INTENT_MODEL_VERSION,featureVersion:PRACTICE_LEGACY_CORRECTED_INTENT_FEATURE_VERSION,
   roleAllocation:'legacy',featureNames:[...INTENT_FEATURE_NAMES],rulesVersion:rules,datasetSha256:'a'.repeat(64),splitManifestSha256:'b'.repeat(64),
   cap:2,epochs:100,learningRate:.15,l2:.01,trainingPairs:1,mean:Array(n).fill(0),scale:Array(n).fill(1),weights,
   metrics:{train:structuredClone(metric),validation:structuredClone(metric)},parity:[{actionId:'c'.repeat(64),features,heuristic:3,score:3+2*Math.tanh(.4)}]};
}
function withFile<T>(x:unknown,run:(path:string,digest:string)=>T):T{
 const dir=mkdtempSync(join(tmpdir(),'practice-v4-model-')),path=join(dir,'model.json'),raw=JSON.stringify(x);
 try{writeFileSync(path,raw);return run(path,sha(raw));}
 finally{rmSync(dir,{recursive:true,force:true});}
}
test('V4 corrected legacy artifact checks exact checksum, role, feature coordinates and Python parity', {skip:!existsSync(nominated)},()=>{
 assert.equal(sha(readFileSync(nominated)),nominatedSha);
 const m=loadAnyPracticeModel(nominated,{rulesVersion:rules,sha256:nominatedSha});
 assert.ok(isLegacyCorrectedIntentModel(m));assert.ok(isPracticeIntentModel(m));assert.equal(isPracticeRolePolicy(m),false);
 assert.equal(m.roleAllocation,'legacy');assert.equal(m.featureVersion,PRACTICE_LEGACY_CORRECTED_INTENT_FEATURE_VERSION);
 assert.equal(m.sha256,nominatedSha);assert.equal(m.cap,2);assert.equal(m.trainingPairs,34);
 assert.deepEqual(m.featureNames,INTENT_FEATURE_NAMES);assert.equal(m.featureNames.length,24);
 for(const p of m.parity)assert.ok(Math.abs(scoreIntentResidual(m,p.heuristic,p.features)-p.score)<1e-10);
 assert.throws(()=>loadAnyPracticeModel(nominated,{rulesVersion:'different:rules',sha256:nominatedSha}),/rules version/);
 assert.throws(()=>loadAnyPracticeModel(nominated,{rulesVersion:rules,sha256:'0'.repeat(64)}),/checksum/);
 assert.throws(()=>loadIntentModel(nominated,{rulesVersion:rules,sha256:nominatedSha}));
});

test('V4 corrected legacy strict fresh-checkout loader and bounded scoring preserve V3 mathematics',()=>{
 withFile(synthetic(),(path,sha256)=>{
  const m=loadAnyPracticeModel(path,{rulesVersion:rules,sha256});
  assert.ok(isLegacyCorrectedIntentModel(m));assert.equal(m.sha256,sha256);
  const p=m.parity[0];assert.equal(scoreIntentResidual(m,p.heuristic,p.features),p.score);
  const zero={...m,weights:m.weights.map(()=>0)};
  assert.equal(scoreIntentResidual(zero,p.heuristic,p.features),p.heuristic);
  for(const v of [-1,1]){
   const extreme={...m,weights:m.weights.map(()=>1e6),scale:m.scale.map(()=>1e-12)};
   assert.ok(Math.abs(scoreIntentResidual(extreme,0,m.weights.map(()=>v)))<=m.cap);
  }
 });
});
test('V4 rehashed incompatible role/versions/grid/metadata/metrics/parity are rejected',()=>{
 const mutations:Array<(x:any)=>void>=[
  x=>x.roleAllocation='role-aware-candidate',
  x=>x.version='practice-role-intent-residual-v4',
  x=>x.featureVersion='practice-role-intent-v4',
  x=>x.featureNames.reverse(),
  x=>x.cap=3,
  x=>x.l2=.5,
  x=>x.epochs=99,
  x=>x.trainingPairs=2,
  x=>x.scale[0]=0,
  x=>x.scale[0]=1e-9,
  x=>x.metrics.train.changedVsCorrectedLegacy=3,
  x=>x.metrics.validation.shortGroups=0,
  x=>x.metrics.train.terminalLabels={'0.3':1},
  x=>x.metrics.train.terminalMeanWinScore=.5,
  x=>x.metrics.validation.terminalLabels={'1.0':2},
  x=>x.metrics.train.informativeGroups=0,
  x=>x.metrics.validation.shortMeanVpDiff=null,
  x=>x.metrics.validation.shortVpRegret=-1,
  x=>x.metrics.validation.changedVsBaseline=0,
  x=>delete x.metrics.train.terminalRegret,
  x=>x.parity[0].score+=.1,
  x=>x.parity[0].actionId='not-a-hash',
  x=>x.parity[0].features[0]=2,
  x=>x.datasetSha256='invalid',
  x=>x.rulesVersion='other:rules',
  x=>Object.assign(x,{unknown:'extra'}),
 ];
 for(const [i,mutate] of mutations.entries()){
   const body=synthetic();mutate(body);
   withFile(body,(path,sha256)=>assert.throws(()=>loadAnyPracticeModel(path,{rulesVersion:rules,sha256}),undefined,'mutation '+i));
 }
});

test('loaded V4 executes real legal decision under the corrected legacy allocator without silent fallback', {skip:!existsSync(nominated)},async()=>{
 const scenario=await loadPracticeScenario();
 const model=loadLegacyCorrectedIntentModel(nominated,{rulesVersion:scenario.config.rulesVersion,sha256:nominatedSha});
 const state=JSON.parse(readFileSync(new URL('./fixtures/practice-movement-starvation.json',import.meta.url),'utf8')) as Snapshot;
 const seat=state.active,observation=observePlayer(state,seat),sourceHash=contentHash(state),plannerSeed=0x50524143;
 const options={layouts:scenario.layouts,missionPack:scenario.missionPack,budgetMs:10000,maxSimulations:256,plannerSeed,style:'balanced' as const};
 const legacyPlan=buildTurnPlan(observation,seat,undefined,options.style,'legacy');
 const callerPlan=buildTurnPlan(observation,seat,undefined,options.style,'role-aware-candidate');
 const decision=await choosePracticeAction(state,seat,{...options,model,plan:callerPlan});
 assert.ok(decision);assert.equal(decision.roleAllocationUsed,'legacy');assert.deepEqual(decision.plan,legacyPlan);
 assert.equal(decision.intentScored,true);assert.equal(decision.intentFallback,false);assert.equal(decision.fallback,false);
 assert.equal(decision.intentFeatures?.length,24);
 // The chosen feature vector and prior are the exact corrected-legacy legal
 // preview, not the V2 feature score or the supplied role-aware plan.
 const next=withEvaluationSeed(plannerSeed,()=>applyAction(structuredClone(observation),[],seat,decision.action,scenario.layouts,scenario.missionPack).state);
 const expectedFeatures=intentFeaturesFromPreview(observation,next,seat,decision.action,legacyPlan).features;
 const expectedPrior=evaluatePracticeCandidate(observation,seat,decision.action,{...options,roleAllocation:'legacy',plan:legacyPlan}).heuristic;
 assert.deepEqual(decision.intentFeatures,expectedFeatures);
 assert.ok(Math.abs(decision.heuristic-expectedPrior)<1e-8);
 assert.ok(Math.abs(decision.intentResidual!-(scoreIntentResidual(model,expectedPrior,expectedFeatures)-expectedPrior))<1e-8);
 assert.ok(Math.abs(decision.intentResidual!)<=model.cap+1e-8);
 const sim=new PracticeSimulator(scenario.config,state,777);
 await sim.dispatch(seat,decision.action);
 assert.equal(contentHash(state),sourceHash,'policy and simulator preserve source observation');
 await assert.rejects(choosePracticeAction(state,seat,{...options,model,roleAllocation:'role-aware-candidate'}),/incompatible legacy corrected V4 role/);
 const malformed={...model,weights:model.weights.map(()=>NaN)};
 await assert.rejects(choosePracticeAction(state,seat,{...options,model:malformed}),/legacy corrected V4 intent scoring failed/);
});
