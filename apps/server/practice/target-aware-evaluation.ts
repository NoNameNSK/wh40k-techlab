/** Independent deterministic generation admission; no training, no search,
 * no policy reruns during replay. Historical learned/role envelopes unchanged. */
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {type Seat} from '@techlab/protocol';
import {loadAnyPracticeModel,isTargetAwareGenerationPolicy,type PracticeTargetAwareGenerationPolicy} from './intent-model.ts';
import {artifactFingerprint as sha,canonicalEvaluationJSON as canonical,evaluationFingerprint as fingerprint,type TargetAwareGenerationDescriptor,type EvaluationAssignment,type EvaluationLineage,type EvaluationManifest,type DecisionTiming} from './evaluation.ts';
import {PracticeSimulator,contentHash,canonicalJson,type Action,type Tape,type PracticeConfig} from './simulator.ts';
import {type PracticeDecision} from './policy.ts';
export const TARGET_POLICY_COPY='target-aware-policy.json',TARGET_DESIGN_COPY='target-aware-design-evidence.json',
  TARGET_SPLIT_DIR='target-aware-design-split',TARGET_PLAN_COPY='target-aware-nomination-plan.json',TARGET_SUMMARY_COPY='target-aware-nomination-summary.json';
export const TARGET_DESIGN_SPLIT_SHA='7ee4b06cdf49140e5bae14e26130dd65d0b15894c7264d01008cbaa12fc6135c',
  TARGET_DESIGN_SPLIT_FILE_SHA='51e513ddfb5c026c879e59483d1845c9221675fe52c3e5ed1d39e3fa3519b70c',
  TARGET_DESIGN_LINEAGE_FILE_SHA='933a29b9aa117d3a65c8e7a4fcc2c1fec84e353cb54ebeb69680dd38220d00cf',
  TARGET_SCREEN_PLAN_SHA='336218e9290a38915a16228aa3148bc00d98ba0191d3c0fe043c2ba8b249f6eb',
  TARGET_SCREEN_SUMMARY_SHA='a6d3ceefef5436109556281569b46c66fe15132d207f486406ef8ea211b34298';
export type TargetDesignLineage={training:EvaluationLineage;validation:EvaluationLineage;splitManifestSha256:string};
export function targetAwareDescriptor(m:PracticeTargetAwareGenerationPolicy):TargetAwareGenerationDescriptor{
  return {version:m.version,featureVersion:m.featureVersion,roleAllocation:m.roleAllocation,combatGeneration:m.combatGeneration,
    artifactSplitManifestSha256:m.splitManifestSha256,designEvidenceSha256:m.designEvidenceSha256,
    strategySha256:m.strategySha256,candidatesSha256:m.candidatesSha256,policySha256:m.policySha256};
}
export function verifyTargetAwareDesignEvidence(bytes:Buffer,m:PracticeTargetAwareGenerationPolicy,lineage:TargetDesignLineage,planBytes:Buffer,summaryBytes:Buffer,splitBytes:Buffer,sidecarBytes:Buffer){
  if(sha(bytes)!==m.designEvidenceSha256)throw Error('Target-aware design evidence SHA256 mismatch');
  if(sha(planBytes)!==TARGET_SCREEN_PLAN_SHA||sha(summaryBytes)!==TARGET_SCREEN_SUMMARY_SHA||
    sha(splitBytes)!==TARGET_DESIGN_SPLIT_FILE_SHA||sha(sidecarBytes)!==TARGET_DESIGN_LINEAGE_FILE_SHA)
    throw Error('Target-aware disclosed nomination/source split artifact SHA256 mismatch');
  const e=JSON.parse(bytes.toString('utf8')),plan=JSON.parse(planBytes.toString('utf8')),summary=JSON.parse(summaryBytes.toString('utf8'));
  const body={schema:'techlab-target-aware-design-evidence/v1',kind:'deterministic-target-aware-generation-policy-design-not-trained-model',
    rulesVersion:m.rulesVersion,splitManifestSha256:m.splitManifestSha256,strategySha256:m.strategySha256,candidatesSha256:m.candidatesSha256,policySha256:m.policySha256,
    roleAllocation:m.roleAllocation,combatGeneration:m.combatGeneration,lineage,nominationPlanSha256:TARGET_SCREEN_PLAN_SHA,nominationSummarySha256:TARGET_SCREEN_SUMMARY_SHA,
    closedInputsRead:false,disclosedOutcomesRead:true,modelFittingPerformed:false};
  if(canonical(e)!==canonical(body)||plan.sourceHashes?.['apps/server/practice/strategy.ts']!==m.strategySha256||
    plan.sourceHashes?.['apps/server/practice/candidates.ts']!==m.candidatesSha256||
    plan.sourceHashes?.['apps/server/practice/policy.ts']!=='338fd852a6e6e91b6ac2e5f587a80da9b8d28eaf3f8f56d40f8c824a75fa7e8b'||
    m.policySha256!=='d42c46ffded4418b6255d1057a057bc19d3aa136ee95a8cdded81859c2fcad35'||m.splitManifestSha256!==TARGET_DESIGN_SPLIT_SHA||lineage.splitManifestSha256!==TARGET_DESIGN_SPLIT_SHA||
    lineage.training.parentGameIds.length!==20||lineage.validation.parentGameIds.length!==36||
    new Set([...lineage.training.scenarioKeys,...lineage.validation.scenarioKeys]).size!==7||
    lineage.training.parentGameIds.some(id=>id.startsWith('soft-combat-v1-'))||lineage.validation.parentGameIds.filter(id=>id.startsWith('soft-combat-v1-')).length!==16||
    summary.passes!==true||summary.disposition!=='nomination only, independent check required'||summary.planSha!==contentHash(plan)||
    !Array.isArray(summary.results)||summary.results.length!==16||summary.results.some((r:any)=>r.finished!==true||r.exactReplay!==true||r.illegal!==0||r.actualTerminal!==true)||
    canonical(summary.results.map((r:any)=>r.assignment))!==canonical(plan.assignments))
    throw Error('Target-aware design evidence incompatible with deterministic policy, disclosed nomination or exact lineage');
}
type TargetExecution={kind:string;candidatePolicy:string;targetAwareGeneration?:TargetAwareGenerationDescriptor;targetAwareArtifactSha256?:string;targetAwareDesignEvidenceSha256?:string};
export function checkTargetAwareArtifact(dir:string,manifest:Pick<EvaluationManifest,'candidate'|'rulesVersion'>&Partial<Pick<EvaluationManifest,'trainingLineage'|'validationLineage'>>,execution:TargetExecution):PracticeTargetAwareGenerationPolicy|undefined{
  const policy=join(dir,TARGET_POLICY_COPY),design=join(dir,TARGET_DESIGN_COPY),splitDir=join(dir,TARGET_SPLIT_DIR),plan=join(dir,TARGET_PLAN_COPY),summary=join(dir,TARGET_SUMMARY_COPY),pin=manifest.candidate.targetAwareGeneration;
  if(!pin){
    if(execution.candidatePolicy==='target-aware-heuristic'||execution.targetAwareGeneration!==undefined||execution.targetAwareArtifactSha256!==undefined||execution.targetAwareDesignEvidenceSha256!==undefined||
      [policy,design,splitDir,plan,summary].some(existsSync))throw Error('Unbound deterministic target-aware artifacts or execution mode');
    return;
  }
  if(execution.kind!=='closed'||execution.candidatePolicy!=='target-aware-heuristic'||execution.targetAwareArtifactSha256!==manifest.candidate.fingerprint||
    execution.targetAwareDesignEvidenceSha256!==pin.designEvidenceSha256||canonical(execution.targetAwareGeneration??null)!==canonical(pin)||
    !manifest.trainingLineage||!manifest.validationLineage)
    throw Error('Target-aware artifact/manifest execution mode mismatch');
  const m=loadAnyPracticeModel(policy,{rulesVersion:manifest.rulesVersion,sha256:manifest.candidate.fingerprint});
  if(!isTargetAwareGenerationPolicy(m)||canonical(targetAwareDescriptor(m))!==canonical(pin))throw Error('Target-aware strict loaded descriptor mismatch');
  verifyTargetAwareDesignEvidence(readFileSync(design),m,{training:manifest.trainingLineage,validation:manifest.validationLineage,splitManifestSha256:m.splitManifestSha256},
    readFileSync(plan),readFileSync(summary),readFileSync(join(splitDir,'split.json')),readFileSync(join(splitDir,'training-lineage.json')));
  return m;
}
export interface TargetAwareDecisionRecord {seat:Seat;version:number;action:Action;observationSha256:string;mode?:'legacy'|'target-aware-v1';allocation?:'legacy'|'role-aware-candidate';fallback:boolean;selectedTargetAware:boolean;reason:string;residual:boolean}
export interface TargetAwareDecisionAudit {schema:'techlab-target-aware-generation-decisions/v1';candidateSeat:Seat;artifactSha256:string;descriptor:TargetAwareGenerationDescriptor;records:TargetAwareDecisionRecord[];candidateTargetAwareDecisions:number;incumbentLegacyDecisions:number;selectedTargetAwareDecisions:number;fingerprint:string}
const marker=(reason:string)=>reason.startsWith('experimental target-aware ');
export function captureTargetAwareDecision(sim:PracticeSimulator,seat:Seat,d:PracticeDecision):TargetAwareDecisionRecord{
  return {seat,version:sim.version,action:structuredClone(d.action),observationSha256:contentHash(sim.observe(seat)),mode:d.combatGenerationUsed,allocation:d.roleAllocationUsed,
    fallback:d.fallback,selectedTargetAware:marker(d.explanation[0]??''),reason:d.explanation[0]??'',
    residual:d.intentScored!==undefined||d.intentFallback!==undefined||d.intentResidual!==undefined||d.intentFeatures!==undefined};
}
export function makeTargetAwareDecisionAudit(records:TargetAwareDecisionRecord[],candidateSeat:Seat,m:PracticeTargetAwareGenerationPolicy):TargetAwareDecisionAudit{
 const body={schema:'techlab-target-aware-generation-decisions/v1' as const,candidateSeat,artifactSha256:m.sha256,descriptor:targetAwareDescriptor(m),records,
   candidateTargetAwareDecisions:records.filter(d=>d.seat===candidateSeat&&d.mode==='target-aware-v1').length,
   incumbentLegacyDecisions:records.filter(d=>d.seat!==candidateSeat&&d.mode==='legacy').length,
   selectedTargetAwareDecisions:records.filter(d=>d.selectedTargetAware).length};
 return {...body,fingerprint:fingerprint(body)};
}
export function checkTargetAwareDecisionAudit(a:TargetAwareDecisionAudit|undefined,assignment:EvaluationAssignment,tape:Tape,m:PracticeTargetAwareGenerationPolicy,expected:{candidate:readonly DecisionTiming[];incumbent:readonly DecisionTiming[];illegal:number}):string|undefined{
  if(!a||a.candidateSeat!==assignment.candidateSeat||a.artifactSha256!==assignment.candidate.fingerprint||m.sha256!==assignment.candidate.fingerprint||
    canonical(assignment.candidate.targetAwareGeneration??null)!==canonical(targetAwareDescriptor(m))||!Array.isArray(a.records))
    throw Error('Missing target-aware decision audit or assignment/descriptor mismatch');
  if(canonical(a)!==canonical(makeTargetAwareDecisionAudit(a.records,a.candidateSeat,m)))throw Error('Target-aware decision audit fingerprint/count mismatch');
  const accepted=tape.entries.length-2,records=a.records;
  if(accepted<0||tape.entries.slice(0,2).some(e=>e.action.type!=='setRoster')||records.length!==expected.candidate.length+expected.incumbent.length||
    records.length!==accepted+expected.illegal||!Number.isSafeInteger(expected.illegal)||expected.illegal<0||expected.illegal>1||
    records.filter(d=>d.seat===a.candidateSeat).length!==expected.candidate.length||records.filter(d=>d.seat!==a.candidateSeat).length!==expected.incumbent.length)
    throw Error('Target-aware decision audit count differs from raw decision/tape count');
  let ci=0,ii=0;
  for(const [i,d] of records.entries()){
    if(!d||Object.keys(d).sort().join(',')!=='action,allocation,fallback,mode,observationSha256,reason,residual,seat,selectedTargetAware,version'||
      d.version!==i+3||(d.seat!==1&&d.seat!==2)||!/^([a-f0-9]{64})$/.test(d.observationSha256)||typeof d.fallback!=='boolean'||
      typeof d.reason!=='string'||!d.reason||typeof d.residual!=='boolean'||typeof d.selectedTargetAware!=='boolean'||!d.action||typeof d.action.type!=='string'||
      (i<accepted&&(canonical(d.action)!==canonical(tape.entries[i+2].action)||d.seat!==tape.entries[i+2].actor)))
      throw Error('Target-aware decision audit command sequence mismatch');
    const isCandidate=d.seat===a.candidateSeat,raw=isCandidate?expected.candidate[ci++]:expected.incumbent[ii++];
    if(!raw||raw.fallback!==d.fallback)throw Error('Target-aware decision fallback differs from raw result');
    if(d.mode!==(isCandidate?'target-aware-v1':'legacy')||d.allocation!=='legacy'||d.residual||
      d.selectedTargetAware!==marker(d.reason)||d.selectedTargetAware&&(!isCandidate||d.action.type!=='reformUnit'))
      return 'Target-aware decision mode/allocation/residual/selected marker mismatch';
  }
  if(!a.candidateTargetAwareDecisions||!a.incumbentLegacyDecisions)return 'Target-aware decision audit lacks actual candidate/legacy decisions';
}
export async function replayTargetAwareDecisionTape(config:PracticeConfig,tape:Tape,a:TargetAwareDecisionAudit){
  if(config.rulesVersion!==tape.rulesVersion)throw Error('Incompatible rules version');
  const sim=new PracticeSimulator(config,tape.initial);
  for(const [i,e] of tape.entries.entries())try{
    if(i>=2&&a.records[i-2]?.observationSha256!==contentHash(sim.observe(e.actor)))return {ok:false as const,step:i+1,reason:'target-aware pre-decision observation mismatch'};
    const event=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
    if(contentHash(event.after)!==e.digest||canonicalJson(event.vp)!==canonicalJson(e.vp))return {ok:false as const,step:i+1,reason:'snapshot or source VP differs'};
  }catch(error){return {ok:false as const,step:i+1,reason:String(error)};}
  const rejected=a.records[tape.entries.length-2];
  if(rejected&&rejected.observationSha256!==contentHash(sim.observe(rejected.seat)))return {ok:false as const,step:tape.entries.length+1,reason:'target-aware rejected-command observation mismatch'};
  return {ok:true as const,steps:tape.entries.length,snapshot:sim.snapshot(),metrics:sim.metrics()};
}
