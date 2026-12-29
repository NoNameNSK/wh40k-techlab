/** Source-only feature/control export for immutable fresh 22 endpoint pairs.
 * No branch directory or outcome labels read, no fit/runtime edits. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import * as P from '@techlab/protocol';
import type {Snapshot,Seat,ModelProfile} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {contentHash,canonicalJson} from '../../apps/server/practice/simulator.ts';
import {buildTurnPlan,type TurnPlan} from '../../apps/server/practice/strategy.ts';
import {decisionOwners,isPracticeAction} from '../../apps/server/practice/candidates.ts';
import {evaluatePracticeCandidate,choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';
import {targetEndpointFeatures,TARGET_FEATURE_NAMES} from './target-aware-endpoint-features-v1.ts';
import {missionObservation,observedTargetLane} from './contrast-endpoint-selector-v1.ts';

type Model=NonNullable<Snapshot['models']>[number];
type Weapon=NonNullable<ModelProfile['weapons']>[number];
const key=(s:string)=>s.split('-').slice(0,2).join('-'),other=(s:Seat):Seat=>s===1?2:1;
const living=(s:Snapshot)=>s.models?.filter(m=>m.position&&m.wounds>0)??[];
const unit=(s:Snapshot,id:string,seat:Seat)=>living(s).filter(m=>m.owner===seat&&key(m.id)===id);
const clip=(x:number)=>Math.max(-1,Math.min(1,x));
function hasProfile(s:Snapshot,m:Model){return !!P.boardModelProfile(s,m)?.weapons?.some(w=>w.count>0&&(P.supportsAutomaticShooting(w)||P.supportsAutomaticMelee(w)));}
// Same static known-threat definition as sealed prior target feature module.
// Deliberately no fixed-target inference or future damage calculation.
function rangedLane(s:Snapshot,source:Model,target:Model,w:Weapon){
 if(w.range===null||!Number.isFinite(w.range)||!w.count||!P.supportsAutomaticShooting(w)||P.weaponTargetIssue(w,[target])||
 P.timedShootingBan(s,source.id)||P.unitStartedAction(s,source.id)&&!P.unitActionPermissions(s,source.id).shooting||
 P.fallBackFor(s,source.id)&&!P.canShootAfterRetreat(s,source)||
 P.advanceFor(s,source.id)&&!P.canShootAfterRetreat(s,source)&&!P.unitRangedAssault(s,source)&&!P.hasKeyword(w.keywords,'ASSAULT'))return false;
 if(P.inMeleeRange(source,living(s)))return false;
 return P.baseDistance(source,target)<=w.range+1e-7&&P.visibleToShooter(s,source,target);
}
function chargeLane(s:Snapshot,members:Model[],seat:Seat,targetUnit:string){
 return members.length>0&&!P.fallBackFor(s,members[0].id)&&!P.unitStartedAction(s,members[0].id)&&
 !P.transportDisembarkBlocksCharge(s,members[0].id)&&!members.some(m=>P.inMeleeRange(m,living(s)))&&
 (!P.advanceFor(s,members[0].id)||P.canChargeAfterAdvance(s,seat,members,true))&&
 P.eligibleChargeTargets(s,seat,members,12).has(targetUnit);
}
function hostileIds(s:Snapshot,seat:Seat){
 return [...new Set(living(s).filter(m=>m.owner!==seat&&hasProfile(s,m)).map(m=>key(m.id)))].sort();
}
function exposure(s:Snapshot,seat:Seat,sourceUnit:string,knownHostiles:string[]){
 const targets=unit(s,sourceUnit,seat);let count=0;const witnessed:string[]=[],unknown:string[]=[];
 for(const id of knownHostiles){
  const hostile=unit(s,id,other(seat));
  if(!hostile.length||!hostile.some(m=>hasProfile(s,m))){unknown.push(id);continue;}
  const ranged=hostile.some(m=>(P.boardModelProfile(s,m)?.weapons??[]).some(w=>targets.some(t=>rangedLane(s,m,t,w))));
  const charge=hostile.some(m=>P.boardModelProfile(s,m)?.weapons?.some(w=>w.count&&w.range===null&&P.supportsAutomaticMelee(w)))&&chargeLane(s,hostile,other(seat),sourceUnit);
  if(ranged||charge){count++;witnessed.push(id);}
 }
 return {value:knownHostiles.length?count/knownHostiles.length:0,witnessed,unknown,denominator:knownHostiles.length};
}
/** Targetless mission representation. Attack/denial exactly zero by
 * construction: never invent a target. Same fixed prestate denominator.
 * Actual coverage and assigned contribution from fresh selector proof. */
export function targetlessMissionFeatures(input:Snapshot,successor:Snapshot,seat:Seat,plan:TurnPlan,sourceUnit:string){
 const before=observePlayer(input,seat),after=observePlayer(successor,seat),known=hostileIds(before,seat),
 eb=exposure(before,seat,sourceUnit,known),ea=exposure(after,seat,sourceUnit,known),
 mb=missionObservation(before,seat,sourceUnit,plan),ma=missionObservation(after,seat,sourceUnit,plan);
 if(mb.assignedObjective===null||mb.assignedObjective!==ma.assignedObjective)throw Error('targetless mission no fixed objective assignment');
 const features=[0,0,clip(eb.value-ea.value),clip(ma.coverage-mb.coverage),clip(ma.assignment-mb.assignment)];
 return {features,diagnostics:{targetlessMission:true,before:{exposure:eb,mission:mb},after:{exposure:ea,mission:ma}}};
}
const src='.practice-artifacts/contrast-curriculum-selection-v1',parentDir='.practice-artifacts/contrast-curriculum-v1',out='.practice-artifacts/contrast-curriculum-features-v1';
const selectionSHA='91272f6229e736a84cae698b6b383165c6f3ff01310bd20bcc93ea8ca263fe65',
 planSHA='3662eecdb6ac77c34787fed88bf72fbcc655a7b9c618e1a01711cedbf8c1ac85',summarySHA='7ce7736ec7df9bcae8016c4b8b37f1d474af09dc76f9ed46a1e64d159ccc3361',
 branchDeclaration='.practice-artifacts/contrast-curriculum-branches-v1-predeclared/plan.json',branchDeclarationSHA='624c31ed9e5dad015fc6a255988bbae91e7c6c362bd3135b9c8d67f5bd8f8477';
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex'),fileSha=async(p:string)=>sha(await readFile(p)),pins:Record<string,string>={};
async function pin(path:string,expected?:string){
 const h=await fileSha(path);if(expected&&h!==expected||pins[path]&&pins[path]!==h)throw Error('source SHA mismatch '+path);
 pins[path]=h;return JSON.parse(await readFile(path,'utf8'));
}
const args=process.argv.slice(2);
if(!args.includes('--features-only'))throw Error('explicit source-only feature export flag required');
const sealed=await pin(join(src,'selections.json'),selectionSHA),selectorPlan=await pin(join(src,'plan.json'),planSHA),
 summary=await pin(join(src,'summary.json'),summarySHA),branchPlan=await pin(branchDeclaration,branchDeclarationSHA),
 parentPlan=await pin(join(parentDir,'plan.json'),'8d99a858e7a09e42f2a267458a685a25fd0431e00993a1d91d4761bfe49e5527');
if(sealed.selected.length!==22||!sealed.enough||!sealed.noLabels||!summary.noLabels||sealed.planSha!==contentHash(selectorPlan)||
 summary.planSha!==sealed.planSha||summary.selectionFileSha!==selectionSHA||branchPlan.selectionFileSha256!==selectionSHA||
 branchPlan.selectorPlanCanonicalSha256!==sealed.planSha||branchPlan.fixed.length!==22||branchPlan.splitCanonicalSHA256!==selectorPlan.sourceSplitSha||
 contentHash(parentPlan)!==selectorPlan.sourcePlanSha||parentPlan.comparison.seeds.join(',')!=='1939003,1939033')throw Error('selected source identity mismatch');
for(const [p,h] of Object.entries(selectorPlan.sourceHashes))if(await fileSha(p)!==h)throw Error('source/runtime differs '+p);
const base=await loadPracticeScenario(),rows:any[]=[],excluded:any[]=[];
let exact=0,hiddenTests=0,missionThreatParity=0;
for(const s of sealed.selected){
 const a=s.assignment,seat=s.actor as Seat,sc=parentPlan.scenarioRows.find((v:any)=>v.id===a.scenarioId),
 layouts=base.layouts.filter(l=>l.id===sc.layout),missionPack=base.missionPack,plan=buildTurnPlan(s.maskedObservation,seat,undefined,s.execution.style,'legacy'),
 obs=observePlayer(s.maskedObservation,seat),cfg={layouts,missionPack,plannerSeed:s.execution.plannerSeed},style=s.execution.style,
 fixed=branchPlan.fixed.find((v:any)=>v.parentGameId===a.parentGameId),h=s.evidence.attack?.target??null;
 if(!fixed||fixed.sourceVersion!==s.sourceVersion||fixed.sourceMaskSha!==s.maskedObservationSha||fixed.actualActionId!==s.actualActionId||fixed.alternativeActionId!==s.alternativeActionId||
 contentHash(layouts)!==sc.layoutHash||contentHash(missionPack)!==sc.missionPackHash||sc.rulesVersion!==base.config.rulesVersion||
 contentHash(obs)!==s.maskedObservationSha||canonicalJson(obs)!==canonicalJson(s.maskedObservation)||obs.rosterSources||canonicalJson(plan)!==canonicalJson(s.turnPlan)||
 (s.family==='attack-staging')!==Boolean(h))throw Error('source mask/config/role mismatch '+a.parentGameId);
 const alternatives:any[]=[];
 for(const [raw,expectedMask,expectedScore] of [[s.actual,s.actualPreviewMaskSha,s.evidence.actualHeuristic],[s.alternative,s.alternatePreviewMaskSha,s.evidence.alternativeHeuristic]]){
  const action=P.command.shape.action.parse(raw),id=contentHash(action);
  if(action.type!=='reformUnit'||action.fightMove||key(action.id)!==s.goal.unit||!isPracticeAction(action)||!decisionOwners(obs,cfg).includes(seat))throw Error('invalid legal source action');
  const next=withEvaluationSeed(cfg.plannerSeed,()=>applyAction(structuredClone(obs),[],seat,action,layouts,missionPack).state),masked=observePlayer(next,seat);
  const prior=evaluatePracticeCandidate(obs,seat,action,{...cfg,style,roleAllocation:'legacy',plan}),
   genPrior=evaluatePracticeCandidate(obs,seat,action,{...cfg,style,roleAllocation:'legacy',plan,combatGeneration:'target-aware-v1'});
  if(contentHash(prior.next)!==contentHash(next)||contentHash(genPrior.next)!==contentHash(next)||contentHash(masked)!==expectedMask||
     prior.heuristic!==genPrior.heuristic||Math.abs(prior.heuristic-expectedScore)>1e-10||!Number.isFinite(prior.heuristic))throw Error('current preview/score parity failed '+a.parentGameId);
  const f=h?await targetEndpointFeatures(obs,next,seat,plan,s.goal.unit,h,cfg):targetlessMissionFeatures(obs,next,seat,plan,s.goal.unit);
  // Negative-control hidden fields must not affect 5-vector or precursor diagnostics.
  const hidden=(v:Snapshot)=>{const x=structuredClone(v) as any;x.rosterSources={sentinel:'hidden'};if(x.missions)x.missions.privateChoices={...x.missions.privateChoices,[other(seat)]:{sentinel:'hidden'}};return x;};
  const hiddenF=h?await targetEndpointFeatures(hidden(obs),hidden(next),seat,plan,s.goal.unit,h,cfg):targetlessMissionFeatures(hidden(obs),hidden(next),seat,plan,s.goal.unit);
  if(canonicalJson(f)!==canonicalJson(hiddenF)||contentHash(obs)!==s.maskedObservationSha||f.features.length!==5||
   f.features.some(v=>!Number.isFinite(v)||Math.abs(v)>1+1e-9))throw Error('feature hidden invariance/source immutability failed');
  hiddenTests++;exact++;
  if(!h){
   const d=f.diagnostics as ReturnType<typeof targetlessMissionFeatures>['diagnostics'];
   const sourceEvidence=id===s.actualActionId?s.evidence.mission.actual:s.evidence.mission.alternative;
   if(f.features[0]!==0||f.features[1]!==0||canonicalJson(d.after.mission)!==canonicalJson(sourceEvidence))throw Error('targetless mission source evidence mismatch');
   missionThreatParity++; // same sealed fixed-denominator implementation, source coverage exact
  }
  alternatives.push({actionId:id,action,features:f.features,base:prior.heuristic,diagnostics:f.diagnostics,maskedPreviewSha:contentHash(masked)});
 }
 if(alternatives[0].actionId!==s.actualActionId||alternatives[1].actionId!==s.alternativeActionId)throw Error('action ID mismatch');
 const contrast=alternatives[1].features.map((v:number,i:number)=>v-alternatives[0].features[i]),
 relevant=h?contrast.slice(0,2):contrast.slice(3,5),
 expected=h?s.evidence.priorFeatureContrast:s.evidence.mission.contrast;
 if(!relevant.some((v:number)=>Math.abs(v)>1e-12))throw Error('fresh relevant feature contrast missing');
 if(h?canonicalJson(contrast.map(clip))!==canonicalJson(expected):relevant.some((v:number,i:number)=>Math.abs(v-expected[i])>1e-10))
  throw Error('pre-label selector feature contrast drift');
 const pair=[...alternatives].sort((x,y)=>y.base-x.base||x.actionId.localeCompare(y.actionId))[0].actionId;
 const legacy=await choosePracticeAction(obs,seat,{...cfg,style,roleAllocation:'legacy',budgetMs:parentPlan.budgetMs,maxSimulations:256});
 const gen=await choosePracticeAction(obs,seat,{...cfg,style,roleAllocation:'legacy',combatGeneration:'target-aware-v1',budgetMs:parentPlan.budgetMs,maxSimulations:256});
 const lid=legacy?contentHash(legacy.action):null,gid=gen?contentHash(gen.action):null,match=(id:string|null)=>alternatives.some(x=>x.actionId===id);
 rows.push({parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split,family:s.family,actor:seat,sourceVersion:s.sourceVersion,sourceMaskSha:s.maskedObservationSha,
 sourcePrefixSha:s.sourcePrefixSha,goal:s.goal,combatTarget:h,targetAwareOrigin:s.evidence.targetAware,
 controls:{recordedLegacy:s.actualActionId,generationOnlyPair:pair,generationOnlyActual:gid,actualMatched:match(gid),correctedLegacyActual:lid,legacyActualMatched:match(lid),
  generationElapsedMs:gen?.elapsedMs??null,generationFallback:gen?.fallback??null,generationSimulations:gen?.simulations??null,
  legacyElapsedMs:legacy?.elapsedMs??null,legacyFallback:legacy?.fallback??null,legacySimulations:legacy?.simulations??null},alternatives,featureContrast:contrast});
 console.log(JSON.stringify({parentGameId:a.parentGameId,split:a.split,family:s.family,featureContrast:contrast,generationMatched:match(gid),legacyMatched:match(lid)}));
}
for(const [p,h] of Object.entries({...selectorPlan.sourceHashes,...pins}))if(await fileSha(p)!==h)throw Error('source/runtime changed '+p);
const result={version:'contrast-curriculum-features-v1',selectionSha:selectionSHA,selectorPlanSha:sealed.planSha,selectorPlanFileSha:planSHA,selectionSummarySha:summarySHA,
 branchDeclarationSha:branchDeclarationSHA,splitSha:selectorPlan.sourceSplitSha,sourceHashes:pins,runtimeHashes:selectorPlan.sourceHashes,
 featureNames:TARGET_FEATURE_NAMES,featureSemantics:'same prior five raw bounded deltas; mission targetless attack and denial zero, same known threat denominator and actual mission coverage/task deltas',
 featureSourceSha:await fileSha('scripts/practice/contrast-curriculum-features-v1.ts'),rows,excluded,exactPreviews:exact,hiddenInvariance: hiddenTests,targetlessMissionProofs:missionThreatParity,noLabels:true,noFit:true};
const bytes=canonicalJson(result)+'\n',checksum=sha(bytes);
await mkdir(out,{recursive:true});await writeFile(join(out,'features.json'),bytes,{flag:'wx'});await writeFile(join(out,'features.json.sha256'),checksum+'\n',{flag:'wx'});
console.log(JSON.stringify({checksum,rows:rows.length,exactPreviews:exact,hiddenInvariance:hiddenTests,targetlessMissionProofs:missionThreatParity,
 generationMatched:rows.filter(r=>r.controls.actualMatched).length,legacyMatched:rows.filter(r=>r.controls.legacyActualMatched).length}));
