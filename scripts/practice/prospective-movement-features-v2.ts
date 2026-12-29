/** Current legal disclosed movement previews for sealed prospective V2 study.
 * Historical train/validation memberships immutable; abort on historical
 * semantic drift. No fit, no runtime edits, no independent/pilot sources. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import * as P from '@techlab/protocol';
import type {Command,Seat} from '@techlab/protocol';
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
const prereg='.practice-artifacts/prospective-movement-ranker-v2-predeclared/plan.json',preSha='d3c6daeb97a4ca0d6adc524837b758a16cc0c52a90341e234969a3fa7ff9a1e5';
const src='.practice-artifacts/movement-confirmation-combined-v1',out='.practice-artifacts/prospective-movement-features-v2';
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex'),fileSha=async(p:string)=>sha(await readFile(p));
const pins:Record<string,string>={};
async function pin(path:string,expected?:string){const h=await fileSha(path);if(expected&&h!==expected||pins[path]&&pins[path]!==h)throw Error('source SHA mismatch '+path);pins[path]=h;return JSON.parse(await readFile(path,'utf8'));}
const args=process.argv.slice(2),explicit=(k:string)=>args.includes(k)?args[args.indexOf(k)+1]:undefined;
for(const k of ['--selection-sha','--summary-sha','--dataset-sha'])if(!explicit(k)||!/^[a-f0-9]{64}$/.test(explicit(k)!))throw Error('explicit finalized SHA required '+k);
const pre=await pin(prereg,preSha),plan=await pin(join(src,'plan.json')),selections=await pin(join(src,'selections.json'),explicit('--selection-sha')),summary=await pin(join(src,'summary.json'),explicit('--summary-sha'));
if(plan.version!=='movement-confirmation-combined-opportunities-v1'||selections.planSha!==contentHash(plan)||summary.planSha!==contentHash(plan)||!selections.enough||!summary.noFit||summary.results.length!==selections.selected.length||
 canonicalJson(summary.parentRows)!==canonicalJson(selections.parentRows)||summary.datasetSha!==explicit('--dataset-sha'))throw Error('source not finalized');
if(await fileSha(pre.selectorPath)!==pre.selectorSha256)throw Error('selector implementation changed');
const split=readPracticeSplitManifest(join(src,'split.json'));await pin(join(src,'split.json'));
if(split.sha256!==plan.sourceSplitSha||split.parents.length!==12||split.parents.some(p=>p.split==='closed'))throw Error('unexpected source manifest');
const sources=new Map<string,any>();
for(const s of pre.sources){
 const p=await pin(join(s.dir,'plan.json'),s.planSha256),m=await pin(join(s.dir,'split.json'),s.splitFileSha256),r=await pin(join(s.dir,'summary.json'),s.summarySha256);
 if(p.splitSha!==s.splitManifestSha256||m.sha256!==p.splitSha||r.planSha!==contentHash(p))throw Error('source parent identity mismatch');
 for(const a of p.assignments){
  const parent=s.parents.find((q:any)=>q.parentGameId===a.parentGameId),assignment=split.parents.find(q=>q.parentGameId===a.parentGameId);
  if(!parent||parent.split!==a.split||parent.scenarioId!==a.scenarioId||!assignment||assignment.split!==a.split||assignment.scenarioId!==a.scenarioId)
    throw Error('source parent partition mismatch');
  sources.set(a.parentGameId,{dir:s.dir,plan:p,assignment:a,summary:r});
 }
}
const d=await pin(join(src,'comparisons.json'),explicit('--dataset-sha'));
if(d.groups.length!==summary.groups||d.closedGroupCount!==0||d.splitManifestSha256!==split.sha256)throw Error('prospective source data mismatch');
const side=await readFile(join(src,'comparisons.json.sha256'));if(side.toString().trim()!==summary.datasetSha)throw Error('dataset checksum mismatch');
pins[join(src,'comparisons.json.sha256')]=sha(side);
for(const [p,h] of Object.entries(plan.sourceHashes))if(await fileSha(p)!==h)throw Error('collector runtime changed '+p);
const hist=await pin(pre.historical.path,pre.historical.sha256);
await pin(pre.historical.probeReportPath,pre.historical.probeReportSha256);
if(hist.decisions.length!==11||hist.excluded.length||hist.decisions.some((x:any)=>x.split==='closed'||sources.has(x.parentGameId)))throw Error('historical partitions intersect');
const model=await pin(pre.controlModelPath,pre.controlModelSha256);
const base=await loadPracticeScenario(),pf=await pin('.practice-artifacts/diversity-v4/preflight.json');
if(model.roleAllocation!=='legacy'||canonicalJson(model.featureNames)!==canonicalJson(INTENT_FEATURE_NAMES)||model.rulesVersion!==base.config.rulesVersion||plan.rulesVersion!==model.rulesVersion)
 throw Error('frozen model rules/schema mismatch');
const features=pre.featurePolicy.features,indices=features.map((k:any)=>INTENT_FEATURE_NAMES.indexOf(k));
if(indices.length!==4||indices.some((i:number)=>i<0)||canonicalJson(hist.featureNames)!==canonicalJson(features))throw Error('feature schema mismatch');
const style='balanced' as const,plannerSeed=0x50524143;
function measure(mask:any,seat:Seat,raw:unknown,scenario:any){
 const observation=observePlayer(mask,seat),layouts=base.layouts.filter(l=>l.id===scenario.layout),missionPack=base.missionPack;
 if(canonicalJson(observation)!==canonicalJson(mask)||observation.rosterSources||observation.active!==seat||observation.phase!==1||observation.pending||
 contentHash(layouts)!==scenario.layoutHash||contentHash(missionPack)!==scenario.missionPackHash)throw Error('source mask/config mismatch');
 const common={layouts,missionPack,style,plannerSeed,roleAllocation:'legacy' as const},turnPlan=buildTurnPlan(observation,seat,undefined,style,'legacy');
 const action:Command['action']=P.command.shape.action.parse(raw),actionId=contentHash(action);
 if(!['reformUnit','request'].includes(action.type)||!isPracticeAction(action)||!decisionOwners(observation,common).includes(seat))throw Error('not eligible legal movement/pass');
 const next=withEvaluationSeed(plannerSeed,()=>applyAction(structuredClone(observation),[],seat,action,layouts,missionPack).state);
 const prior=evaluatePracticeCandidate(observation,seat,action,{...common,plan:turnPlan});
 if(contentHash(prior.next)!==contentHash(next)||!Number.isFinite(prior.heuristic))throw Error('preview mismatch');
 const f=intentFeaturesFromPreview(observation,next,seat,action,turnPlan).features;
 if(f.length!==INTENT_FEATURE_NAMES.length||f.some(x=>!Number.isFinite(x)||Math.abs(x)>1+1e-9))throw Error('invalid feature coordinates');
 const rawScore=f.reduce((n,x,i)=>n+Math.max(-12,Math.min(12,(x-model.mean[i])/model.scale[i]))*model.weights[i],0);
 return {actionId,type:action.type,features:indices.map((i:number)=>f[i]),fullV4Features:f,heuristic:prior.heuristic,frozen:prior.heuristic+model.cap*Math.tanh(rawScore)};
}
let historicalPreviews=0;
for(const old of hist.decisions){
 const raw=await pin(old.sourceAuditPath,old.sourceAuditSha256),sel=raw.selection,sc=pf.scenarios.find((s:any)=>s.id===old.scenarioId);
 if(!sc||contentHash(raw.maskedObservation)!==sel.maskedObservationSha||sel.parentGameId!==old.parentGameId||sel.split!==old.split)throw Error('historic source identity mismatch '+old.id);
 for(const action of [sel.actual,sel.alternative]){
  const current=measure(raw.maskedObservation,sel.actor,action,sc),prior=old.alternatives.find((a:any)=>a.actionId===current.actionId);
  if(!prior||canonicalJson(prior.fullV4Features)!==canonicalJson(current.fullV4Features)||canonicalJson(prior.features)!==canonicalJson(current.features)||
   Math.abs(prior.heuristic-current.heuristic)>1e-10||Math.abs(prior.frozen-current.frozen)>1e-10)throw Error('historical semantic drift; no combination '+old.id);
  historicalPreviews++;
 }
}
const admitted=new Set<string>(),prospective:any[]=[],excluded:any[]=[],uniqueParents=new Set<string>();
for(const sel of selections.selected){
 const parentId=sel.assignment.parentGameId,source=sources.get(parentId);
 if(!source||uniqueParents.has(parentId)||canonicalJson(sel.assignment)!==canonicalJson(source.assignment))throw Error('unexpected repeated parent selection');
 uniqueParents.add(parentId);
 const r=summary.results.find((x:any)=>x.parentGameId===parentId);
 const raw=await pin(join(src,parentId+'.audit.json'));
 if(!r||canonicalJson(raw.row)!==canonicalJson(r)||canonicalJson(raw.selection)!==canonicalJson(sel))throw Error('source window mismatch');
 if(!r.admitted){excluded.push({parentGameId:parentId,split:sel.assignment.split,reason:r.failure??'incomplete/mismatched endpoint or exact replay'});continue;}
 const bs=raw.branches;
 if(r.verified!==sel.index||r.exact!==4||bs.length!==4||!bs.every((b:any)=>b.status==='complete'&&b.exact&&b.outcome&&b.steps.length>0)||new Set(bs.map((b:any)=>b.endpoint)).size!==1)throw Error('inexact admitted prospective source');
 const parentProof=plan.parents.find((p:any)=>p.assignment.parentGameId===parentId);
 const parent=await pin(join(source.dir,parentId+'.json'),parentProof.parentFileSha);
 if(contentHash(parent.tape)!==parentProof.tapeSha||canonicalJson(parent.row.assignment)!==canonicalJson(sel.assignment)||
 contentHash({...parent.tape,entries:parent.tape.entries.slice(0,sel.index)})!==sel.sourcePrefixSha||contentHash(sel.maskedObservation)!==sel.maskedObservationSha)throw Error('prospective parent/prefix mismatch');
 const endpoint=bs[0].endpoint;
 if(!['terminal','two-opponent-turn-ends'].includes(endpoint))throw Error('bad endpoint');
 for(const seed of sel.seeds){
  const g=d.groups.find((g:any)=>g.parentGameId===parentId&&g.seed===seed);
  if(!g||g.scenarioId!==sel.assignment.scenarioId||g.split!==sel.assignment.split||g.alternatives.length!==2||g.decisionId!=='movement-confirmation-combined-v1-'+sel.sourceVersion)throw Error('label identity mismatch');
  admitted.add(g.id);
  for(const a of g.alternatives){
   const b=bs.find((b:any)=>b.seed===seed&&b.actionId===a.actionId);
   if(!b||contentHash(b.steps[0].action)!==a.actionId||b.steps[0].actor!==sel.actor||canonicalJson(b.outcome)!==canonicalJson(a.outcome)||Boolean(a.outcome.terminal)!==(endpoint==='terminal')||
    (endpoint!=='terminal'&&b.opponentWindows!==2))throw Error('prospective label branch mismatch');
  }
 }
 const sc=source.plan.scenarioRows.find((s:any)=>s.id===sel.assignment.scenarioId);
 let alternatives:any[]=[];
 try{
  for(const action of [sel.actual,sel.alternative]){
   const m=measure(sel.maskedObservation,sel.actor,action,sc);
   alternatives.push({...m,branches:bs.filter((b:any)=>b.actionId===m.actionId).map((b:any)=>({seed:b.seed,endpoint:b.endpoint,outcome:b.outcome,windows:b.windows,exact:true}))});
  }
 }catch(e){excluded.push({parentGameId:parentId,split:sel.assignment.split,reason:String(e)});continue;}
 if(alternatives.some(a=>a.branches.length!==2))throw Error('incomplete prospective alternatives');
 prospective.push({id:'prospective-'+parentId+'-v'+sel.sourceVersion,parentGameId:parentId,scenarioId:sel.assignment.scenarioId,split:sel.assignment.split,actor:sel.actor,endpoint,goal:sel.goal,bucket:sel.bucket,seeds:sel.seeds,
  historicalExecution:sel.execution,sourceAuditPath:join(src,parentId+'.audit.json'),sourceAuditSha256:pins[join(src,parentId+'.audit.json')],alternatives});
}
if(admitted.size!==summary.groups)throw Error('unaccounted source labels');
for(const [p,h] of Object.entries({...pins,...plan.sourceHashes}))if(await fileSha(p)!==h)throw Error('source/runtime drift '+p);
const result={version:'prospective-movement-features-v2',predeclaredPlanSha256:preSha,sourceDatasetSha256:summary.datasetSha,sourceSelectionSha256:explicit('--selection-sha'),sourceSummarySha256:explicit('--summary-sha'),
 prospectiveSplitSha256:split.sha256,historicalSplitSha256:hist.splitManifestSha256,historicalFeatureDatasetSha256:pre.historical.sha256,featureNames:features,rulesVersion:model.rulesVersion,
 frozenModelSha256:pre.controlModelSha256,style,plannerSeed,sourceHashes:pins,runtimeHashes:plan.sourceHashes,historicalPreviews,
 historical:hist.decisions,prospective,excluded,noFit:true};
const bytes=canonicalJson(result)+'\n',checksum=sha(bytes);
await mkdir(out,{recursive:true});await writeFile(join(out,'dataset.json'),bytes,{flag:'wx'});await writeFile(join(out,'dataset.json.sha256'),checksum+'\n',{flag:'wx'});
console.log(JSON.stringify({checksum,historicalPreviews,prospective:prospective.length,excluded,prospectiveSplit:split.sha256}));
