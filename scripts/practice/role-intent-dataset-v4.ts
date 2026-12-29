/** Disclosed-only role-aware intent V4 re-export. Historical real outcomes
 * remain immutable; current corrected engine independently previews each
 * legal action using the role-aware plan and a fixed balanced policy prior.
 * Not a fit, promotion, closed/pilot access or claim of new rollout strength. */
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import * as P from '@techlab/protocol';
import type {Snapshot,Seat,Command} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {createPracticeSplitManifest,readPracticeSplitManifest,writePracticeSplitManifest,type PracticeComparison,type PracticeParentAssignment,type PracticeOutcome} from '../../apps/server/practice/learning.ts';
import {canonicalJson,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {buildTurnPlan} from '../../apps/server/practice/strategy.ts';
import {evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {intentFeaturesFromPreview,INTENT_FEATURE_NAMES} from '../../apps/server/practice/intent-features-v3.ts';
import {decisionOwners,isPracticeAction} from '../../apps/server/practice/candidates.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';

type Action=Command['action'];
type Kind='v6'|'opportunity-v1'|'diversity-opportunity-v1'|'diversity-movement-opportunity-v1';
type Group=PracticeComparison&{provenance?:{source:Kind;sourceVersion:number;sourceAuditPath:string;sourceAuditSha256:string;endpointKind?:string;sampleSlot?:string}};
type RecordAudit={sourceVersion:number;sourceTapeSha256:string;observation:Snapshot;sampleSlot?:string;alternatives:{actionId:string;action:Action;features:number[];heuristic:number}[];
  groups:PracticeComparison[];diagnosis:{status:string;endpoint?:string};audit:{actionId:string;seed:number;status:string;endpoint:string;outcome?:PracticeOutcome;steps:Tape['entries']}[]};
type Parent=PracticeParentAssignment&{path:string;sha256:string;tape:Tape;canonicalTapeSha256:string;sourcePlan:string;sourcePlanSha256:string;historicalRuntime:string;style1:string;style2:string;learnerSeat?:Seat};
type Source={kind:Kind;path:string;sha256:string;record:RecordAudit;actor:Seat;parent:Parent;groups:Group[];historicalFeatureVersion:string;historicalReplayVerified:boolean;sourceStyle:string;opponentStyle:string;sourceDatasetSha256:string};
const VERSIONS={'role-aware-candidate':'practice-role-intent-v4',legacy:'practice-legacy-corrected-intent-v4'} as const;
const args=process.argv.slice(2),out=args.includes('--out')?args[args.indexOf('--out')+1]:'.practice-artifacts/role-intent-v4',
  legacyOut=args.includes('--legacy-out')?args[args.indexOf('--legacy-out')+1]:'.practice-artifacts/legacy-intent-v4';
if(out===legacyOut)throw Error('paired embeddings require distinct immutable output directories');
const cwd='.practice-artifacts',base=join(cwd,'intent-v3-combined'),v6=join(cwd,'league-v6'),strict=join(cwd,'opportunity-v1'),div=join(cwd,'diversity-v4');
const divCombat=join(cwd,'diversity-opportunity-v1'),divMove=join(cwd,'diversity-movement-opportunity-v1');
const sha=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex');
const read=async(path:string)=>JSON.parse(await readFile(path,'utf8'));
const fileSha=async(path:string)=>sha(await readFile(path));
const pathKey=(id:string)=>sha(id).slice(0,24);
const sourceHashes:Record<string,string>={};
async function pin(path:string,expected?:string){const actual=await fileSha(path);
  if(expected&&actual!==expected)throw Error('source SHA mismatch '+path);
  if(sourceHashes[path]&&sourceHashes[path]!==actual)throw Error('source changed '+path);
  sourceHashes[path]=actual;return read(path);}
async function pinData(dir:string,file:string,expected:string){
  const path=join(dir,file),x=await pin(path,expected);
  const side=join(dir,file+'.sha256'),sideBytes=await readFile(side);
  sourceHashes[side]=sha(sideBytes);if(sideBytes.toString().trim()!==expected)throw Error('dataset sidecar SHA mismatch '+path);
  if(x.closedGroupCount!==0||x.groups.some((g:Group)=>g.split==='closed'))throw Error('closed source forbidden');
  return x;
}
const sourceV3=await pinData(base,'dataset.json','af5aae71c661cd779578e23a9d9f25c0d1cde83e12eeac10e2708280f6457221');
const v3Plan=await pin(join(base,'plan.json'),'def2da0fda6d3901c6163e7d8ffdf040b7207cc4bdd60c42fdb0aacff9bdd576');
const v3Summary=await pin(join(base,'summary.json'),'30ead64a183c9087730cf047847baf32720269dd5020b867b965565cf8ada554');
if(v3Summary.groups!==114||v3Summary.exactReplayBranches!==308||v3Summary.excludedGroups!==0||
  v3Summary.datasetSha256!==sourceHashes[join(base,'dataset.json')])throw Error('V3 replay lineage inconsistent');
const v6Data=await pinData(v6,'examples.json','9d8b42766e339fb7ba662b183159704394a6e0f58408f15b576696eb82658c3b');
const v6Plan=await pin(join(v6,'plan.json'),'8ca13ea3cc5e1e3fe88a7633be7e5fb218dbe3e0375bd9d2b1ea0a0a23ee534c');
const strictData=await pinData(strict,'strict-comparisons.json','858777796c1db48f6232d54ebb644c5810b3cb73dde5ced176dc42c50d0b705f');
const strictSummary=await pin(join(strict,'strict-summary.json'));
const strictPlan=await pin(join(strict,'plan.json'));
if(strictSummary.planSha!==contentHash(strictPlan)||strictSummary.groups!==18||strictSummary.datasetSha256!==sourceHashes[join(strict,'strict-comparisons.json')])throw Error('strict source invalid');
const combatData=await pinData(divCombat,'comparisons.json','0de2cb5d0ab000f1d7d6c766a5a6961ce20beb5aca849156d5f04625bc1112fc');
const movementData=await pinData(divMove,'comparisons.json','c5190a5f626f1b97a705c397b5c7ea7367834b206761bfa811ada420e9bb0c4e');
const diversityPlan=await pin(join(div,'plan.json'));
const combatPlan=await pin(join(divCombat,'plan.json')),movementPlan=await pin(join(divMove,'plan.json'));
const combatSummary=await pin(join(divCombat,'summary.json')),movementSummary=await pin(join(divMove,'summary.json'));
for(const [summary,plan,data,dir,n] of [[combatSummary,combatPlan,combatData,divCombat,24],[movementSummary,movementPlan,movementData,divMove,12]] as const){
  if(summary.planSha!==contentHash(plan)||summary.datasetSha!==sourceHashes[join(dir,'comparisons.json')]||data.groups.length!==n||
    summary.groups!==n||summary.actualBranches!==n*2||summary.exactBranches!==n*2||plan.sourcePlanSha!==contentHash(diversityPlan))throw Error('diversity lineage mismatch '+dir);
}
const manifests=[base,v6,strict,div,divCombat,divMove];
for(const d of manifests)await pin(join(d,'split.json'));
const v6Manifest=readPracticeSplitManifest(join(v6,'split.json')),divManifest=readPracticeSplitManifest(join(div,'split.json'));
for(const d of [base,strict])if(readPracticeSplitManifest(join(d,'split.json')).sha256!==v6Manifest.sha256)throw Error('V6 split mismatch '+d);
for(const d of [divCombat,divMove])if(readPracticeSplitManifest(join(d,'split.json')).sha256!==divManifest.sha256)throw Error('diversity split mismatch '+d);
if(sourceV3.splitManifestSha256!==v6Manifest.sha256||v6Data.splitManifestSha256!==v6Manifest.sha256||
  strictData.splitManifestSha256!==v6Manifest.sha256||combatData.splitManifestSha256!==divManifest.sha256||movementData.splitManifestSha256!==divManifest.sha256)throw Error('dataset split hash mismatch');
const manifest=createPracticeSplitManifest([...v6Manifest.parents,...divManifest.parents]);
if(manifest.parents.length!==18||manifest.parents.some(p=>p.split==='closed'))throw Error('unexpected combined parent split');
const evaluatorSourceLineage=await pin(join(div,'training-lineage.json'));
if(evaluatorSourceLineage.schema!=='practice-training-lineage-v1'||evaluatorSourceLineage.splitManifestSha256!==divManifest.sha256||
  evaluatorSourceLineage.scenarios.length!==2)throw Error('diversity evaluator lineage mismatch');
for(const entry of evaluatorSourceLineage.scenarios){
  if(!divManifest.parents.some(p=>p.scenarioId===entry.scenarioId)||entry.sourcePlanPath!==join(div,'plan.json')||
    entry.sourcePreflightPath!==join(div,'preflight.json'))throw Error('unrecognized diversity lineage scenario');
  await pin(entry.sourcePlanPath,entry.sourcePlanSha256);await pin(entry.sourcePreflightPath,entry.sourcePreflightSha256);
}
const evaluatorLineage={schema:'practice-training-lineage-v1',splitManifestSha256:manifest.sha256,scenarios:evaluatorSourceLineage.scenarios};

const scenario=await loadPracticeScenario(),rulesVersion=scenario.config.rulesVersion;
for(const d of [sourceV3,v6Data,strictData,combatData,movementData])if(d.rulesVersion!==rulesVersion)throw Error('rules catalogue mismatch');
const runtimePaths=['scripts/practice/role-intent-dataset-v4.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts',
  'apps/server/practice/intent-features-v3.ts','apps/server/practice/candidates.ts','apps/server/practice/observation.ts',
  'apps/server/practice/simulator.ts','apps/server/practice/scenarios.ts','apps/server/practice/learning.ts','apps/server/practice/intent-model.ts',
  'apps/server/command-step.ts','apps/server/match.ts','apps/server/match-random.ts','apps/server/roster.ts','apps/server/army-reference.ts',
  'packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/sight.ts','packages/protocol/missions.ts',
  'data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json'];
const commit=rulesVersion.split(':').at(-1)!;
for(const faction of ['tyranids','emperors_children','necrons','space_marines'])runtimePaths.push('data/gdc-11th/'+commit+'/'+faction+'.json');
const currentRuntimeHashes=Object.fromEntries(await Promise.all(runtimePaths.map(async path=>[path,await fileSha(path)])));
const parentMap=new Map<string,Parent>();
const oldV6Labels=new Map<string,Group>([...v6Data.groups,...strictData.groups].map((g:Group)=>[g.id,g]));
for(const a of v6Plan.assignments){
  const path=join(v6,'games',pathKey(a.id)+'.json'),raw=await pin(path),{sha256,...body}=raw;
  if(raw.assignmentId!==a.id||raw.planFingerprint!==v6Plan.fingerprint||contentHash(body)!==sha256||
    raw.content.status!=='finished'||raw.content.illegal||contentHash(raw.content.tape)!==raw.content.tapeSha256)
    throw Error('V6 parent integrity mismatch '+a.id);
  const rival=v6Plan.opponents.find((x:any)=>x.id===a.opponentId);
  if(!rival)throw Error('unknown opponent');
  const incumbent=v6Plan.incumbent.style;
  parentMap.set(a.parentGameId,{parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split,path,sha256:sourceHashes[path],
    tape:raw.content.tape,canonicalTapeSha256:raw.content.tapeSha256,sourcePlan:join(v6,'plan.json'),
    sourcePlanSha256:sourceHashes[join(v6,'plan.json')],historicalRuntime:'v6 source fingerprint '+v6Plan.fingerprint,
    style1:a.learnerSeat===1?incumbent:rival.style,style2:a.learnerSeat===2?incumbent:rival.style,learnerSeat:a.learnerSeat});
}
for(const a of diversityPlan.assignments){
  const path=join(div,a.parentGameId+'.json'),raw=await pin(path);
  if(canonicalJson(raw.row.assignment)!==canonicalJson(a)||!raw.row.finished||raw.row.illegal||!raw.row.exactReplay||!raw.replay.ok||
    raw.replay.steps!==raw.tape.entries.length||contentHash(raw.tape)!==raw.row.tapeSha)throw Error('diversity parent integrity mismatch '+a.parentGameId);
  parentMap.set(a.parentGameId,{parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split,path,sha256:sourceHashes[path],
    tape:raw.tape,canonicalTapeSha256:raw.row.tapeSha,sourcePlan:join(div,'plan.json'),sourcePlanSha256:sourceHashes[join(div,'plan.json')],
    historicalRuntime:diversityPlan.frozenRuntimeCommit,style1:'balanced',style2:a.style});
}
for(const p of manifest.parents){const parent=parentMap.get(p.parentGameId);if(!parent||parent.scenarioId!==p.scenarioId||parent.split!==p.split)throw Error('parent metadata mismatch');}
const sources:Source[]=[];
function validateBinding(r:RecordAudit,parent:Parent,actor:Seat,groups:Group[],rawStyle?:string){
  if(!r.observation||!groups.length||r.diagnosis.status!=='verified-comparison'||r.groups.length!==groups.length||
    r.sourceVersion<1||r.sourceVersion-1>parent.tape.entries.length||actor!==1&&actor!==2)
    throw Error('incomplete source decision '+parent.parentGameId);
  const prefix={...parent.tape,entries:parent.tape.entries.slice(0,r.sourceVersion-1)};
  if(contentHash(prefix)!==r.sourceTapeSha256||parent.tape.entries[r.sourceVersion-1]?.actor!==actor)throw Error('source prefix/actor mismatch');
  const style=actor===1?parent.style1:parent.style2;
  if(rawStyle&&rawStyle!==style)throw Error('source acting style mismatch');
  if(r.observation.rosterSources||r.observation.setup?.privateFormations?.[actor===1?2:1]||
    r.observation.missions?.privateChoices?.[actor===1?2:1]||r.observation.missions?.privateDispositions?.[actor===1?2:1])
    throw Error('unmasked source observation');
  for(const g of groups){
    if(g.parentGameId!==parent.parentGameId||g.scenarioId!==parent.scenarioId||g.split!==parent.split||g.rulesVersion!==rulesVersion)
      throw Error('source group parent/rules/split mismatch '+g.id);
    const raw=r.groups.find(x=>x.id===g.id);
    if(!raw||raw.seed!==g.seed||raw.decisionId!==g.decisionId||g.alternatives.length!==raw.alternatives.length)
      throw Error('source group missing or changed '+g.id);
    for(const a of g.alternatives){
      const orig=raw.alternatives.find(x=>x.actionId===a.actionId),alt=r.alternatives.find(x=>x.actionId===a.actionId);
      const audited=r.audit.filter(x=>x.actionId===a.actionId&&x.seed===g.seed);
      if(!orig||!alt||!a.outcome||canonicalJson(orig.outcome)!==canonicalJson(a.outcome)||orig.heuristic!==a.heuristic||
        contentHash(alt.action)!==a.actionId||audited.length!==1||audited[0].status!=='complete'||
        canonicalJson(audited[0].outcome)!==canonicalJson(a.outcome)||audited[0].steps.length<1||
        audited[0].steps[0].actor!==actor||contentHash(audited[0].steps[0].action)!==a.actionId||
        audited[0].endpoint!==(a.outcome.terminal?'terminal':'opponent-turn-end')||
        !/^[a-f0-9]{64}$/.test(audited[0].steps.at(-1)!.digest))throw Error('source alternative or real label mismatch '+g.id);
    }
  }
}
const v3ByDecision=new Map<string,Group[]>();
for(const g of sourceV3.groups as Group[]){
  const p=g.provenance,old=oldV6Labels.get(g.id);
  if(!p||!old||!['v6','opportunity-v1'].includes(p.source)||old.alternatives.length!==g.alternatives.length||
    g.alternatives.some(a=>!old.alternatives.some(b=>b.actionId===a.actionId&&b.heuristic===a.heuristic&&canonicalJson(b.outcome)===canonicalJson(a.outcome))))
    throw Error('historical V3 source outcome changed '+g.id);
  const key=g.parentGameId+':'+g.decisionId,rows=v3ByDecision.get(key)??[];rows.push(g);v3ByDecision.set(key,rows);
}
for(const groups of v3ByDecision.values()){
  const p=groups[0].provenance!,parent=parentMap.get(groups[0].parentGameId)!;
  if(groups.some(g=>canonicalJson(g.provenance)!==canonicalJson(p)))throw Error('V3 source provenance mismatch');
  const path=p.sourceAuditPath,expectedPath=p.source==='v6'?join(v6,'comparisons',pathKey(v6Plan.assignments.find((a:any)=>a.parentGameId===parent.parentGameId).id)+'.json'):
    join(strict,v6Plan.assignments.find((a:any)=>a.parentGameId===parent.parentGameId).id+'.audit.json');
  if(path!==expectedPath)throw Error('unexpected V3 audit path');
  const raw=await pin(path,p.sourceAuditSha256);
  let r:RecordAudit,actor=parent.learnerSeat!;
  if(p.source==='v6'){
    const {sha256,...body}=raw;
    if(contentHash(body)!==sha256||raw.planFingerprint!==v6Plan.fingerprint)throw Error('V6 audit checkpoint mismatch');
    r=raw.content.comparisons.find((x:RecordAudit)=>x.sourceVersion===p.sourceVersion&&x.groups.some(g=>g.id===groups[0].id));
  }else{
    const accepted=strictSummary.accepted.find((a:any)=>a.id===raw.selection.assignment.id);
    if(!accepted||contentHash(raw)!==accepted.auditSha||!raw.row.complete||raw.row.verified!==raw.row.branches)throw Error('strict source audit not accepted');
    r=raw.result;actor=raw.selection.actor;
    if(r.sourceVersion!==raw.selection.sourceVersion||r.sourceTapeSha256!==raw.selection.sourceTapeSha256||canonicalJson(r.observation)!==canonicalJson(raw.selection.observation))throw Error('strict source observation mismatch');
  }
  if(!r)throw Error('V3 source record missing');
  const evidence=v3Summary.auditRows.find((row:any)=>row.source===p.source&&row.decisionId===groups[0].decisionId&&row.parent===parent.parentGameId);
  if(!evidence||evidence.status!=='complete'||evidence.branches!==r.audit.length||evidence.commands!==r.audit.reduce((n,a)=>n+a.steps.length,0))throw Error('previous exact branch replay evidence missing');
  validateBinding(r,parent,actor,groups);
  sources.push({kind:p.source,path,sha256:sourceHashes[path],record:r,actor,parent,groups,historicalFeatureVersion:sourceV3.featureVersion,
    historicalReplayVerified:true,sourceStyle:actor===1?parent.style1:parent.style2,opponentStyle:actor===1?parent.style2:parent.style1,
    sourceDatasetSha256:sourceHashes[join(base,'dataset.json')]});
}
for(const [kind,dir,data,summary] of [['diversity-opportunity-v1',divCombat,combatData,combatSummary],
  ['diversity-movement-opportunity-v1',divMove,movementData,movementSummary]] as const){
  const allowed=new Map<string,Group>(data.groups.map((g:Group)=>[g.id,g]));
  for(const row of summary.results){
    if(!row.complete||row.exact!==row.branches||row.branches<2)throw Error('diversity comparison not fully exact');
    const parent=parentMap.get(row.parent)!;
    if(!parent||parent.split!==row.split)throw Error('diversity row parent mismatch');
    const path=join(dir,row.parent+(kind==='diversity-opportunity-v1'?'-seat-'+row.actor:'')+'.audit.json');
    const raw=await pin(path),r:RecordAudit=raw.result;
    if(canonicalJson(raw.row)!==canonicalJson(row)||raw.selection.actor!==row.actor||r.sourceVersion!==raw.selection.sourceVersion||
      r.sourceTapeSha256!==raw.selection.sourceTapeSha256||canonicalJson(r.observation)!==canonicalJson(raw.selection.observation)||
      raw.selection.assignment.parentGameId!==row.parent||raw.selection.assignment.split!==row.split||
      row.exact!==r.audit.length||row.commands!==r.audit.reduce((n,a)=>n+a.steps.length,0))throw Error('diversity exact source audit mismatch '+path);
    const parentEvidence=summary.parentRows.find((p:any)=>p.assignment.parentGameId===row.parent);
    if(!parentEvidence?.admitted||parentEvidence.verified!==parentEvidence.expected||parentEvidence.verified!==parent.tape.entries.length)throw Error('diversity parent exact evidence missing '+row.parent);
    const groups=r.groups.map(g=>allowed.get(g.id)!);
    if(groups.some(g=>!g))throw Error('diversity audit outside admitted dataset');
    validateBinding(r,parent,row.actor,groups,raw.selection.execution?.style);
    sources.push({kind,path,sha256:sourceHashes[path],record:r,actor:row.actor,parent,groups,historicalFeatureVersion:data.featureVersion,
      historicalReplayVerified:true,sourceStyle:row.actor===1?parent.style1:parent.style2,opponentStyle:row.actor===1?parent.style2:parent.style1,
      sourceDatasetSha256:sourceHashes[join(dir,'comparisons.json')]});
  }
}
const sourceIDs=sources.flatMap(s=>s.groups.map(g=>g.id));
const expectedIDs=[...sourceV3.groups,...combatData.groups,...movementData.groups].map(g=>g.id);
if(expectedIDs.length!==150||new Set(sourceIDs).size!==150||sourceIDs.length!==150||expectedIDs.some(id=>!sourceIDs.includes(id)))throw Error('unaccounted source groups');
const decisionKeys=sources.map(s=>s.parent.parentGameId+':'+s.actor+':'+s.record.sourceVersion);
if(new Set(decisionKeys).size!==decisionKeys.length)throw Error('duplicate sampled decision across source sets');
if(args.includes('--verify-only')){
  console.log(JSON.stringify({status:'source-verified-no-feature-extraction',parents:manifest.parents.length,
    groups:sourceIDs.length,decisions:sources.length,splitManifestSha256:manifest.sha256,
    exactHistoricalBranches:sources.reduce((n,s)=>n+s.record.audit.length,0),
    exactHistoricalCommands:sources.reduce((n,s)=>n+s.record.audit.reduce((a,b)=>a+b.steps.length,0),0),
    evaluatorLineage}));
  process.exit(0);
}

const plannerSeed=0x50524143,style='balanced' as const;
const modes=['role-aware-candidate','legacy'] as const;
type Mode=typeof modes[number];
const outputs:Record<Mode,string>={'role-aware-candidate':out,legacy:legacyOut};
const lineageParents=manifest.parents.map(p=>{
  const x=parentMap.get(p.parentGameId)!;return {...p,parentTapePath:x.path,parentTapeFileSha256:x.sha256,
    parentTapeCanonicalSha256:x.canonicalTapeSha256,sourcePlanPath:x.sourcePlan,sourcePlanSha256:x.sourcePlanSha256,
    historicalRuntime:x.historicalRuntime,sourceStyleSeat1:x.style1,sourceStyleSeat2:x.style2,sourceRunDisclosed:true};
});
const lineageDecisions=sources.map(s=>({source:s.kind,parentGameId:s.parent.parentGameId,scenarioId:s.parent.scenarioId,split:s.parent.split,
  sourceVersion:s.record.sourceVersion,actor:s.actor,sourceAuditPath:s.path,sourceAuditSha256:s.sha256,sourceTapePrefixSha256:s.record.sourceTapeSha256,
  lastPrefixDigest:s.parent.tape.entries[s.record.sourceVersion-2]?.digest,maskedObservationSha256:contentHash(s.record.observation),
  sourceStyle:s.sourceStyle,sourceOpponentStyle:s.opponentStyle,sourceDatasetSha256:s.sourceDatasetSha256,
  historicalFeatureVersion:s.historicalFeatureVersion,historicalExactReplayVerified:true,groupIds:s.groups.map(g=>g.id),
  continuations:s.record.audit.map(a=>({actionId:a.actionId,seed:a.seed,endpoint:a.endpoint,status:a.status,commands:a.steps.length,
    historicalTraceSha256:contentHash(a.steps),finalDigest:a.steps.at(-1)?.digest}))}));
const commonPlan={version:'practice-paired-role-legacy-intent-v4-export',featureNames:INTENT_FEATURE_NAMES,
  rulesVersion,plannerSeed,style,splitManifestSha256:manifest.sha256,sourceHashes,currentRuntimeHashes,
  purpose:'disclosed V6 + strict opportunity + diversity combat + diversity movement only; no fit or independent evaluation',
  labelPolicy:'historical real VP/win/lossDiff outcomes exact-replayed under historical engines; retain unchanged. No new outcome or auxiliary tie labels',
  featurePolicy:'current corrected engine; fixed balanced heuristic prior per allocator and same independently legal masked preview; original actor/rival styles preserved as provenance',
  exclusionPolicy:'exclude all seeds for a decision from BOTH embeddings only if current engine preview/ownership/shape mismatch or either feature/prior unavailable; fail export if any historical source integrity mismatch. No filtering by ties, VP, win or old prior quality.',
  sourceGroups:sourceIDs.length,sourceDecisions:sources.length,sourceParents:manifest.parents.length,
  pairedAssessment:{purpose:'fair subsequent disclosed-development fit, not independent admission',
    incumbent:'corrected legacy heuristic prior (not role-aware prior, not old uncorrected V2/V3 model)',
    priorModes:modes,fitGrid:{caps:[.5,1,2],l2:[.01,.1],epochs:100,learningRate:.15,normalizeTrainOnly:true,boundedResidual:'heuristic + cap*tanh(residual), clamp12'},
    labels:'terminal win; otherwise exact historical opponent-turn-end VP diff; material separately reported, ties not fabricated',
    nomination:'fit same preregistered grid separately per embedding on train parents only. Include corrected legacy no-residual control and role no-residual control. Compare all on identical disclosed validation groups. Require terminal regret no worse than corrected legacy incumbent, then strictly lower short VP regret or equal short VP regret and strictly higher informative pairwise accuracy. Rank eligible by short VP regret, pairwise accuracy, informative optimal choice, smaller cap, stronger l2; prefer corrected legacy allocation on final tie. Record both no-model controls and all fitted grid points. No fit or nomination performed during this extraction. Any independent validation requires a new sealed roster/seed pool.'}};
for(const mode of modes){
  const dir=outputs[mode];
  await mkdir(dir,{recursive:true});
  await writeFile(join(dir,'plan.json'),canonicalJson({...commonPlan,featureVersion:VERSIONS[mode],roleAllocation:mode,pairedOutput:outputs[mode==='legacy'?'role-aware-candidate':'legacy']})+'\n',{flag:'wx'});
  writePracticeSplitManifest(join(dir,'split.json'),manifest);
  await writeFile(join(dir,'training-lineage.json'),canonicalJson(evaluatorLineage)+'\n',{flag:'wx'});
  const lineage={version:'practice-intent-v4-lineage',scope:'disclosed-training-validation-only',featureVersion:VERSIONS[mode],
    sourceHashes,currentRuntimeHashes,splitManifestSha256:manifest.sha256,parents:lineageParents,decisions:lineageDecisions,
    history:'older real branch outcomes independently replayed before current gameplay fixes; current engine is used for legal feature preview only. Historical outcomes off-policy (legacy allocator, varied styles).'};
  await writeFile(join(dir,'lineage.json'),canonicalJson(lineage)+'\n',{flag:'wx'});
}
type ExportGroup=Omit<PracticeComparison,'alternatives'>&{alternatives:{actionId:string;features:number[];heuristic:number;outcome:PracticeOutcome}[];provenance:Record<string,unknown>};
const groups:Record<Mode,ExportGroup[]>={'role-aware-candidate':[],legacy:[]};
const excluded:{source:Kind;parentGameId:string;decisionId:string;groupIds:string[];reason:string}[]=[];
const changes:Record<Mode,{source:Kind;split:string;decisionId:string;changedPriorOrder:boolean;maxPriorDelta:number;meanAbsPriorDelta:number;
  oldV3Comparable:boolean;changedFeatureCoordinates:number;comparedFeatureCoordinates:number;newTargets:string[]}[]>={'role-aware-candidate':[],legacy:[]};
const pairedChanges:{source:Kind;split:string;decisionId:string;roleVsLegacyPriorOrderChanged:boolean;maxPriorDelta:number;meanAbsPriorDelta:number;
  changedFeatureCoordinates:number;comparedFeatureCoordinates:number;rolePlanAssignments:string[];legacyPlanAssignments:string[]}[]=[];
const near=(a:number,b:number)=>Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b));
type Measurement={features:number[];heuristic:number};
for(const s of sources){
  const r=s.record,observation=observePlayer(r.observation,s.actor);
  if(canonicalJson(observation)!==canonicalJson(r.observation))throw Error('source observation not idempotently masked');
  const plans=Object.fromEntries(modes.map(mode=>[mode,buildTurnPlan(observation,s.actor,undefined,style,mode)])) as Record<Mode,ReturnType<typeof buildTurnPlan>>;
  const measured:Record<Mode,Map<string,Measurement>>={'role-aware-candidate':new Map(),legacy:new Map()};
  let reason:string|undefined;
  try{
    const common={layouts:scenario.layouts,missionPack:scenario.missionPack,style,plannerSeed};
    if(!decisionOwners(observation,common).includes(s.actor))throw Error('current corrected engine does not grant decision to recorded seat');
    for(const alt of r.alternatives){
      const action=P.command.shape.action.parse(alt.action);
      if(!isPracticeAction(action))throw Error('current practice boundary rejects action');
      const beforeHash=contentHash(observation);
      const next=withEvaluationSeed(plannerSeed,()=>applyAction(structuredClone(observation),[],s.actor,action,
        common.layouts,common.missionPack).state);
      const nextHash=contentHash(next);
      for(const mode of modes){
        const options={...common,roleAllocation:mode,plan:plans[mode]},prior=evaluatePracticeCandidate(observation,s.actor,action,options);
        if(contentHash(prior.next)!==nextHash||!Number.isFinite(prior.heuristic))throw Error('current '+mode+' heuristic preview mismatch');
        const x=intentFeaturesFromPreview(observation,next,s.actor,action,plans[mode]);
        if(canonicalJson(x.featureNames)!==canonicalJson(INTENT_FEATURE_NAMES)||x.features.length!==INTENT_FEATURE_NAMES.length||
          x.features.some(n=>!Number.isFinite(n)||n<-1-1e-9||n>1+1e-9)||contentHash(observation)!==beforeHash||contentHash(next)!==nextHash)
          throw Error('intent feature schema/invariance mismatch '+mode);
        measured[mode].set(alt.actionId,{features:x.features,heuristic:prior.heuristic});
      }
    }
  }catch(error){reason=String(error);}
  if(reason||s.groups.some(g=>g.alternatives.some(a=>modes.some(mode=>!measured[mode].has(a.actionId))))){
    excluded.push({source:s.kind,parentGameId:s.parent.parentGameId,decisionId:s.groups[0].decisionId,groupIds:s.groups.map(g=>g.id),reason:reason??'missing paired intent preview'});
    console.log(JSON.stringify({source:s.kind,parent:s.parent.parentGameId,sourceVersion:r.sourceVersion,status:'excluded-both',reason}));continue;
  }
  const old=s.groups[0].alternatives;
  const rank=(rows:typeof old,mode:Mode|'historical')=>rows.slice().sort((a,b)=>
    (mode==='historical'?b.heuristic-a.heuristic:measured[mode].get(b.actionId)!.heuristic-measured[mode].get(a.actionId)!.heuristic)||a.actionId.localeCompare(b.actionId)).map(a=>a.actionId);
  const targetList=(mode:Mode)=>plans[mode].assignments.map(a=>a.unit+':'+a.task+':'+(a.objective??a.targetUnit??'-'));
  for(const mode of modes){
    for(const g of s.groups){
      groups[mode].push({id:g.id,parentGameId:g.parentGameId,scenarioId:g.scenarioId,rulesVersion:g.rulesVersion,generatorVersion:g.generatorVersion,
        opponentVersion:g.opponentVersion,split:g.split,decisionId:g.decisionId,seed:g.seed,
        alternatives:g.alternatives.map(a=>({actionId:a.actionId,...measured[mode].get(a.actionId)!,outcome:a.outcome!})),
        provenance:{source:s.kind,sourceVersion:r.sourceVersion,actor:s.actor,sourceAuditPath:s.path,sourceAuditSha256:s.sha256,
          sourceTapePrefixSha256:r.sourceTapeSha256,sourceDatasetSha256:s.sourceDatasetSha256,historicalFeatureVersion:s.historicalFeatureVersion,
          historicalActingStyle:s.sourceStyle,historicalOpponentStyle:s.opponentStyle,currentStyle:style,currentRoleAllocation:mode,
          sourceReplayVerified:true,historicalEndpoint:r.diagnosis.endpoint??r.audit[0].endpoint}});
    }
    const deltas=old.map(a=>Math.abs(a.heuristic-measured[mode].get(a.actionId)!.heuristic));
    const compare=s.historicalFeatureVersion==='practice-intent-prototype-v3';let changed=0,compared=0;
    if(compare)for(const a of old)for(let i=0;i<a.features.length;i++){compared++;if(!near(a.features[i],measured[mode].get(a.actionId)!.features[i]))changed++;}
    changes[mode].push({source:s.kind,split:s.parent.split,decisionId:s.groups[0].decisionId,changedPriorOrder:canonicalJson(rank(old,'historical'))!==canonicalJson(rank(old,mode)),
      maxPriorDelta:Math.max(...deltas),meanAbsPriorDelta:deltas.reduce((n,x)=>n+x,0)/deltas.length,
      oldV3Comparable:compare,changedFeatureCoordinates:changed,comparedFeatureCoordinates:compared,newTargets:targetList(mode)});
  }
  const deltas=old.map(a=>Math.abs(measured['role-aware-candidate'].get(a.actionId)!.heuristic-measured.legacy.get(a.actionId)!.heuristic));
  let changed=0,compared=0;
  for(const a of old)for(let i=0;i<INTENT_FEATURE_NAMES.length;i++){compared++;if(!near(measured['role-aware-candidate'].get(a.actionId)!.features[i],measured.legacy.get(a.actionId)!.features[i]))changed++;}
  pairedChanges.push({source:s.kind,split:s.parent.split,decisionId:s.groups[0].decisionId,
    roleVsLegacyPriorOrderChanged:canonicalJson(rank(old,'role-aware-candidate'))!==canonicalJson(rank(old,'legacy')),
    maxPriorDelta:Math.max(...deltas),meanAbsPriorDelta:deltas.reduce((n,x)=>n+x,0)/deltas.length,
    changedFeatureCoordinates:changed,comparedFeatureCoordinates:compared,rolePlanAssignments:targetList('role-aware-candidate'),legacyPlanAssignments:targetList('legacy')});
  console.log(JSON.stringify({source:s.kind,parent:s.parent.parentGameId,sourceVersion:r.sourceVersion,status:'complete-paired',groups:s.groups.length,priorOrderChanged:pairedChanges.at(-1)?.roleVsLegacyPriorOrderChanged}));
}
for(const mode of modes){
  const covered=[...groups[mode].map(g=>g.id),...excluded.flatMap(x=>x.groupIds)];
  if(covered.length!==150||new Set(covered).size!==150)throw Error('unaccounted feature conversion '+mode);
  groups[mode].sort((a,b)=>a.id.localeCompare(b.id));
}
// Prove both data outputs have the same ordered IDs, exact labels and split.
const exactLabels=(gs:ExportGroup[])=>gs.map(g=>({id:g.id,parentGameId:g.parentGameId,scenarioId:g.scenarioId,split:g.split,seed:g.seed,alternatives:g.alternatives.map(a=>({actionId:a.actionId,outcome:a.outcome}))}));
if(canonicalJson(exactLabels(groups.legacy))!==canonicalJson(exactLabels(groups['role-aware-candidate'])))throw Error('paired dataset outcomes diverged');
const pairedLabelSha256=contentHash(exactLabels(groups.legacy));
for(const [path,hash] of Object.entries({...sourceHashes,...currentRuntimeHashes}))if(await fileSha(path)!==hash)throw Error('source/runtime changed during conversion '+path);
const label=(a:{outcome:PracticeOutcome})=>a.outcome.terminal?a.outcome.win:a.outcome.vpDiff;
const dataHashes:Partial<Record<Mode,string>>={};
for(const mode of modes){
  const dir=outputs[mode],dataset={version:'practice-'+(mode==='legacy'?'legacy-corrected':'role')+'-intent-comparisons-v4',
    featureVersion:VERSIONS[mode],featureNames:INTENT_FEATURE_NAMES,rulesVersion,splitManifestSha256:manifest.sha256,
    parents:manifest.parents,groups:groups[mode],excluded,closedGroupCount:0};
  const bytes=canonicalJson(dataset)+'\n',datasetSha256=sha(bytes);
  await writeFile(join(dir,'dataset.json'),bytes,{flag:'wx'});
  await writeFile(join(dir,'dataset.json.sha256'),datasetSha256+'\n',{flag:'wx'});
  dataHashes[mode]=datasetSha256;
}
for(const mode of modes){
  const dir=outputs[mode],rows=groups[mode],c=changes[mode];
  const counts=Object.fromEntries((['v6','opportunity-v1','diversity-opportunity-v1','diversity-movement-opportunity-v1'] as const).map(source=>[source,
    Object.fromEntries(['train','validation'].map(split=>{
      const gs=rows.filter(g=>g.split===split&&g.provenance.source===source);return [split,{groups:gs.length,informative:gs.filter(g=>new Set(g.alternatives.map(label)).size>1).length,
        parents:new Set(gs.map(g=>g.parentGameId)).size,alternatives:gs.reduce((n,g)=>n+g.alternatives.length,0)}];
    }))]));
  const paired={pairedLabelSha256,dataHashes,changedPriorOrderDecisions:pairedChanges.filter(x=>x.roleVsLegacyPriorOrderChanged).length,
    changedFeatureCoordinates:pairedChanges.reduce((n,x)=>n+x.changedFeatureCoordinates,0),
    comparedFeatureCoordinates:pairedChanges.reduce((n,x)=>n+x.comparedFeatureCoordinates,0),changes:pairedChanges};
  await writeFile(join(dir,'paired-comparison.json'),canonicalJson(paired)+'\n',{flag:'wx'});
  const summary={version:'practice-paired-intent-v4-summary',featureVersion:VERSIONS[mode],roleAllocation:mode,datasetSha256:dataHashes[mode],
    splitManifestSha256:manifest.sha256,planSha256:await fileSha(join(dir,'plan.json')),lineageSha256:await fileSha(join(dir,'lineage.json')),
    trainingLineageSha256:await fileSha(join(dir,'training-lineage.json')),pairedComparisonSha256:await fileSha(join(dir,'paired-comparison.json')),
    pairedLabelSha256,groups:rows.length,excludedGroups:excluded.flatMap(x=>x.groupIds).length,
    sourceGroupCount:150,sourceDecisions:sources.length,sourceParents:18,
    historicalReplayBranches:sources.reduce((n,s)=>n+s.record.audit.length,0),
    historicalReplayCommands:sources.reduce((n,s)=>n+s.record.audit.reduce((sum,a)=>sum+a.steps.length,0),0),
    counts,excluded,changes:c,changedHistoricalPriorOrderDecisions:c.filter(x=>x.changedPriorOrder).length,
    comparedOldV3FeatureCoordinates:c.reduce((n,x)=>n+x.comparedFeatureCoordinates,0),
    changedOldV3FeatureCoordinates:c.reduce((n,x)=>n+x.changedFeatureCoordinates,0),noFit:true,auxiliaryLabels:false};
  await writeFile(join(dir,'summary.json'),canonicalJson(summary)+'\n',{flag:'wx'});
  console.log(JSON.stringify({mode,groups:summary.groups,excluded:summary.excludedGroups,counts,
    datasetSha256:summary.datasetSha256,splitManifestSha256:manifest.sha256,planSha256:summary.planSha256,
    lineageSha256:summary.lineageSha256,trainingLineageSha256:summary.trainingLineageSha256,pairedLabelSha256,
    historicalReplayBranches:summary.historicalReplayBranches,priorChanged:summary.changedHistoricalPriorOrderDecisions,
    comparedFeatureCoordinates:summary.comparedOldV3FeatureCoordinates,changedFeatureCoordinates:summary.changedOldV3FeatureCoordinates,
    pairedChangedPriorOrderDecisions:paired.changedPriorOrderDecisions,pairedChangedFeatureCoordinates:paired.changedFeatureCoordinates,
    pairedComparedFeatureCoordinates:paired.comparedFeatureCoordinates}));
}
