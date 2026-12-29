/** Feature-only sealed selection export. No branch tape, labels, closed or
 * generation screen outcomes read. Actual generation-only control chosen
 * before labels, no rerun for unfavorable result. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import * as P from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
import {buildTurnPlan} from '../../apps/server/practice/strategy.ts';
import {decisionOwners,isPracticeAction} from '../../apps/server/practice/candidates.ts';
import {evaluatePracticeCandidate,choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {intentFeaturesFromPreview,INTENT_FEATURE_NAMES} from '../../apps/server/practice/intent-features-v3.ts';
import {loadAnyPracticeModel,isLegacyCorrectedIntentModel,scoreIntentResidual} from '../../apps/server/practice/intent-model.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';
import {targetEndpointFeatures,TARGET_FEATURE_NAMES} from './target-aware-endpoint-features-v1.ts';
const src='.practice-artifacts/attack-staging-opportunities-v1',parentDir='.practice-artifacts/attack-staging-parents-v1',out='.practice-artifacts/target-aware-endpoint-features-v1';
const prePath='.practice-artifacts/target-aware-competing-endpoint-v1-predeclared/plan.json',preSha='73325cc530d8d55e1d32ee91e12d215c495202c34a1b14c812db63b0558b449c';
const selSha='20b66664326a19f1cb38aa76d357a92985920a9d7eaa0193d4f7b779ffdded4f',planCanon='7ad1adbdca4e001a0d8db3b490c8ea74b1fa76d06d4f4cbee2045adec9908087';
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex'),fileSha=async(p:string)=>sha(await readFile(p)),pins:Record<string,string>={};
async function pin(path:string,expected?:string){const h=await fileSha(path);if(expected&&h!==expected||pins[path]&&pins[path]!==h)throw Error('source SHA mismatch '+path);pins[path]=h;return JSON.parse(await readFile(path,'utf8'));}
const pre=await pin(prePath,preSha),parentPlan=await pin(pre.sourceParentPlanPath,pre.sourceParentPlanFileSha256),
 plan=await pin(join(src,'plan.json')),selection=await pin(join(src,'selections.json'),selSha),summary=await pin(join(src,'selection-summary.json')),
 cap=await pin(join(src,'deployment-cap-diagnostic.json'),'3a74506bacaf8d44acf9ec4e9ef03c494180ad64d1aec9573d9c75b91d5be442');
await pin(pre.sourceSplitPath,pre.sourceSplitFileSha256);
await pin(join(parentDir,'summary.json'),'13b71eef0d8f4e5cb573d4fa5aec572f9f74dc2f78e874eb344b7e148bb68f01');
if(contentHash(plan)!==planCanon||contentHash(parentPlan)!==pre.sourceParentPlanCanonicalSha256||plan.sourceSplitSha!==pre.sourceSplitSha256||
 selection.selected.length!==13||selection.planSha!==contentHash(plan))throw Error('selection source identity mismatch');
for(const [p,h] of Object.entries(plan.sourceHashes))if(await fileSha(p)!==h)throw Error('selection runtime changed '+p);
const base=await loadPracticeScenario(),modelPath='.practice-artifacts/paired-intent-v4-fit/legacy-cap-2.0-l2-0.01.json',modelSha='74aca320f80f455c06863c8f0e9e5098ad83a2bd84d119ff781c096599c899dc';
let model:any,modelDiagnostic='unavailable';
try{const m=loadAnyPracticeModel(modelPath,{rulesVersion:base.config.rulesVersion,sha256:modelSha});if(!isLegacyCorrectedIntentModel(m)||canonicalJson(m.featureNames)!==canonicalJson(INTENT_FEATURE_NAMES))throw Error('V4 feature/rules mismatch');model=m;await pin(modelPath,modelSha);modelDiagnostic='pinned strict loader and feature schema; diagnostic only';}catch(e){modelDiagnostic=String(e);}
const rows:any[]=[],excluded:any[]=[];
for(const sel of selection.selected){
 const a=sel.assignment,preParent=pre.parents.find((p:any)=>p.parentGameId===a.parentGameId),proof=plan.parents.find((p:any)=>p.assignment.parentGameId===a.parentGameId);
 if(!preParent||preParent.split!==a.split||preParent.family!==sel.family||canonicalJson(proof.assignment)!==canonicalJson(a))throw Error('selection partition/identity mismatch');
 const parent=await pin(join(parentDir,a.parentGameId+'.json'),proof.parentFileSha);
 if(contentHash(parent.tape)!==proof.tapeSha||contentHash({...parent.tape,entries:parent.tape.entries.slice(0,sel.index)})!==sel.sourcePrefixSha||contentHash(sel.maskedObservation)!==sel.maskedObservationSha)throw Error('source prefix/mask mismatch');
 const obs=observePlayer(sel.maskedObservation,sel.actor),scenario=parentPlan.scenarioRows.find((s:any)=>s.id===a.scenarioId),layouts=base.layouts.filter(l=>l.id===scenario.layout),missionPack=base.missionPack;
 if(canonicalJson(obs)!==canonicalJson(sel.maskedObservation)||obs.rosterSources||obs.active!==sel.actor||obs.phase!==1||obs.pending||
 contentHash(layouts)!==scenario.layoutHash||contentHash(missionPack)!==scenario.missionPackHash)throw Error('mask/config mismatch');
 const cfg={layouts,missionPack,plannerSeed:sel.execution.plannerSeed},style=sel.execution.style,turn=buildTurnPlan(obs,sel.actor,undefined,style,'legacy');
 if(canonicalJson(turn)!==canonicalJson(sel.turnPlan))throw Error('source plan mismatch '+a.parentGameId);
 let alts:any[]=[];
 try{
  for(const raw of [sel.actual,sel.alternative]){
   const action=P.command.shape.action.parse(raw),actionId=contentHash(action);
   if(action.type!=='reformUnit'||action.fightMove||action.id.split('-').slice(0,2).join('-')!==sel.goal.unit||!isPracticeAction(action)||!decisionOwners(obs,cfg).includes(sel.actor))throw Error('not same-unit legal normal reform');
   const next=withEvaluationSeed(cfg.plannerSeed,()=>applyAction(structuredClone(obs),[],sel.actor,action,layouts,missionPack).state);
   const prior=evaluatePracticeCandidate(obs,sel.actor,action,{...cfg,style,roleAllocation:'legacy',plan:turn});
   const genPrior=evaluatePracticeCandidate(obs,sel.actor,action,{...cfg,style,roleAllocation:'legacy',plan:turn,combatGeneration:'target-aware-v1'});
   if(contentHash(prior.next)!==contentHash(next)||contentHash(genPrior.next)!==contentHash(next)||prior.heuristic!==genPrior.heuristic||!Number.isFinite(prior.heuristic))throw Error('same action preview/prior parity mismatch');
   const f=await targetEndpointFeatures(obs,next,sel.actor,turn,sel.goal.unit,sel.combatTarget,cfg);
   const fixedModel=model?scoreIntentResidual(model,prior.heuristic,intentFeaturesFromPreview(obs,next,sel.actor,action,turn).features):null;
   alts.push({actionId,action,features:f.features,diagnostics:f.diagnostics,base:prior.heuristic,frozenV4:fixedModel,maskedPreviewSha:contentHash(observePlayer(next,sel.actor))});
  }
 }catch(e){excluded.push({parentGameId:a.parentGameId,split:a.split,family:sel.family,reason:String(e)});continue;}
 if(alts.length!==2||alts[0].actionId!==sel.actualActionId||alts[1].actionId!==sel.alternativeActionId||contentHash(obs)!==sel.maskedObservationSha)throw Error('action/source immutability mismatch');
 const pairedChoice=[...alts].sort((x,y)=>y.base-x.base||x.actionId.localeCompare(y.actionId))[0].actionId;
 const live=await choosePracticeAction(obs,sel.actor,{...cfg,style,roleAllocation:'legacy',combatGeneration:'target-aware-v1',budgetMs:parentPlan.budgetMs,maxSimulations:256});
 const chosen=live?contentHash(live.action):null;
 rows.push({parentGameId:a.parentGameId,scenarioId:a.scenarioId,family:sel.family,split:a.split,sourceVersion:sel.sourceVersion,
 actor:sel.actor,goal:sel.goal,combatTarget:sel.combatTarget,sourceMaskSha:sel.maskedObservationSha,sourcePrefixSha:sel.sourcePrefixSha,
 controls:{recordedLegacy:sel.actualActionId,generationOnlyPair:pairedChoice,generationOnlyActual:chosen,actualMatched:alts.some(a=>a.actionId===chosen),actualElapsedMs:live?.elapsedMs??null,actualFallback:live?.fallback??null,actualSimulations:live?.simulations??null},
 alternatives:alts});
 console.log(JSON.stringify({parent:a.parentGameId,family:sel.family,split:a.split,featureContrast:alts[1].features.map((n:number,i:number)=>n-alts[0].features[i]),matched:alts.some(a=>a.actionId===chosen)}));
}
for(const [path,h] of Object.entries({...pins,...plan.sourceHashes}))if(await fileSha(path)!==h)throw Error('source/runtime drift '+path);
const result={version:'target-aware-endpoint-features-v1',predeclaredPlanSha:preSha,selectionSha:selSha,selectionPlanSha:planCanon,splitSha:pre.sourceSplitSha256,sourceHashes:pins,runtimeHashes:plan.sourceHashes,
 featureNames:TARGET_FEATURE_NAMES,modelDiagnostic,frozenV4Sha:model?modelSha:null,featureModuleSha:await fileSha('scripts/practice/target-aware-endpoint-features-v1.ts'),exporterSha:await fileSha('scripts/practice/target-aware-endpoint-export-v1.ts'),
 selectedCount:selection.selected.length,rows,excluded,noLabels:true};
const bytes=canonicalJson(result)+'\n',checksum=sha(bytes);
await mkdir(out,{recursive:true});await writeFile(join(out,'features.json'),bytes,{flag:'wx'});await writeFile(join(out,'features.json.sha256'),checksum+'\n',{flag:'wx'});
console.log(JSON.stringify({checksum,rows:rows.length,excluded,actualMatched:rows.filter(r=>r.controls.actualMatched).length,modelDiagnostic}));
