/** Standalone disclosed movement re-embedding. Refuse incomplete sources,
 * branch/label mismatches, hidden observations or gameplay source drift.
 * No training, active policy, independent/pilot sources or new labels. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import * as P from '@techlab/protocol';
import type {Seat,Command} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {buildTurnPlan} from '../../apps/server/practice/strategy.ts';
import {decisionOwners,isPracticeAction} from '../../apps/server/practice/candidates.ts';
import {evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {intentFeaturesFromPreview,INTENT_FEATURE_NAMES} from '../../apps/server/practice/intent-features-v3.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';
import {applyAction} from '../../apps/server/match.ts';
import {readPracticeSplitManifest} from '../../apps/server/practice/learning.ts';

const src='.practice-artifacts/long-horizon-movement-v1',out='.practice-artifacts/long-horizon-movement-v1-features';
const prereg='.practice-artifacts/long-horizon-movement-v1-learning-predeclared/plan.json';
const preregSHA='7a5a3c00e55899b50bb59024ac26e725a8962219015071b443a52b38c2cdc0d9';
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const fileSha=async(p:string)=>sha(await readFile(p));
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const pins:Record<string,string>={};
async function pin(path:string,expected?:string){const h=await fileSha(path);if(expected&&h!==expected||pins[path]&&pins[path]!==h)throw Error('source SHA mismatch '+path);pins[path]=h;return read(path);}
const plan=await pin(prereg,preregSHA),decl=await pin(plan.declarationPath,plan.declarationSha256);
const split=readPracticeSplitManifest(plan.sourceSplitPath);
await pin(plan.sourceSplitPath,plan.sourceSplitFileSha256);
if(split.sha256!==plan.sourceSplitSha256||decl.splitSha!==split.sha256||canonicalJson(decl.fixed.map((x:any)=>x.id))!==canonicalJson(plan.fixedDecisionIds)||
 split.parents.some(p=>p.split==='closed'))throw Error('predeclared split/slots mismatch');
const summary=await pin(join(src,'summary.json')),execution=await pin(join(src,'execution-plan.json'));
if(summary.planSha!==contentHash(execution)||summary.declarationSha!==contentHash(decl)||execution.declarationSha!==contentHash(decl)||summary.results.length!==11||summary.noFit!==true)
 throw Error('source not finalized');
const args=process.argv.slice(2),explicit=(k:string)=>args.includes(k)?args[args.indexOf(k)+1]:undefined;
if(explicit('--summary-sha')!==pins[join(src,'summary.json')])throw Error('explicit finalized summary SHA required');
const dataPath=join(src,'long-horizon-comparisons.json'),data=summary.groups?await pin(dataPath,explicit('--dataset-sha')):undefined;
if(summary.groups&&(!explicit('--dataset-sha')||explicit('--dataset-sha')!==summary.datasetSha||data.groups.length!==summary.groups||data.splitManifestSha256!==split.sha256||data.closedGroupCount!==0))
 throw Error('explicit finalized data SHA required');
if(data) {
 const side=await readFile(dataPath+'.sha256');if(side.toString().trim()!==summary.datasetSha)throw Error('source dataset checksum mismatch');pins[dataPath+'.sha256']=sha(side);
}
for(const [p,h] of Object.entries(execution.sourceHashes))if(await fileSha(p)!==h)throw Error('collector runtime no longer frozen: '+p);
const model=await pin(plan.frozenModelPath,plan.frozenModelSha256);
if(model.roleAllocation!=='legacy'||canonicalJson(model.featureNames)!==canonicalJson(INTENT_FEATURE_NAMES))throw Error('frozen model schema mismatch');
const base=await loadPracticeScenario(),preflight=await pin('.practice-artifacts/diversity-v4/preflight.json');
if(base.config.rulesVersion!==model.rulesVersion||base.config.rulesVersion!==execution.rulesVersion)throw Error('rules version mismatch');
const style='balanced' as const,plannerSeed=0x50524143,selected=plan.features.names as string[];
const indices=selected.map(k=>INTENT_FEATURE_NAMES.indexOf(k as typeof INTENT_FEATURE_NAMES[number]));
if(indices.some(x=>x<0)||indices.length!==4)throw Error('fixed feature names mismatch');
const groupMap=new Map((data?.groups??[]).map((g:any)=>[g.decisionId+':'+g.seed,g]));
const decisions:any[]=[],excluded:any[]=[],covered=new Set<string>();
for(const sel of decl.fixed){
 const srow=summary.results.find((r:any)=>r.id===sel.id);
 const auditPath=join(src,sel.id+'.audit.json'),audit=await pin(auditPath);
 if(!srow||canonicalJson(audit.row)!==canonicalJson(srow)||canonicalJson(audit.selection)!==canonicalJson(sel))
   throw Error('source result identity mismatch '+sel.id);
 const old=await pin(sel.sourceAuditPath,sel.sourceAuditFileSha256);
 await pin(sel.parentFile,sel.parentFileSha256);
 if(contentHash(audit.maskedObservation)!==sel.maskedObservationSha||canonicalJson(old.selection.observation)!==canonicalJson(audit.maskedObservation))throw Error('source observation mismatch');
 if(!srow.admitted){excluded.push({id:sel.id,split:sel.split,reason:srow.failure??'source incomplete, endpoint mismatch or replay failure'});continue;}
 const branches=audit.branches;
 if(srow.verifiedPrefix!==srow.expectedPrefix||srow.expectedPrefix!==sel.index||branches.length!==4||srow.exactBranches!==4||
 !branches.every((b:any)=>b.status==='complete'&&b.exact&&b.outcome&&b.steps.length>0)||new Set(branches.map((b:any)=>b.endpoint)).size!==1)
   throw Error('inexact admitted source '+sel.id);
 const endpoint=branches[0].endpoint;
 if(!['terminal','two-opponent-turn-ends'].includes(endpoint))throw Error('unrecognized endpoint');
 const pairs:any[]=[];
 for(const seed of decl.commonNewSeeds){
  const g:any=groupMap.get(sel.id+':'+seed);
  if(!g||g.parentGameId!==sel.parentGameId||g.scenarioId!==sel.scenarioId||g.split!==sel.split||g.alternatives.length!==2)throw Error('source label group mismatch');
  covered.add(g.id);
  for(const a of g.alternatives){
   const b=branches.find((b:any)=>b.seed===seed&&b.actionId===a.actionId);
   if(!b||b.steps[0].actor!==sel.actor||contentHash(b.steps[0].action)!==a.actionId||canonicalJson(a.outcome)!==canonicalJson(b.outcome)||
      Boolean(a.outcome.terminal)!==(endpoint==='terminal')||(endpoint!=='terminal'&&b.opponentWindows!==2))
     throw Error('source outcome/trace mismatch '+sel.id);
  }
  pairs.push(g);
 }
 const observation=observePlayer(audit.maskedObservation,sel.actor as Seat),sc=preflight.scenarios.find((s:any)=>s.id===sel.scenarioId);
 if(canonicalJson(observation)!==canonicalJson(audit.maskedObservation)||observation.rosterSources||observation.active!==sel.actor||observation.phase!==1||observation.pending||!sc)
   throw Error('unexpected source decision/mask '+sel.id);
 const layouts=base.layouts.filter(l=>l.id===sc.layout),missionPack=base.missionPack;
 if(contentHash(layouts)!==sc.layoutHash||contentHash(missionPack)!==sc.missionPackHash)throw Error('scenario config mismatch');
 const common={layouts,missionPack,style,plannerSeed,roleAllocation:'legacy' as const},turnPlan=buildTurnPlan(observation,sel.actor,undefined,style,'legacy');
 const alternatives:any[]=[];let failure:string|undefined;
 try{
  for(const raw of [sel.actual,sel.alternative]){
   const action:Command['action']=P.command.shape.action.parse(raw),actionId=contentHash(action);
   if(!['reformUnit','request'].includes(action.type)||!isPracticeAction(action)||!decisionOwners(observation,common).includes(sel.actor))throw Error('not eligible legal movement/pass action');
   const next=withEvaluationSeed(plannerSeed,()=>applyAction(structuredClone(observation),[],sel.actor,action,layouts,missionPack).state);
   const prior=evaluatePracticeCandidate(observation,sel.actor,action,{...common,plan:turnPlan});
   if(contentHash(prior.next)!==contentHash(next)||!Number.isFinite(prior.heuristic))throw Error('preview mismatch');
   const f=intentFeaturesFromPreview(observation,next,sel.actor,action,turnPlan).features;
   if(f.length!==INTENT_FEATURE_NAMES.length||f.some(x=>!Number.isFinite(x)||Math.abs(x)>1+1e-9))throw Error('invalid feature coordinates');
   const rawScore=f.reduce((n,x,i)=>n+Math.max(-12,Math.min(12,(x-model.mean[i])/model.scale[i]))*model.weights[i],0);
   const frozen=prior.heuristic+model.cap*Math.tanh(rawScore);
   alternatives.push({actionId,type:action.type,features:indices.map(i=>f[i]),fullV4Features:f,heuristic:prior.heuristic,frozen,
    branches:branches.filter((b:any)=>b.actionId===actionId).map((b:any)=>({seed:b.seed,outcome:b.outcome,windows:b.windows,endpoint:b.endpoint,exact:true}))});
  }
 }catch(e){failure=String(e);}
 if(failure||alternatives.length!==2){excluded.push({id:sel.id,split:sel.split,reason:failure??'incomplete paired current precursor'});continue;}
 decisions.push({id:sel.id,parentGameId:sel.parentGameId,scenarioId:sel.scenarioId,split:sel.split,actor:sel.actor,endpoint,goal:sel.goal,
  historicalExecution:sel.execution,sourceAuditPath:auditPath,sourceAuditSha256:pins[auditPath],alternatives});
}
if(covered.size!==summary.groups)throw Error('unaccounted historical labels');
for(const [p,h] of Object.entries({...pins,...execution.sourceHashes}))if(await fileSha(p)!==h)throw Error('source/runtime changed');
await mkdir(out,{recursive:true});
const result={version:'practice-long-horizon-movement-features-v1',predeclaredPlanSha256:preregSHA,sourceSummarySha256:pins[join(src,'summary.json')],
 sourceDatasetSha256:summary.datasetSha??null,splitManifestSha256:split.sha256,rulesVersion:base.config.rulesVersion,style,plannerSeed,
 sourceHashes:pins,runtimeHashes:execution.sourceHashes,sourceParentAssignments:split.parents,featureNames:selected,frozenModelSha256:plan.frozenModelSha256,
 decisions,excluded,noFit:true};
const bytes=canonicalJson(result)+'\n',checksum=sha(bytes);
await writeFile(join(out,'dataset.json'),bytes,{flag:'wx'});await writeFile(join(out,'dataset.json.sha256'),checksum+'\n',{flag:'wx'});
console.log(JSON.stringify({checksum,decisions:decisions.length,excluded,split:split.sha256}));
