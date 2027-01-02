/** Validation-nominated residual model loader. Loading is not admission or
 * activation. Version and SHA are explicit; V2 loader remains unchanged. */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {loadPracticeModel,type PracticeModel,type LoadedPracticeModel} from './learning.ts';
import {INTENT_FEATURE_NAMES,INTENT_FEATURE_VERSION} from './intent-features-v3.ts';

export const PRACTICE_INTENT_MODEL_VERSION='practice-intent-residual-prototype-v3' as const;
export type PracticeIntentModel={
  version:typeof PRACTICE_INTENT_MODEL_VERSION;
  featureVersion:typeof INTENT_FEATURE_VERSION;
  featureNames:readonly string[];
  rulesVersion:string;datasetSha256:string;splitManifestSha256:string;
  cap:number;epochs:number;learningRate:number;l2:number;trainingPairs:number;
  mean:number[];scale:number[];weights:number[];
  metrics:Record<string,unknown>;
  parity:Array<{actionId:string;features:number[];heuristic:number;score:number}>;
  sha256:string;
};
export const PRACTICE_LEGACY_CORRECTED_INTENT_MODEL_VERSION='practice-legacy-corrected-intent-residual-v4' as const;
export const PRACTICE_LEGACY_CORRECTED_INTENT_FEATURE_VERSION='practice-legacy-corrected-intent-v4' as const;
/** V4 is trained against the corrected LEGACY allocator. Although its 24
 * coordinates and residual formula match V3, its prior/metadata do not. */
export type PracticeLegacyCorrectedIntentModel=Omit<PracticeIntentModel,'version'|'featureVersion'>&{
  version:typeof PRACTICE_LEGACY_CORRECTED_INTENT_MODEL_VERSION;
  featureVersion:typeof PRACTICE_LEGACY_CORRECTED_INTENT_FEATURE_VERSION;
  roleAllocation:'legacy';
};
export type PracticeResidualModel=PracticeIntentModel|PracticeLegacyCorrectedIntentModel;
export const PRACTICE_ROLE_POLICY_VERSION='practice-role-policy-v1' as const;
export const PRACTICE_ROLE_FEATURE_VERSION='practice-role-allocation-v1' as const;
/** A deterministic allocation policy descriptor, not a learned weight file.
 * Admission still requires the same independent manifest/report gate. */
export type PracticeRolePolicy={
  version:typeof PRACTICE_ROLE_POLICY_VERSION;
  featureVersion:typeof PRACTICE_ROLE_FEATURE_VERSION;
  rulesVersion:string;
  splitManifestSha256:string;
  designEvidenceSha256:string;
  strategySha256:string;
  allocation:'role-aware-candidate';
  sha256:string;
};
export const PRACTICE_TARGET_AWARE_GENERATION_POLICY_VERSION='practice-target-aware-generation-policy-v1' as const;
export const PRACTICE_TARGET_AWARE_GENERATION_FEATURE_VERSION='practice-target-aware-generation-v1' as const;
/** Deterministic candidate-generation policy, not trained weights or admission. */
export type PracticeTargetAwareGenerationPolicy={
  version:typeof PRACTICE_TARGET_AWARE_GENERATION_POLICY_VERSION;
  featureVersion:typeof PRACTICE_TARGET_AWARE_GENERATION_FEATURE_VERSION;
  rulesVersion:string;splitManifestSha256:string;designEvidenceSha256:string;
  strategySha256:string;candidatesSha256:string;policySha256:string;
  roleAllocation:'legacy';combatGeneration:'target-aware-v1';sha256:string;
};
export type AnyPracticeModel=PracticeModel|PracticeResidualModel|PracticeRolePolicy|PracticeTargetAwareGenerationPolicy;
export type LoadedAnyPracticeModel=LoadedPracticeModel|PracticeResidualModel|PracticeRolePolicy|PracticeTargetAwareGenerationPolicy;
export function isTargetAwareGenerationPolicy(model:AnyPracticeModel|undefined|null):model is PracticeTargetAwareGenerationPolicy{
  return model?.version===PRACTICE_TARGET_AWARE_GENERATION_POLICY_VERSION;
}
export function isPracticeRolePolicy(model:AnyPracticeModel|undefined|null):model is PracticeRolePolicy{
  return model?.version===PRACTICE_ROLE_POLICY_VERSION;
}
export function isLegacyCorrectedIntentModel(model:AnyPracticeModel|undefined|null):model is PracticeLegacyCorrectedIntentModel{
  return model?.version===PRACTICE_LEGACY_CORRECTED_INTENT_MODEL_VERSION;
}
export function isPracticeIntentModel(model:AnyPracticeModel|undefined|null):model is PracticeResidualModel{
  return model?.version===PRACTICE_INTENT_MODEL_VERSION||isLegacyCorrectedIntentModel(model);
}
const sha=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
const record=(x:unknown,label:string):Record<string,unknown>=>{
  if(!x||typeof x!=='object'||Array.isArray(x))throw Error(label+': expected object');
  return x as Record<string,unknown>;
};
function exactKeys(value:unknown,names:readonly string[],label:string){
  const obj=record(value,label);
  if(Object.keys(obj).length!==names.length||names.some(k=>!Object.hasOwn(obj,k))||Object.keys(obj).some(k=>!names.includes(k)))
    throw Error(label+': unexpected or missing fields');
  return obj;
}
function finite(x:unknown,label:string,lo=-1e9,hi=1e9){
  if(typeof x!=='number'||!Number.isFinite(x)||x<lo||x>hi)throw Error(label+': invalid finite number');
  return Object.is(x,-0)?0:x;
}
function integer(x:unknown,label:string,lo:number,hi:number){
  const n=finite(x,label,lo,hi);if(!Number.isSafeInteger(n))throw Error(label+': invalid integer');return n;
}
function digest(x:unknown,label:string){
  if(typeof x!=='string'||!/^[a-f0-9]{64}$/.test(x))throw Error(label+': expected SHA-256');return x;
}
function identifier(x:unknown,label:string){
  if(typeof x!=='string'||!/^[A-Za-z0-9_.:@/-]{1,160}$/.test(x))throw Error(label+': expected opaque identifier');return x;
}
function vector(value:unknown,label:string,lo:number,hi:number):number[]{
  if(!Array.isArray(value)||value.length!==INTENT_FEATURE_NAMES.length)throw Error(label+': invalid feature shape');
  return value.map((x,i)=>finite(x,label+' '+INTENT_FEATURE_NAMES[i],lo,hi));
}
const metricNames=['changedVsBaseline','distinctParents','groups','informativeGroups','informativeOptimalChoiceRate',
  'informativePairs','meanLossDiff','optimalChoiceRate','pairwiseAccuracy','shortVpRegret','terminalRegret'] as const;
function checkMetrics(value:unknown){
  const m=exactKeys(value,['train','validation'],'residual metrics');
  for(const split of ['train','validation'] as const){
    const x=exactKeys(m[split],metricNames,'residual metrics '+split);
    for(const k of ['changedVsBaseline','distinctParents','groups','informativeGroups','informativePairs'] as const)integer(x[k],k,0,1e9);
    if((x.informativeGroups as number)>(x.groups as number)||(x.changedVsBaseline as number)>(x.groups as number)||
      (x.distinctParents as number)>(x.groups as number))throw Error('residual metrics inconsistent groups');
    for(const k of ['informativeOptimalChoiceRate','optimalChoiceRate','pairwiseAccuracy','terminalRegret'] as const)
      if(x[k]!==null)finite(x[k],k,0,1);
    if(x.meanLossDiff!==null)finite(x.meanLossDiff,'meanLossDiff');
    if(x.shortVpRegret!==null)finite(x.shortVpRegret,'shortVpRegret',0,1e9);
  }
  return m;
}
/** Return baseline heuristic + bounded residual, not residual alone.
 * The Python training normalization uses a fixed +-12 clamp. */
export function scoreIntentResidual(model:PracticeResidualModel,heuristic:number,features:readonly number[]){
  const base=finite(heuristic,'baseline heuristic');
  const input=vector(features,'intent',-1-1e-9,1+1e-9);
  let sum=0;
  for(let i=0;i<input.length;i++){
    const normalized=Math.max(-12,Math.min(12,(input[i]-model.mean[i])/model.scale[i]));
    sum+=normalized*model.weights[i];
  }
  if(!Number.isFinite(sum))throw Error('nonfinite residual');
  const score=base+model.cap*Math.tanh(sum);
  if(!Number.isFinite(score))throw Error('nonfinite intent score');
  return score;
}
export function loadIntentModel(path:string,expected:{rulesVersion:string;sha256:string}):PracticeIntentModel{
  const raw=readFileSync(path),actual=sha(raw);
  if(actual!==digest(expected.sha256,'model SHA-256'))throw Error('model checksum mismatch');
  const m=exactKeys(JSON.parse(raw.toString('utf8')),['version','featureVersion','featureNames','rulesVersion','datasetSha256',
    'splitManifestSha256','cap','epochs','learningRate','l2','trainingPairs','mean','scale','weights','metrics','parity'],'intent model');
  if(m.version!==PRACTICE_INTENT_MODEL_VERSION||m.featureVersion!==INTENT_FEATURE_VERSION||
    JSON.stringify(m.featureNames)!==JSON.stringify(INTENT_FEATURE_NAMES))throw Error('incompatible intent model feature version/order');
  const rulesVersion=identifier(m.rulesVersion,'rules version');
  if(rulesVersion!==identifier(expected.rulesVersion,'expected rules version'))throw Error('incompatible model rules version');
  const cap=finite(m.cap,'residual cap',Number.MIN_VALUE,2);
  const epochs=integer(m.epochs,'epochs',1,1000),learningRate=finite(m.learningRate,'learning rate',Number.MIN_VALUE,1),
    l2=finite(m.l2,'l2',0,100),trainingPairs=integer(m.trainingPairs,'training pairs',1,10_000_000);
  const mean=vector(m.mean,'mean',-1-1e-9,1+1e-9),scale=vector(m.scale,'scale',1e-12,2),
    weights=vector(m.weights,'weights',-1e6,1e6);
  const metrics=checkMetrics(m.metrics);
  if(!Array.isArray(m.parity)||!m.parity.length||m.parity.length>64)throw Error('missing intent parity examples');
  const seen=new Set<string>();
  const parity=m.parity.map(value=>{
    const p=exactKeys(value,['actionId','features','heuristic','score'],'intent parity');
    const actionId=identifier(p.actionId,'parity action ID');
    if(seen.has(actionId))throw Error('duplicate parity example');seen.add(actionId);
    return {actionId,features:vector(p.features,'parity features',-1-1e-9,1+1e-9),
      heuristic:finite(p.heuristic,'parity heuristic'),score:finite(p.score,'parity score')};
  });
  const model:PracticeIntentModel={version:PRACTICE_INTENT_MODEL_VERSION,featureVersion:INTENT_FEATURE_VERSION,featureNames:[...INTENT_FEATURE_NAMES],
    rulesVersion,datasetSha256:digest(m.datasetSha256,'dataset hash'),splitManifestSha256:digest(m.splitManifestSha256,'split hash'),
    cap,epochs,learningRate,l2,trainingPairs,mean,scale,weights,metrics,parity,sha256:actual};
  for(const p of parity){
    const actualScore=scoreIntentResidual(model,p.heuristic,p.features);
    if(Math.abs(actualScore-p.score)>1e-8*Math.max(1,Math.abs(p.score)))throw Error('Python/TypeScript intent model parity mismatch: '+p.actionId);
  }
  return model;
}
/** Paired V4 fit reports short-horizon VP and terminal win labels separately.
 * Never reinterpret these metrics as the V3 combined baseline schema. */
const legacyCorrectedMetricNames=['changedVsCorrectedLegacy','distinctParents','groups','informativeGroups',
 'informativeOptimalChoiceRate','informativePairs','meanLossDiff','optimalChoiceRate','pairwiseAccuracy',
 'shortGroups','shortMeanVpDiff','shortVpRegret','terminalGroups','terminalLabels','terminalMeanWinScore','terminalRegret'] as const;
function checkLegacyCorrectedMetrics(value:unknown,trainingPairs:number){
  const m=exactKeys(value,['train','validation'],'legacy corrected V4 metrics');
  for(const split of ['train','validation'] as const){
    const x=exactKeys(m[split],legacyCorrectedMetricNames,'legacy corrected V4 metrics '+split);
    const n=integer(x.groups,'groups',1,1e9);
    const parents=integer(x.distinctParents,'distinctParents',1,n);
    const informative=integer(x.informativeGroups,'informativeGroups',0,n);
    const pairs=integer(x.informativePairs,'informativePairs',informative,1e9);
    if(!informative&&pairs||split==='train'&&pairs!==trainingPairs||parents>n)throw Error('legacy corrected V4 metrics inconsistent training pairs');
    integer(x.changedVsCorrectedLegacy,'changedVsCorrectedLegacy',0,n);
    const short=integer(x.shortGroups,'shortGroups',0,n),terminal=integer(x.terminalGroups,'terminalGroups',0,n);
    if(short+terminal!==n)throw Error('legacy corrected V4 metrics inconsistent endpoint groups');
    const conditional=(key:string,count:number,lo:number,hi:number)=>{
      if(!count){if(x[key]!==null)throw Error('legacy corrected V4 metric '+key+' must be null without groups');return;}
      finite(x[key],key,lo,hi);
    };
    finite(x.optimalChoiceRate,'optimalChoiceRate',0,1);finite(x.meanLossDiff,'meanLossDiff');
    conditional('informativeOptimalChoiceRate',informative,0,1);
    conditional('pairwiseAccuracy',pairs,0,1);
    conditional('shortMeanVpDiff',short,-1e9,1e9);conditional('shortVpRegret',short,0,1e9);
    conditional('terminalMeanWinScore',terminal,0,1);conditional('terminalRegret',terminal,0,1);
    const labels=record(x.terminalLabels,'terminalLabels');let labelled=0,weighted=0;
    for(const [label,value] of Object.entries(labels)){
      if(!['0.0','0.5','1.0'].includes(label))throw Error('legacy corrected V4 invalid terminal label');
      const count=integer(value,'terminal label count',1,terminal);
      labelled+=count;weighted+=Number(label)*count;
    }
    if(labelled!==terminal||terminal&&Math.abs(weighted/terminal-(x.terminalMeanWinScore as number))>1e-8)
      throw Error('legacy corrected V4 metrics terminal label mismatch');
  }
  return m;
}
export function loadLegacyCorrectedIntentModel(path:string,expected:{rulesVersion:string;sha256:string}):PracticeLegacyCorrectedIntentModel{
  const raw=readFileSync(path),actual=sha(raw);
  if(actual!==digest(expected.sha256,'model SHA-256'))throw Error('model checksum mismatch');
  const m=exactKeys(JSON.parse(raw.toString('utf8')),['version','featureVersion','featureNames','roleAllocation','rulesVersion','datasetSha256',
    'splitManifestSha256','cap','epochs','learningRate','l2','trainingPairs','mean','scale','weights','metrics','parity'],'legacy corrected V4 intent model');
  if(m.version!==PRACTICE_LEGACY_CORRECTED_INTENT_MODEL_VERSION||
    m.featureVersion!==PRACTICE_LEGACY_CORRECTED_INTENT_FEATURE_VERSION||m.roleAllocation!=='legacy'||
    JSON.stringify(m.featureNames)!==JSON.stringify(INTENT_FEATURE_NAMES))throw Error('incompatible legacy corrected V4 intent model feature version/order or role allocation');
  const rulesVersion=identifier(m.rulesVersion,'rules version');
  if(rulesVersion!==identifier(expected.rulesVersion,'expected rules version'))throw Error('incompatible model rules version');
  const cap=finite(m.cap,'residual cap',Number.MIN_VALUE,2);
  const epochs=integer(m.epochs,'epochs',1,1000),learningRate=finite(m.learningRate,'learning rate',Number.MIN_VALUE,1),
    l2=finite(m.l2,'l2',0,100),trainingPairs=integer(m.trainingPairs,'training pairs',1,10_000_000);
  // V4 format is the preregistered paired 100-epoch grid, not a general
  // arbitrary training configuration. A future algorithm requires a version.
  if(![.5,1,2].includes(cap)||![.01,.1].includes(l2)||epochs!==100||learningRate!==.15)
    throw Error('incompatible legacy corrected V4 training grid metadata');
  const mean=vector(m.mean,'mean',-1-1e-9,1+1e-9),scale=vector(m.scale,'scale',1e-6,2),
    weights=vector(m.weights,'weights',-1e6,1e6);
  const metrics=checkLegacyCorrectedMetrics(m.metrics,trainingPairs);
  if(!Array.isArray(m.parity)||!m.parity.length||m.parity.length>64)throw Error('missing legacy corrected V4 intent parity examples');
  const seen=new Set<string>();
  const parity=m.parity.map(value=>{
    const p=exactKeys(value,['actionId','features','heuristic','score'],'legacy corrected V4 intent parity');
    const actionId=digest(p.actionId,'parity action ID');
    if(seen.has(actionId))throw Error('duplicate parity example');seen.add(actionId);
    return {actionId,features:vector(p.features,'parity features',-1-1e-9,1+1e-9),
      heuristic:finite(p.heuristic,'parity heuristic'),score:finite(p.score,'parity score')};
  });
  const model:PracticeLegacyCorrectedIntentModel={version:PRACTICE_LEGACY_CORRECTED_INTENT_MODEL_VERSION,
    featureVersion:PRACTICE_LEGACY_CORRECTED_INTENT_FEATURE_VERSION,roleAllocation:'legacy',featureNames:[...INTENT_FEATURE_NAMES],
    rulesVersion,datasetSha256:digest(m.datasetSha256,'dataset hash'),splitManifestSha256:digest(m.splitManifestSha256,'split hash'),
    cap,epochs,learningRate,l2,trainingPairs,mean,scale,weights,metrics,parity,sha256:actual};
  for(const p of parity){
    if(Math.abs(scoreIntentResidual(model,p.heuristic,p.features)-p.score)>1e-8*Math.max(1,Math.abs(p.score)))
      throw Error('Python/TypeScript legacy corrected V4 intent model parity mismatch: '+p.actionId);
  }
  return model;
}
export function loadRolePolicy(path:string,expected:{rulesVersion:string;sha256:string}):PracticeRolePolicy{
  const raw=readFileSync(path),actual=sha(raw);
  if(actual!==digest(expected.sha256,'policy SHA-256'))throw Error('policy checksum mismatch');
  const m=exactKeys(JSON.parse(raw.toString('utf8')),['version','featureVersion','rulesVersion','splitManifestSha256',
    'designEvidenceSha256','strategySha256','allocation'],'role policy');
  if(m.version!==PRACTICE_ROLE_POLICY_VERSION||m.featureVersion!==PRACTICE_ROLE_FEATURE_VERSION||m.allocation!=='role-aware-candidate')
    throw Error('incompatible deterministic role policy version/allocation');
  const rulesVersion=identifier(m.rulesVersion,'rules version');
  if(rulesVersion!==identifier(expected.rulesVersion,'expected rules version'))throw Error('incompatible policy rules version');
  const strategySha256=digest(m.strategySha256,'strategy source hash');
  if(strategySha256!==sha(readFileSync(new URL('./strategy.ts',import.meta.url))))throw Error('incompatible role strategy source');
  return {version:PRACTICE_ROLE_POLICY_VERSION,featureVersion:PRACTICE_ROLE_FEATURE_VERSION,rulesVersion,
    splitManifestSha256:digest(m.splitManifestSha256,'split hash'),designEvidenceSha256:digest(m.designEvidenceSha256,'design evidence hash'),
    strategySha256,allocation:'role-aware-candidate',sha256:actual};
}
export function targetAwareGenerationSourceHashes(){
  return {strategySha256:sha(readFileSync(new URL('./strategy.ts',import.meta.url))),
    candidatesSha256:sha(readFileSync(new URL('./candidates.ts',import.meta.url))),
    policySha256:sha(readFileSync(new URL('./policy.ts',import.meta.url)))};
}
const loadedTargetAwarePolicies=new WeakSet<PracticeTargetAwareGenerationPolicy>();
/** The loaded object is frozen, so a caller cannot mutate its pinned mode
 * after validation or substitute arbitrary weights for the descriptor. */
export function assertLoadedTargetAwareGenerationPolicy(model:PracticeTargetAwareGenerationPolicy){
  if(!loadedTargetAwarePolicies.has(model))throw Error('target-aware generation policy must be validated by its strict loader');
}
export function loadTargetAwareGenerationPolicy(path:string,expected:{rulesVersion:string;sha256:string}):PracticeTargetAwareGenerationPolicy{
  const raw=readFileSync(path),actual=sha(raw);
  if(actual!==digest(expected.sha256,'policy SHA-256'))throw Error('policy checksum mismatch');
  const m=exactKeys(JSON.parse(raw.toString('utf8')),['version','featureVersion','rulesVersion','splitManifestSha256',
    'designEvidenceSha256','strategySha256','candidatesSha256','policySha256','roleAllocation','combatGeneration'],'target-aware generation policy');
  if(m.version!==PRACTICE_TARGET_AWARE_GENERATION_POLICY_VERSION||m.featureVersion!==PRACTICE_TARGET_AWARE_GENERATION_FEATURE_VERSION||
      m.roleAllocation!=='legacy'||m.combatGeneration!=='target-aware-v1')throw Error('incompatible target-aware generation policy version/mode');
  const rulesVersion=identifier(m.rulesVersion,'rules version');
  if(rulesVersion!==identifier(expected.rulesVersion,'expected rules version'))throw Error('incompatible policy rules version');
  const hashes=targetAwareGenerationSourceHashes();
  for(const key of Object.keys(hashes) as (keyof typeof hashes)[]){
    if(digest(m[key],key+' source hash')!==hashes[key])throw Error('incompatible target-aware generation '+key+' source');
  }
  const model:PracticeTargetAwareGenerationPolicy=Object.freeze({version:PRACTICE_TARGET_AWARE_GENERATION_POLICY_VERSION,
    featureVersion:PRACTICE_TARGET_AWARE_GENERATION_FEATURE_VERSION,rulesVersion,
    splitManifestSha256:digest(m.splitManifestSha256,'split hash'),designEvidenceSha256:digest(m.designEvidenceSha256,'design evidence hash'),
    ...hashes,roleAllocation:'legacy',combatGeneration:'target-aware-v1',sha256:actual});
  loadedTargetAwarePolicies.add(model);
  return model;
}
export function loadAnyPracticeModel(path:string,expected:{rulesVersion:string;sha256:string}):LoadedAnyPracticeModel{
  const raw=readFileSync(path);
  if(sha(raw)!==digest(expected.sha256,'model SHA-256'))throw Error('model checksum mismatch');
  const m=record(JSON.parse(raw.toString('utf8')),'practice model');
  if(m.version===PRACTICE_TARGET_AWARE_GENERATION_POLICY_VERSION)return loadTargetAwareGenerationPolicy(path,expected);
  if(m.version===PRACTICE_ROLE_POLICY_VERSION)return loadRolePolicy(path,expected);
  if(m.version===PRACTICE_INTENT_MODEL_VERSION)return loadIntentModel(path,expected);
  if(m.version===PRACTICE_LEGACY_CORRECTED_INTENT_MODEL_VERSION)return loadLegacyCorrectedIntentModel(path,expected);
  if(m.version==='practice-linear-ranker-v1')return loadPracticeModel(path,expected);
  throw Error('unsupported practice model version');
}
