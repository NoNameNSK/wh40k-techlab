/** Finalized exact evidence join only. No fitting, new simulations/rollout
 * choices, labels for incomplete parents, or independent/pilot inputs. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,canonicalJson,contentHash,replayTape,type Tape,type PracticeConfig} from '../../apps/server/practice/simulator.ts';
import {exactStep,verifyActualBranch} from './contrast-curriculum-normalize-evidence-v1.ts';
const root='.practice-artifacts',source=join(root,'contrast-curriculum-v1'),selectionDir=join(root,'contrast-curriculum-selection-v1'),
 branchDir=join(root,'contrast-curriculum-branches-v1'),featurePath=join(root,'contrast-curriculum-features-v1/features.json'),
 selectorDecl=join(root,'contrast-curriculum-selection-v1-predeclared/plan.json'),branchDecl=join(root,'contrast-curriculum-branches-v1-predeclared/plan.json'),
 fitDecl=join(root,'fresh-contrast-fit-prereg/plan.json');
const parentPlanSHA='8d99a858e7a09e42f2a267458a685a25fd0431e00993a1d91d4761bfe49e5527',sourceSplitSHA='459a567c102a944a677ed13e4b9bd5e2e55dcd72b96ad95284d1c1236b7b839e',
 selectorDeclSHA='81cc49b8fe66dbb2d8b3e53054b3fcf9aa605b69adcc254b573dc20f90f9a26c',branchDeclSHA='624c31ed9e5dad015fc6a255988bbae91e7c6c362bd3135b9c8d67f5bd8f8477',
 fitDeclSHA='68cd53a214a1c2dddc9af0e40468f08a0c621d9d0d2f8d94a678a392b98e9094',
 selectionSHA='91272f6229e736a84cae698b6b383165c6f3ff01310bd20bcc93ea8ca263fe65',
 selectionPlanSHA='3662eecdb6ac77c34787fed88bf72fbcc655a7b9c618e1a01711cedbf8c1ac85',
 selectionSummarySHA='7ce7736ec7df9bcae8016c4b8b37f1d474af09dc76f9ed46a1e64d159ccc3361',
 featuresSHA='fe126413eeaa7ab4f7fa2faa8bffdefaa1391c837e0111be400eb6b008070ea0',
 genScreenSHA='a6d3ceefef5436109556281569b46c66fe15132d207f486406ef8ea211b34298';
const seeds=[1939003,1939033],names=['attackAccessGain','targetMissionDenialAccessGain','safeThreatExposureGain','missionCoverageSafetyGain','assignedTaskCompatibilityGain'];
const args=process.argv.slice(2),opt=(k:string)=>args.includes(k)?args[args.indexOf(k)+1]:undefined;
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex'),fileSha=async(p:string)=>sha(await readFile(p)),pins:Record<string,string>={};
function req(v:unknown,msg:string):asserts v{if(!v)throw Error(msg);}
for(const k of ['--branch-summary-sha','--branch-dataset-sha','--branch-plan-canonical-sha']){
 req(opt(k)&&/^[a-f0-9]{64}$/.test(opt(k)!), 'explicit finalized '+k+' required');
}
req(args.includes('--join-finalized')&&opt('--generation-screen-summary')&&opt('--out'),'explicit finalized join authorization, generation proof path and output required');
async function pin(p:string,expected?:string){
 const h=await fileSha(p);req((!expected||h===expected)&&(!pins[p]||pins[p]===h),'source SHA mismatch '+p);
 pins[p]=h;return JSON.parse(await readFile(p,'utf8'));
}
// Explicit final summary gate FIRST: never open partial branch audits.
const summary=await pin(join(branchDir,'summary.json'),opt('--branch-summary-sha'));
req(summary.noFit===true&&summary.rows.length===22&&summary.datasetSha===opt('--branch-dataset-sha')&&summary.planSha===opt('--branch-plan-canonical-sha'),'source branch run not finalized');
const bd=await pin(branchDecl,branchDeclSHA),bp=await pin(join(branchDir,'plan.json'));
req(contentHash(bp)===summary.planSha&&bp.selectionFileSha===selectionSHA&&bp.selectorSummaryFileSha===selectionSummarySHA&&bp.splitSha===sourceSplitSHA&&canonicalJson(bp.seeds)===canonicalJson(seeds)&&bp.parents.length===22&&bp.maxBranches===88,'branch plan mismatch');
req(await fileSha(bd.executorSourcePath)===bd.executorSourceSha256&&canonicalJson(bd.commonSeeds)===canonicalJson(seeds),'branch declared executor changed');
for(const [path,h] of Object.entries(bp.sourceHashes))req(await fileSha(path)===h,'frozen source/runtime differs '+path);
const comparisons=await pin(join(branchDir,'comparisons.json'),opt('--branch-dataset-sha'));
const checksum=await readFile(join(branchDir,'comparisons.json.sha256'));req(checksum.toString().trim()===summary.datasetSha,'branch dataset sidecar mismatch');pins[join(branchDir,'comparisons.json.sha256')]=sha(checksum);
req(comparisons.closedGroupCount===0&&comparisons.splitManifestSha256===sourceSplitSHA&&comparisons.groups.length===summary.groups,'branch dataset label/split mismatch');
const pre=await pin(fitDecl,fitDeclSHA),sd=await pin(selectorDecl,selectorDeclSHA),pp=await pin(join(source,'plan.json'),parentPlanSHA),
 selPlan=await pin(join(selectionDir,'plan.json'),selectionPlanSHA),sel=await pin(join(selectionDir,'selections.json'),selectionSHA),
 ss=await pin(join(selectionDir,'summary.json'),selectionSummarySHA),feat=await pin(featurePath,featuresSHA);
const gen=await pin(opt('--generation-screen-summary')!,genScreenSHA);
req(gen.passes===true&&gen.planSha==='672fad3f19593215d1de35570b531c5b6a56514c446960f9e5ecb1b54e8058e5','predeclared generation gate not passed');
req(pre.sourceParentPlanSha256===parentPlanSHA&&pre.sourceSplitSha256===sourceSplitSHA&&pre.selectorDeclarationSha256===selectorDeclSHA&&
 canonicalJson(pre.features)===canonicalJson(names)&&canonicalJson(pre.seeds)===canonicalJson(seeds),'fit protocol mismatch');
req(sel.noLabels&&ss.noLabels&&sel.enough&&ss.enough&&sel.selected.length===22&&ss.sourceParents===24&&pp.assignments.length===24&&sel.parentRows.length===24&&
 sel.planSha===contentHash(selPlan)&&ss.planSha===sel.planSha&&bp.selectorPlanSha===sel.planSha&&bd.selectorPlanCanonicalSha256===sel.planSha&&
 feat.noLabels===true&&feat.noFit===true&&feat.selectionSha===selectionSHA&&feat.selectorPlanSha===sel.planSha&&feat.splitSha===sourceSplitSHA&&feat.rows.length===22&&feat.excluded.length===0&&
 canonicalJson(feat.featureNames)===canonicalJson(names)&&canonicalJson(pp.comparison.seeds)===canonicalJson(seeds),'selection/features provenance mismatch');
req(new Set(summary.rows.map((r:any)=>r.parentGameId)).size===22&&new Set(feat.rows.map((r:any)=>r.parentGameId)).size===22&&new Set(comparisons.groups.map((g:any)=>g.id)).size===comparisons.groups.length,'duplicate source records');
const base=await loadPracticeScenario(),rows:any[]=[],covered=new Set<string>();
let exactCommands=0,exactBranches=0,sourcePrefixes=0,actualFirstActionPreviews=0,excludedExactBranches=0,rawChargeEvents=0,normalizedChargeEvents=0;
for(const a of pp.assignments){
 const pid=a.parentGameId,disposition=sel.parentRows.find((x:any)=>x.assignment.parentGameId===pid);
 req(disposition&&canonicalJson(disposition.assignment)===canonicalJson(a),'unknown source assignment '+pid);
 const common={parentGameId:pid,split:a.split,family:a.family,scenarioId:a.scenarioId,actor:a.actor};
 const s=sel.selected.find((x:any)=>x.assignment.parentGameId===pid),f=feat.rows.find((x:any)=>x.parentGameId===pid),r=summary.rows.find((x:any)=>x.parentGameId===pid);
 if(!s){
  req(!f&&!r&&!disposition.selected&&typeof disposition.reason==='string'&&disposition.reason&&!comparisons.groups.some((g:any)=>g.parentGameId===pid),'nonselected disposition mismatch '+pid);
  rows.push({...common,admitted:false,reason:disposition.reason,sourceSelected:false});continue;
 }
 req(f&&r&&disposition.selected&&r.parentGameId===pid&&r.split===a.split&&r.family===a.family&&f.split===a.split&&f.family===a.family&&f.scenarioId===a.scenarioId&&f.actor===a.actor&&
 f.sourceVersion===s.sourceVersion&&f.sourceMaskSha===s.maskedObservationSha&&f.sourcePrefixSha===s.sourcePrefixSha&&canonicalJson(s.assignment)===canonicalJson(a),'selected parent identity mismatch '+pid);
 const auditPath=join(branchDir,pid+'.audit.json'),audit=await pin(auditPath),
 want={...s,goal:{...s.goal,assignedObjective:s.evidence.mission.actual.assignedObjective??undefined},combatTarget:s.evidence.attack?.target??null};
 req(canonicalJson(audit.selection)===canonicalJson(want)&&canonicalJson(audit.row)===canonicalJson(r),'raw audit source/row mismatch '+pid);
 const branches=audit.branches,ends=new Set(branches.map((b:any)=>b.endpoint)),admitted=!r.failure&&branches.length===4&&branches.every((b:any)=>b.status==='complete'&&b.exact===true)&&ends.size===1;
 req(admitted===r.admitted&&r.branches===branches.length&&r.exact===branches.filter((b:any)=>b.exact).length&&r.partialExact===branches.filter((b:any)=>b.partialReplayExact).length&&
 r.commands===branches.reduce((n:number,b:any)=>n+b.commands,0),'raw branch disposition/count mismatch '+pid);
 const proof=selPlan.parents.find((x:any)=>x.assignment.parentGameId===pid),parentPath=join(source,pid+'.json'),parent=await pin(parentPath,proof.sourceFileSha),tape=parent.tape as Tape;
 req(proof.sourceComplete&&contentHash(tape)===proof.tapeSha&&canonicalJson(parent.row.assignment)===canonicalJson(a)&&parent.row.finished&&parent.row.exactReplay&&!parent.row.illegal, 'full source identity mismatch '+pid);
 if(audit.fullParentReplay?.ok===true)req(audit.fullParentReplay.steps===tape.entries.length&&contentHash(audit.fullParentReplay.snapshot)===tape.entries.at(-1)?.digest,'full parent replay digest mismatch '+pid);
 else req(!admitted&&typeof r.failure==='string'&&r.failure.includes('full parent exact replay mismatch'),'unproved full parent replay disposition '+pid);
 const sc=pp.scenarioRows.find((x:any)=>x.id===a.scenarioId),layouts=base.layouts.filter(l=>l.id===sc.layout),config:PracticeConfig={...base.config,layouts};
 req(contentHash(layouts)===sc.layoutHash&&contentHash(base.missionPack)===sc.missionPackHash&&base.config.rulesVersion===sc.rulesVersion,'source scenario config mismatch '+pid);
 if(!admitted){
  req(!comparisons.groups.some((g:any)=>g.parentGameId===pid),'excluded parent leaked actual labels');
  // Independently confirm asserted exact partial/completed tape evidence,
  // but never emit outcomes from an incomplete four-arm parent.
  for(const b of branches)if(b.exact||b.partialReplayExact){
   const check=await replayTape(config,{...tape,entries:[...tape.entries.slice(0,s.index),...b.steps]});
   req(check.ok&&check.steps===s.index+b.steps.length,'excluded partial exact proof mismatch '+pid);excludedExactBranches++;
  }
  rows.push({...common,admitted:false,sourceSelected:true,reason:r.failure??branches.find((b:any)=>b.status!=='complete')?.reason??'incomplete/mixed endpoint or replay mismatch',
   branchAuditSha256:pins[auditPath]});continue;
 }
 req(r.verified===s.index&&r.exact===4&&branches.length===4&&ends.size===1&&['terminal','two-opponent-turn-ends'].includes(branches[0].endpoint),'admitted proof invalid '+pid);
 const prefix=new PracticeSimulator(config,tape.initial);
 for(const e of tape.entries.slice(0,s.index)){await exactStep(prefix,e);sourcePrefixes++;}
 req(prefix.version===s.sourceVersion&&contentHash(prefix.tape())===s.sourcePrefixSha&&contentHash(prefix.observe(s.actor))===s.maskedObservationSha&&canonicalJson(prefix.observe(s.actor))===canonicalJson(s.maskedObservation),'independent source prefix/mask mismatch '+pid);
 for(const [act,auth,mask] of [[s.actual,s.actualPreviewSha,s.actualPreviewMaskSha],[s.alternative,s.alternatePreviewSha,s.alternatePreviewMaskSha]]){
  const fork=prefix.fork(s.execution.plannerSeed);await fork.dispatch(s.actor,act);
  req(contentHash(fork.snapshot())===auth&&contentHash(fork.observe(s.actor))===mask,'independent first action legality/preview mismatch '+pid);actualFirstActionPreviews++;
 }
 const alternatives:any[]=[];
 req(f.alternatives.length===2&&f.controls.recordedLegacy===s.actualActionId&&f.alternatives[0].actionId===s.actualActionId&&f.alternatives[1].actionId===s.alternativeActionId,'prelabel feature pair mismatch '+pid);
 const pairChoice=[...f.alternatives].sort((x:any,y:any)=>y.base-x.base||x.actionId.localeCompare(y.actionId))[0].actionId;
 req(pairChoice===f.controls.generationOnlyPair,'prelabel control score mismatch');
 for(const fa of f.alternatives){
  const expected=fa.actionId===s.actualActionId?s.actual:s.alternative,expectedMask=fa.actionId===s.actualActionId?s.actualPreviewMaskSha:s.alternatePreviewMaskSha;
  req(contentHash(expected)===fa.actionId&&canonicalJson(fa.action)===canonicalJson(expected)&&fa.maskedPreviewSha===expectedMask&&
  fa.features.length===5&&fa.features.every((x:number)=>Number.isFinite(x)&&Math.abs(x)<=1)&&Number.isFinite(fa.base),'immutable prelabel vector/preview identity mismatch '+pid);
  const normalized:any[]=[];
  for(const seed of seeds){
   const group=comparisons.groups.find((g:any)=>g.parentGameId===pid&&g.seed===seed),b=branches.find((x:any)=>x.seed===seed&&x.actionId===fa.actionId);
   req(group&&b&&group.split===a.split&&group.scenarioId===a.scenarioId&&group.decisionId==='contrast-curriculum-v1-'+s.sourceVersion&&group.alternatives.length===2,'actual branch label identity mismatch '+pid);
   const rawLabel=group.alternatives.find((x:any)=>x.actionId===fa.actionId);
   req(rawLabel&&canonicalJson(rawLabel.outcome)===canonicalJson(b.outcome)&&Math.abs(rawLabel.heuristic-fa.base)<1e-10,'actual raw label or unchanged prior mismatch '+pid);
   covered.add(group.id);
   const verified=await verifyActualBranch(prefix,want,b,expected);
   exactCommands+=verified.replayedCommands;exactBranches++;
   rawChargeEvents+=verified.rawCombatEvents.filter((e:any)=>e.type.includes('charge')).length;
   normalizedChargeEvents+=verified.combatEvents.filter((e:any)=>e.type.includes('charge')).length;
   normalized.push(verified);
  }
  alternatives.push({actionId:fa.actionId,base:fa.base,features:fa.features,branches:normalized});
 }
 req(new Set(alternatives.flatMap(a=>a.branches.map((b:any)=>b.endpoint))).size===1,'normalization endpoint mismatch');
 rows.push({...common,admitted:true,sourceExact:true,firstActionsExact:true,sourceVersion:s.sourceVersion,sourcePrefixSha256:s.sourcePrefixSha,
  sourceMaskSha256:s.maskedObservationSha,sourceFileSha256:proof.sourceFileSha,branchAuditSha256:pins[auditPath],featureRowSha256:contentHash(f),
  sourceUnit:s.goal.unit,targetUnit:want.combatTarget?.targetUnit??null,assignedObjective:want.goal.assignedObjective??null,assignedTask:s.goal.assignment?.task??null,
  recordedLegacyActionId:s.actualActionId,generationOnlyActualActionId:f.controls.generationOnlyActual,correctedLegacyActualActionId:f.controls.correctedLegacyActual,
  generationOnlyPairActionId:f.controls.generationOnlyPair,alternatives});
 console.log(JSON.stringify({parentGameId:pid,exactBranches:4,commands:branches.reduce((n:number,b:any)=>n+b.commands,0)}));
 if(global.gc)global.gc();
}
req(rows.length===24&&covered.size===comparisons.groups.length&&rows.filter(r=>r.admitted).length===summary.admitted&&exactBranches===summary.admitted*4,'unaccounted actual labels/parent dispositions');
for(const [p,h] of Object.entries({...bp.sourceHashes,...pins}))req(await fileSha(p)===h,'source/runtime drift during join '+p);
const dataset={version:'fresh-contrast-fit-input-v1',sourceParentPlanSha256:parentPlanSHA,sourceSplitSha256:sourceSplitSHA,selectorDeclarationSha256:selectorDeclSHA,
 selectionSha256:selectionSHA,branchPlanSha256:pins[join(branchDir,'plan.json')],branchPlanCanonicalSha256:summary.planSha,branchSummarySha256:opt('--branch-summary-sha'),
 featureExportSha256:featuresSHA,preLabelCoveragePassed:true,fullyFinalized:true,noIndependentInputs:true,seeds,featureNames:names,
 generationOnlyScreenSha256:genScreenSHA,generationOnlyScreenPassed:true,rows,
 evidence:{branchDatasetSha256:summary.datasetSha,fitDeclarationSha256:fitDeclSHA,branchDeclarationSha256:branchDeclSHA,
  rawSourceHashes:pins,selectorSourceHashes:selPlan.sourceHashes,branchRuntimeHashes:bp.sourceHashes,exactBranches,exactCommands,sourcePrefixes,actualFirstActionPreviews,excludedExactBranches,rawChargeEvents,normalizedChargeEvents,
  joinerSourceSha256:await fileSha('scripts/practice/contrast-curriculum-normalized-input-v1.ts'),evidenceSourceSha256:await fileSha('scripts/practice/contrast-curriculum-normalize-evidence-v1.ts'),noFit:true}};
const bytes=canonicalJson(dataset)+'\n',hash=sha(bytes),out=opt('--out')!;
await mkdir(out,{recursive:true});await writeFile(join(out,'dataset.json'),bytes,{flag:'wx'});await writeFile(join(out,'dataset.json.sha256'),hash+'\n',{flag:'wx'});
console.log(JSON.stringify({sha256:hash,rows:rows.length,admitted:rows.filter(r=>r.admitted).length,exactBranches,exactCommands,sourcePrefixes,actualFirstActionPreviews,excludedExactBranches,rawChargeEvents,normalizedChargeEvents}));
