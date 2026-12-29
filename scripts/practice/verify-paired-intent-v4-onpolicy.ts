/** Standalone parity check of the validation-nominated V4 artifact. Rebuild
 * every unique disclosed alternative's current masked preview/features/prior
 * and verify all Python expected scores without activating a runtime model. */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import * as P from '@techlab/protocol';
import type {Snapshot,Seat,Command} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {buildTurnPlan,type RoleAllocationMode} from '../../apps/server/practice/strategy.ts';
import {evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {intentFeaturesFromPreview,INTENT_FEATURE_NAMES} from '../../apps/server/practice/intent-features-v3.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';
import {applyAction} from '../../apps/server/match.ts';
import {canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
const args=process.argv.slice(2),opt=(k:string,d:string)=>args.includes('--'+k)?args[args.indexOf('--'+k)+1]:d;
const fit=opt('fit','.practice-artifacts/paired-intent-v4-onpolicy-fit'),paired=await read(join(fit,'report.json'));
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
async function read(p:string){return JSON.parse(await readFile(p,'utf8'));}
async function fileSha(p:string){return sha(await readFile(p));}
if(!paired.nomination)throw Error('no validation-nominated V4 artifact');
const mPath=join(fit,paired.nomination.artifact),m=await read(mPath),mode:RoleAllocationMode=paired.nomination.mode==='legacy'?'legacy':'role-aware-candidate';
if(await fileSha(mPath)!==paired.nomination.sha256||m.roleAllocation!==mode||canonicalJson(m.featureNames)!==canonicalJson(INTENT_FEATURE_NAMES))
  throw Error('nomination model fingerprint/schema mismatch');
const dataDir=opt('dataset',mode==='legacy'?'.practice-artifacts/legacy-intent-v4-onpolicy':'.practice-artifacts/role-intent-v4-onpolicy');
const dataPath=join(dataDir,'dataset.json'),data=await read(dataPath),plan=await read(join(dataDir,'plan.json')),parity=await read(join(fit,'all-row-parity.json'));
const dataSha=await fileSha(dataPath);
if(dataSha!==parity.datasetSha256||data.featureVersion!==m.featureVersion||plan.mode!==mode||
  parity.trainingDatasetSha256!==m.datasetSha256||parity.modelSha256!==paired.nomination.sha256||
  (!paired.nomination.kind.startsWith('frozen')&&(data.splitManifestSha256!==m.splitManifestSha256||dataSha!==m.datasetSha256))||
  await fileSha(join(fit,'all-row-parity.json'))!==paired.nomination.allRowParitySha256)throw Error('parity data provenance mismatch');
for(const [path,expected] of Object.entries(plan.currentRuntimeHashes))if(await fileSha(path)!==expected)throw Error('current engine/feature source changed '+path);
const scenario=await loadPracticeScenario(),style='balanced' as const,plannerSeed=0x50524143;
if(scenario.config.rulesVersion!==m.rulesVersion)throw Error('rules or policy semantics mismatch');
const parityRows=new Map(parity.rows.map((r:any)=>[r.groupId+':'+r.actionId,r]));
const audits=new Map<string,any>(),previewCache=new Map<string,{features:number[];heuristic:number}>();
let featureCoordinates=0,uniqueFeatureCoordinates=0,maxScoreError=0,maxHeuristicError=0,maxResidual=0,scoreRows=0;
function score(heuristic:number,features:number[]){
  let raw=0;
  for(let i=0;i<features.length;i++)raw+=Math.max(-12,Math.min(12,(features[i]-m.mean[i])/m.scale[i]))*m.weights[i];
  return heuristic+m.cap*Math.tanh(raw);
}
for(const g of data.groups){
  const p=g.provenance,path=p.sourceAuditPath;
  if(!path.startsWith('.practice-artifacts/league-v6/comparisons/')&&!path.startsWith('.practice-artifacts/opportunity-v1/')&&
    !path.startsWith('.practice-artifacts/diversity-opportunity-v1/')&&!path.startsWith('.practice-artifacts/diversity-movement-opportunity-v1/')&&!path.startsWith('.practice-artifacts/role-onpolicy-opportunity-v1/'))throw Error('non-disclosed parity source');
  if(!audits.has(path)){
    if(await fileSha(path)!==p.sourceAuditSha256)throw Error('audit source changed '+path);
    audits.set(path,await read(path));
  }
  const raw=audits.get(path),r=p.source==='v6'?raw.content.comparisons.find((x:any)=>x.groups.some((q:any)=>q.id===g.id)):raw.result;
  if(!r||r.sourceVersion!==p.sourceVersion||!r.groups.some((q:any)=>q.id===g.id))throw Error('source decision mismatch');
  const seat:Seat=p.actor,observation=observePlayer(r.observation,seat);
  if(canonicalJson(observation)!==canonicalJson(r.observation))throw Error('non-idempotent source mask');
  const turnPlan=buildTurnPlan(observation,seat,undefined,style,mode),options={layouts:scenario.layouts,missionPack:scenario.missionPack,
    style,roleAllocation:mode,plannerSeed,plan:turnPlan};
  for(const a of g.alternatives){
    const key=g.parentGameId+':'+g.decisionId+':'+a.actionId;
    if(!previewCache.has(key)){
      const source=r.alternatives.find((x:any)=>x.actionId===a.actionId);
      if(!source||contentHash(source.action)!==a.actionId)throw Error('missing parity action');
      const action:Command['action']=P.command.shape.action.parse(source.action);
      const next=withEvaluationSeed(plannerSeed,()=>applyAction(structuredClone(observation),[],seat,action,options.layouts,options.missionPack).state);
      const prior=evaluatePracticeCandidate(observation,seat,action,options);
      if(contentHash(prior.next)!==contentHash(next))throw Error('heuristic precursor parity failed');
      const result=intentFeaturesFromPreview(observation,next,seat,action,turnPlan);
      previewCache.set(key,{features:result.features,heuristic:prior.heuristic});
      uniqueFeatureCoordinates+=result.features.length;
    }
    const preview=previewCache.get(key)!;
    const expected=parityRows.get(g.id+':'+a.actionId) as any;
    if(!expected||canonicalJson(expected.features)!==canonicalJson(a.features)||
      canonicalJson(preview.features)!==canonicalJson(a.features))throw Error('exact TS/Python/embedding feature mismatch '+g.id+'/'+a.actionId);
    maxHeuristicError=Math.max(maxHeuristicError,Math.abs(preview.heuristic-a.heuristic),Math.abs(expected.heuristic-a.heuristic));
    if(maxHeuristicError>1e-10)throw Error('heuristic parity failed');
    const value=score(preview.heuristic,preview.features);
    maxScoreError=Math.max(maxScoreError,Math.abs(value-expected.score));if(maxScoreError>1e-8)throw Error('Python/TypeScript score parity failed');
    maxResidual=Math.max(maxResidual,Math.abs(value-preview.heuristic));if(maxResidual>m.cap+1e-9)throw Error('residual cap violated');
    featureCoordinates+=a.features.length;scoreRows++;
  }
}
if(scoreRows!==parity.rows.length)throw Error('incomplete parity coverage');
for(const [path,expected] of Object.entries(plan.currentRuntimeHashes))if(await fileSha(path)!==expected)throw Error('runtime changed during parity '+path);
const evidence={version:'practice-paired-intent-v4-ts-parity',mode,modelSha256:paired.nomination.sha256,datasetSha256:dataSha,trainingDatasetSha256:m.datasetSha256,
  sourcePlanSha256:await fileSha(join(dataDir,'plan.json')),pythonParitySha256:await fileSha(join(fit,'all-row-parity.json')),
  verifierSha256:await fileSha('scripts/practice/verify-paired-intent-v4-onpolicy.ts'),groups:data.groups.length,uniquePreviews:previewCache.size,
  featureCoordinates,uniqueFeatureCoordinates,exactFeatureParity:true,scoreRows,maxScoreError,maxHeuristicError,maxResidual,residualCap:m.cap,
  note:'standalone parity only; no model activated'};
await writeFile(join(fit,'ts-parity.json'),canonicalJson(evidence)+'\n',{flag:'wx'});
console.log(JSON.stringify(evidence));
