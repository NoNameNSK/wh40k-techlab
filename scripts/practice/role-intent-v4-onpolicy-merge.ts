/** Add only finalized exact disclosed on-policy opportunity groups to both
 * frozen V4 embeddings. Verify every historical unique preview against current
 * feature/plan semantics before mixing. Historical outcome labels immutable.
 * No fit, closed/pilot access, runtime changes or selection here. */
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import * as P from '@techlab/protocol';
import type {Seat,Snapshot,Command} from '@techlab/protocol';
import {createPracticeSplitManifest,readPracticeSplitManifest,writePracticeSplitManifest,type PracticeComparison} from '../../apps/server/practice/learning.ts';
import {canonicalJson,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {buildTurnPlan,type RoleAllocationMode} from '../../apps/server/practice/strategy.ts';
import {intentFeaturesFromPreview,INTENT_FEATURE_NAMES} from '../../apps/server/practice/intent-features-v3.ts';
import {evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {decisionOwners,isPracticeAction} from '../../apps/server/practice/candidates.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';

const base='.practice-artifacts',preDir=join(base,'paired-intent-v4-onpolicy-predeclared');
const prePath=join(preDir,'plan.json'),preSha='b9372a57968f7f06c37e99ce8617c964b95c8d956ddb0ab941837d8bb7164319';
const parentDir=join(base,'role-onpolicy-v1-run'),sourceDir=join(base,'role-onpolicy-opportunity-v1');
const modes=['legacy','role-aware-candidate'] as const;
type Mode=typeof modes[number];
const oldDirs:Record<Mode,string>={legacy:join(base,'legacy-intent-v4'),'role-aware-candidate':join(base,'role-intent-v4')};
const newDirs:Record<Mode,string>={legacy:join(base,'legacy-intent-v4-onpolicy'),'role-aware-candidate':join(base,'role-intent-v4-onpolicy')};
type Group=PracticeComparison&{provenance:Record<string,any>};
type RecordAudit={sourceVersion:number;sourceTapeSha256:string;observation:Snapshot;alternatives:{actionId:string;action:Command['action'];features:number[];heuristic:number}[];
  groups:PracticeComparison[];diagnosis:{status:string;endpoint?:string};audit:{actionId:string;seed:number;status:string;endpoint:string;outcome:unknown;steps:Tape['entries']}[]};
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const fileSha=async(p:string)=>sha(await readFile(p));
const sourceHashes:Record<string,string>={};
async function pin(p:string,expected?:string){
  const actual=await fileSha(p);
  if(expected&&actual!==expected||sourceHashes[p]&&sourceHashes[p]!==actual)throw Error('source SHA mismatch '+p);
  sourceHashes[p]=actual;return read(p);
}
const pre=await pin(prePath,preSha),parentPlan=await pin(join(parentDir,'plan.json'),pre.newParents.planFileSha256);
if(contentHash(parentPlan)!==pre.newParents.planCanonicalSha256)throw Error('parent plan changed');
const parentSummary=await pin(join(parentDir,'summary.json')),opportunityPlan=await pin(join(sourceDir,'plan.json')),opSummary=await pin(join(sourceDir,'summary.json'));
const sourceSha=process.argv[process.argv.indexOf('--source-sha')+1];
if(!process.argv.includes('--source-sha')||!sourceSha||! /^[0-9a-f]{64}$/.test(sourceSha)||opSummary.datasetSha!==sourceSha)
  throw Error('explicit finalized new opportunity SHA required');
const opData=await pin(join(sourceDir,'comparisons.json'),sourceSha);
if(opSummary.planSha!==contentHash(opportunityPlan)||opportunityPlan.sourcePlanSha!==contentHash(parentPlan)||
  opportunityPlan.sourceSummarySha!==sourceHashes[join(parentDir,'summary.json')]||opData.groups.length!==opSummary.groups||
  opData.closedGroupCount!==0||opData.groups.some((g:Group)=>g.split==='closed'))throw Error('new admitted source lineage mismatch');
const datasetSide=join(sourceDir,'comparisons.json.sha256'),side=await readFile(datasetSide);
if(side.toString().trim()!==opSummary.datasetSha)throw Error('new dataset sidecar mismatch');sourceHashes[datasetSide]=sha(side);
for(const dir of [parentDir,sourceDir])await pin(join(dir,'split.json'));
const oldManifest=readPracticeSplitManifest(join(oldDirs.legacy,'split.json')),newManifest=readPracticeSplitManifest(join(parentDir,'split.json'));
if(oldManifest.sha256!==pre.frozen.oldSplitManifestSha256||newManifest.sha256!==pre.newParents.splitManifestSha256||
 readPracticeSplitManifest(join(sourceDir,'split.json')).sha256!==newManifest.sha256||opData.splitManifestSha256!==newManifest.sha256)throw Error('new split mismatch');
const manifest=createPracticeSplitManifest([...oldManifest.parents,...newManifest.parents]);
if(manifest.sha256!==pre.combinedSplitManifestSha256||manifest.parents.length!==24)throw Error('combined split differs from preregistration');
const frozen:Record<Mode,any>={} as Record<Mode,any>,oldLin:Record<Mode,any>={} as Record<Mode,any>;
for(const mode of modes){
  const dir=oldDirs[mode],expected=mode==='legacy'?pre.frozen.legacyDatasetSha256:pre.frozen.roleDatasetSha256;
  frozen[mode]=await pin(join(dir,'dataset.json'),expected);oldLin[mode]=await pin(join(dir,'lineage.json'));
  for(const file of ['plan.json','summary.json','training-lineage.json','split.json'])await pin(join(dir,file));
  if(frozen[mode].closedGroupCount!==0||frozen[mode].groups.length!==150||frozen[mode].splitManifestSha256!==oldManifest.sha256||
     canonicalJson(frozen[mode].featureNames)!==canonicalJson(INTENT_FEATURE_NAMES)||frozen[mode].groups.some((g:Group)=>g.split==='closed'))throw Error('frozen data mismatch');
}
const labelProjection=(gs:Group[])=>gs.map(g=>({id:g.id,parentGameId:g.parentGameId,scenarioId:g.scenarioId,split:g.split,seed:g.seed,
  alternatives:g.alternatives.map(a=>({actionId:a.actionId,outcome:a.outcome}))}));
if(canonicalJson(labelProjection(frozen.legacy.groups))!==canonicalJson(labelProjection(frozen['role-aware-candidate'].groups)))throw Error('frozen pair discrepancy');
const scenario=await loadPracticeScenario(),rulesVersion=scenario.config.rulesVersion,style='balanced' as const,plannerSeed=0x50524143;
if(frozen.legacy.rulesVersion!==rulesVersion||opData.rulesVersion!==rulesVersion)throw Error('catalogue mismatch');
const runtimePaths=['scripts/practice/role-intent-v4-onpolicy-merge.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts',
  'apps/server/practice/intent-features-v3.ts','apps/server/practice/candidates.ts','apps/server/practice/observation.ts','apps/server/practice/simulator.ts',
  'apps/server/practice/scenarios.ts','apps/server/practice/learning.ts','apps/server/practice/intent-model.ts','apps/server/match.ts',
  'apps/server/command-step.ts','apps/server/match-random.ts','apps/server/roster.ts','apps/server/army-reference.ts',
  'packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/sight.ts','packages/protocol/missions.ts',
  'data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json'];
const currentRuntimeHashes=Object.fromEntries(await Promise.all(runtimePaths.map(async p=>[p,await fileSha(p)])));
const oldAuditMap=new Map<string,RecordAudit>(),oldByMode=new Map<string,Group>();
for(const mode of modes)for(const g of frozen[mode].groups as Group[])oldByMode.set(mode+':'+g.id,g);
for(const g of frozen.legacy.groups as Group[]){
  const p=g.provenance,path=p.sourceAuditPath;
  if(!path.startsWith(base+'/league-v6/comparisons/')&&!path.startsWith(base+'/opportunity-v1/')&&
    !path.startsWith(base+'/diversity-opportunity-v1/')&&!path.startsWith(base+'/diversity-movement-opportunity-v1/'))throw Error('unexpected historic audit path');
  const raw=await pin(path,p.sourceAuditSha256),r:RecordAudit=p.source==='v6'?raw.content.comparisons.find((x:RecordAudit)=>x.groups.some(q=>q.id===g.id)):raw.result;
  if(!r||r.sourceVersion!==p.sourceVersion||!r.groups.some(q=>q.id===g.id))throw Error('historic source audit mismatch');
  oldAuditMap.set(g.id,r);
}
const parentLineage=[] as any[],parentMap=new Map<string,{assignment:any;path:string;sha256:string;tape:Tape;tapeSha:string;admitted:boolean}>();
for(const a of parentPlan.assignments){
  const path=join(parentDir,a.parentGameId+'.json'),raw=await pin(path),row=parentSummary.rows.find((x:any)=>x.assignment.parentGameId===a.parentGameId);
  if(!row||canonicalJson(row)!==canonicalJson(raw.row)||canonicalJson(raw.row.assignment)!==canonicalJson(a)||contentHash(raw.tape)!==raw.row.tapeSha)throw Error('new parent tape mismatch');
  const admitted=raw.row.finished&&raw.row.exactReplay&&!raw.row.illegal&&raw.replay.ok&&raw.replay.steps===raw.tape.entries.length;
  const evidence=opSummary.parentRows.find((x:any)=>x.assignment.parentGameId===a.parentGameId);
  if(!evidence||evidence.admitted!==admitted||admitted&&(evidence.verified!==evidence.expected||evidence.verified!==raw.tape.entries.length))throw Error('parent exact proof mismatch '+a.parentGameId);
  const info={assignment:a,path,sha256:sourceHashes[path],tape:raw.tape,tapeSha:raw.row.tapeSha,admitted};
  parentMap.set(a.parentGameId,info);
  parentLineage.push({parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split,admitted,
    parentTapePath:path,parentTapeFileSha256:sourceHashes[path],parentTapeCanonicalSha256:raw.row.tapeSha,
    sourcePlanPath:join(parentDir,'plan.json'),sourcePlanSha256:sourceHashes[join(parentDir,'plan.json')],
    historicalRuntime:parentPlan.runtimeCommit,roleSeat:a.roleSeat,opponentStyle:a.opponentStyle});
}
type NewSource={record:RecordAudit;groups:Group[];actor:Seat;path:string;sha256:string;selection:any;row:any};
const newSources:NewSource[]=[],allowed=new Map<string,Group>(opData.groups.map((g:Group)=>[g.id,g]));
for(const row of opSummary.results.filter((x:any)=>x.complete)){
  const parent=parentMap.get(row.parentGameId)!;
  if(!parent?.admitted||row.exact!==row.branches||row.branches!==4)throw Error('non-exact source opportunity');
  const path=join(sourceDir,row.parentGameId+'-version-'+(row.index+1)+'.audit.json'),raw=await pin(path),r:RecordAudit=raw.result;
  if(canonicalJson(raw.row)!==canonicalJson(row)||canonicalJson(raw.selection.assignment)!==canonicalJson(parent.assignment)||
    r.sourceVersion!==row.index+1||r.sourceVersion!==raw.selection.sourceVersion||raw.selection.actor!==row.actor||
    canonicalJson(raw.selection.observation)!==canonicalJson(r.observation)||r.sourceTapeSha256!==raw.selection.sourceTapeSha256||
    contentHash({...parent.tape,entries:parent.tape.entries.slice(0,r.sourceVersion-1)})!==r.sourceTapeSha256||
    parent.tape.entries[r.sourceVersion-1]?.actor!==row.actor||r.audit.length!==4||r.diagnosis.status!=='verified-comparison')throw Error('source selected window identity mismatch');
  if(r.observation.rosterSources||r.observation.setup?.privateFormations?.[row.actor===1?2:1]||
    r.observation.missions?.privateChoices?.[row.actor===1?2:1]||r.observation.missions?.privateDispositions?.[row.actor===1?2:1])throw Error('unmasked new source');
  const groups=r.groups.map(g=>allowed.get(g.id)!);
  if(groups.some(g=>!g)||groups.length!==2)throw Error('source groups outside completed admission');
  for(const g of groups){
    const orig=r.groups.find(x=>x.id===g.id)!;
    if(canonicalJson(g)!==canonicalJson(orig)||g.parentGameId!==row.parentGameId||g.split!==parent.assignment.split||g.scenarioId!==parent.assignment.scenarioId)
      throw Error('new immutable group label mismatch');
    for(const a of g.alternatives){
      const alt=r.alternatives.find(x=>x.actionId===a.actionId),trace=r.audit.find(x=>x.actionId===a.actionId&&x.seed===g.seed);
      if(!alt||contentHash(alt.action)!==a.actionId||!trace||trace.status!=='complete'||canonicalJson(trace.outcome)!==canonicalJson(a.outcome)||
        trace.endpoint!==(a.outcome?.terminal?'terminal':'opponent-turn-end')||trace.steps[0].actor!==row.actor||contentHash(trace.steps[0].action)!==a.actionId)
          throw Error('historical branch evidence mismatch');
    }
  }
  newSources.push({record:r,groups,actor:row.actor,path,sha256:sourceHashes[path],selection:raw.selection,row});
}
const admitted=newSources.flatMap(s=>s.groups.map(g=>g.id));
if(admitted.length!==allowed.size||new Set(admitted).size!==allowed.size)throw Error('unaccounted admitted new group');
const oldIds=new Set(frozen.legacy.groups.map((g:Group)=>g.id));
if(admitted.some(id=>oldIds.has(id)))throw Error('duplicate old/new group');
const newDecisionKeys=newSources.map(s=>s.groups[0].parentGameId+':'+s.actor+':'+s.record.sourceVersion);
if(new Set(newDecisionKeys).size!==newDecisionKeys.length)throw Error('duplicate new source window');

const oldEvaluator=await pin(join(oldDirs.legacy,'training-lineage.json'));
const onpolicyPreflightPath=join(parentDir,'preflight.json'),onpolicyPreflight=await pin(onpolicyPreflightPath);
if(onpolicyPreflight.planSha!==contentHash(parentPlan)||canonicalJson(onpolicyPreflight.plan)!==canonicalJson(parentPlan))throw Error('onpolicy preflight plan mismatch');
const roleOnpolicy={sourcePlanPath:join(parentDir,'plan.json'),sourcePlanSha256:sourceHashes[join(parentDir,'plan.json')],
  sourcePreflightPath:onpolicyPreflightPath,sourcePreflightSha256:sourceHashes[onpolicyPreflightPath]};
const evaluatorLineage={...oldEvaluator,splitManifestSha256:manifest.sha256,scenarios:oldEvaluator.scenarios.map((x:any)=>({
  ...x,...(parentPlan.assignments.some((a:any)=>a.scenarioId===x.scenarioId)?{roleOnpolicy}:{})}))};
const plan={version:'practice-paired-intent-v4-onpolicy-merge',predeclaredPlanSha256:preSha,sourceHashes,currentRuntimeHashes,
  combinedSplitManifestSha256:manifest.sha256,sourceGroups:{old:150,new:admitted.length},sourceDecisions:newSources.length,
  labelPolicy:'exact historical labels unchanged; no fit or auxiliary labels',
  oldParityPolicy:'before merge rebuild every unique old masked legal preview and both feature/prior vectors; abort on semantic mismatch',
  newFeaturePolicy:'fixed balanced current legacy and role-aware plan/prior, same independent planner seed and legal preview; source actual allocator/style preserved; exclude whole decision from both if preview unavailable'};
for(const mode of modes){
  const dir=newDirs[mode];await mkdir(dir,{recursive:true});
  await writeFile(join(dir,'plan.json'),canonicalJson({...plan,mode,featureVersion:frozen[mode].featureVersion})+'\n',{flag:'wx'});
  writePracticeSplitManifest(join(dir,'split.json'),manifest);
  await writeFile(join(dir,'training-lineage.json'),canonicalJson(evaluatorLineage)+'\n',{flag:'wx'});
}
function measure(r:RecordAudit,seat:Seat,action:Command['action']){
  const observation=observePlayer(r.observation,seat),common={layouts:scenario.layouts,missionPack:scenario.missionPack,style,plannerSeed};
  if(canonicalJson(observation)!==canonicalJson(r.observation)||!decisionOwners(observation,common).includes(seat)||!isPracticeAction(action))
    throw Error('current role/legacy action not owned or observation unpreviewable');
  const parsed=P.command.shape.action.parse(action);
  const next=withEvaluationSeed(plannerSeed,()=>applyAction(structuredClone(observation),[],seat,parsed,common.layouts,common.missionPack).state);
  const nextHash=contentHash(next),out={} as Record<Mode,{features:number[];heuristic:number}>;
  for(const mode of modes){
    const p=buildTurnPlan(observation,seat,undefined,style,mode),prior=evaluatePracticeCandidate(observation,seat,parsed,{...common,roleAllocation:mode,plan:p});
    if(contentHash(prior.next)!==nextHash||!Number.isFinite(prior.heuristic))throw Error('prior preview mismatch '+mode);
    const features=intentFeaturesFromPreview(observation,next,seat,parsed,p).features;
    if(features.length!==INTENT_FEATURE_NAMES.length||features.some(x=>!Number.isFinite(x)||Math.abs(x)>1+1e-9))throw Error('invalid feature vector '+mode);
    out[mode]={features,heuristic:prior.heuristic};
  }
  return out;
}
let uniqueOld=0,oldCoordinates=0;
const oldCache=new Map<string,ReturnType<typeof measure>>();
for(const g of frozen.legacy.groups as Group[]){
  const r=oldAuditMap.get(g.id)!,seat:Seat=g.provenance.actor;
  for(const a of g.alternatives){
    const key=g.parentGameId+':'+g.decisionId+':'+a.actionId;
    if(!oldCache.has(key)){
      const src=r.alternatives.find(x=>x.actionId===a.actionId);
      if(!src||contentHash(src.action)!==a.actionId)throw Error('old preview source action mismatch');
      oldCache.set(key,measure(r,seat,src.action));uniqueOld++;
    }
    const x=oldCache.get(key)!;
    for(const mode of modes){
      const old=oldByMode.get(mode+':'+g.id)!.alternatives.find(y=>y.actionId===a.actionId)!;
      if(canonicalJson(x[mode].features)!==canonicalJson(old.features)||Math.abs(x[mode].heuristic-old.heuristic)>1e-10)
        throw Error('prior V4 semantic mismatch; new feature version/re-embedding required '+mode+' '+g.id);
      oldCoordinates+=old.features.length;
    }
  }
}
console.log(JSON.stringify({stage:'old-parity',uniqueOldPreviews:uniqueOld,coordinates:oldCoordinates,exact:true}));
const appended:Record<Mode,Group[]>={legacy:[],'role-aware-candidate':[]},excluded:any[]=[];
const newLineage=[];
for(const s of newSources){
  const values=new Map<string,ReturnType<typeof measure>>();let error:string|undefined;
  try{for(const a of s.record.alternatives)values.set(a.actionId,measure(s.record,s.actor,a.action));}
  catch(e){error=String(e);}
  if(error||s.groups.some(g=>g.alternatives.some(a=>!values.has(a.actionId)))){
    excluded.push({source:'role-onpolicy-opportunity-v1',parentGameId:s.groups[0].parentGameId,decisionId:s.groups[0].decisionId,
      groupIds:s.groups.map(g=>g.id),reason:error??'missing paired measurement'});continue;
  }
  for(const mode of modes)for(const g of s.groups){
    appended[mode].push({...g,alternatives:g.alternatives.map(a=>({actionId:a.actionId,...values.get(a.actionId)![mode],outcome:a.outcome!})),
      provenance:{source:'role-onpolicy-opportunity-v1',sourceVersion:s.record.sourceVersion,actor:s.actor,sourceAuditPath:s.path,sourceAuditSha256:s.sha256,
        sourceTapePrefixSha256:s.record.sourceTapeSha256,sourceDatasetSha256:opSummary.datasetSha,historicalFeatureVersion:opData.featureVersion,
        historicalActingStyle:s.selection.execution.style,historicalActingAllocation:s.selection.execution.roleAllocation,
        historicalOpponentStyle:s.selection.assignment.roleSeat===s.actor?s.selection.assignment.opponentStyle:'balanced',
        currentStyle:style,currentRoleAllocation:mode,sourceReplayVerified:true,historicalEndpoint:s.record.diagnosis.endpoint??s.record.audit[0].endpoint}});
  }
  newLineage.push({source:'role-onpolicy-opportunity-v1',parentGameId:s.groups[0].parentGameId,scenarioId:s.groups[0].scenarioId,split:s.groups[0].split,
    sourceVersion:s.record.sourceVersion,actor:s.actor,sourceAuditPath:s.path,sourceAuditSha256:s.sha256,sourceTapePrefixSha256:s.record.sourceTapeSha256,
    maskedObservationSha256:contentHash(s.record.observation),sourceStyle:s.selection.execution.style,sourceAllocator:s.selection.execution.roleAllocation,
    groupIds:s.groups.map(g=>g.id),historicalExactReplayVerified:true,continuations:s.record.audit.map(a=>({actionId:a.actionId,seed:a.seed,endpoint:a.endpoint,
      commands:a.steps.length,historicalTraceSha256:contentHash(a.steps),finalDigest:a.steps.at(-1)?.digest}))});
  console.log(JSON.stringify({stage:'new-paired',parent:s.groups[0].parentGameId,actor:s.actor,sourceVersion:s.record.sourceVersion,groups:s.groups.length}));
}
const covered=[...appended.legacy.map(g=>g.id),...excluded.flatMap(x=>x.groupIds)];
if(covered.length!==admitted.length||new Set(covered).size!==admitted.length||
  canonicalJson(labelProjection(appended.legacy))!==canonicalJson(labelProjection(appended['role-aware-candidate'])))throw Error('new paired labels mismatch');
for(const [path,hash] of Object.entries({...sourceHashes,...currentRuntimeHashes}))if(await fileSha(path)!==hash)throw Error('source/runtime changed '+path);
const label=(a:PracticeComparison['alternatives'][number])=>a.outcome?.terminal?a.outcome.win:a.outcome?.vpDiff;
const combined:Record<Mode,Group[]>={legacy:[...frozen.legacy.groups,...appended.legacy].sort((a,b)=>a.id.localeCompare(b.id)),
  'role-aware-candidate':[...frozen['role-aware-candidate'].groups,...appended['role-aware-candidate']].sort((a,b)=>a.id.localeCompare(b.id))};
if(canonicalJson(labelProjection(combined.legacy))!==canonicalJson(labelProjection(combined['role-aware-candidate'])))throw Error('paired outcomes changed');
const pairedLabelSha256=contentHash(labelProjection(combined.legacy));
const summaries:Record<string,unknown>={};
for(const mode of modes){
  const dir=newDirs[mode],rows=combined[mode],dataset={...frozen[mode],version:'practice-'+(mode==='legacy'?'legacy-corrected':'role')+'-intent-comparisons-v4-onpolicy',
    splitManifestSha256:manifest.sha256,parents:manifest.parents,groups:rows,excluded:[...frozen[mode].excluded,...excluded],closedGroupCount:0};
  const bytes=canonicalJson(dataset)+'\n',datasetSha256=sha(bytes);
  await writeFile(join(dir,'dataset.json'),bytes,{flag:'wx'});await writeFile(join(dir,'dataset.json.sha256'),datasetSha256+'\n',{flag:'wx'});
  const lin={...oldLin[mode],version:'practice-intent-v4-onpolicy-lineage',splitManifestSha256:manifest.sha256,
    parents:[...oldLin[mode].parents,...parentLineage],decisions:[...oldLin[mode].decisions,...newLineage],
    onpolicySourceHashes:sourceHashes,onpolicyCurrentRuntimeHashes:currentRuntimeHashes,predeclaredPlanSha256:preSha};
  await writeFile(join(dir,'lineage.json'),canonicalJson(lin)+'\n',{flag:'wx'});
  const counts=Object.fromEntries(['train','validation'].map(split=>{
    const added=appended[mode].filter(g=>g.split===split),all=rows.filter(g=>g.split===split),info=(xs:Group[])=>xs.filter(g=>new Set(g.alternatives.map(label)).size>1).length;
    return [split,{groups:all.length,informative:info(all),newGroups:added.length,newInformative:info(added),parents:new Set(all.map(g=>g.parentGameId)).size}];
  }));
  const summary={mode,featureVersion:dataset.featureVersion,datasetSha256,pairedLabelSha256,splitManifestSha256:manifest.sha256,
    planSha256:await fileSha(join(dir,'plan.json')),lineageSha256:await fileSha(join(dir,'lineage.json')),
    trainingLineageSha256:await fileSha(join(dir,'training-lineage.json')),oldFeatureParity:{exact:true,uniquePreviews:uniqueOld,coordinatesAcrossBoth:oldCoordinates},
    newParentsAdmitted:parentLineage.filter(p=>p.admitted).length,oldGroups:150,newGroups:appended[mode].length,excluded,groups:rows.length,counts,noFit:true};
  await writeFile(join(dir,'summary.json'),canonicalJson(summary)+'\n',{flag:'wx'});
  summaries[mode]=summary;
}
console.log(JSON.stringify({status:'paired-merge-complete',summaries}));
