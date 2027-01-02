/** Standalone disclosed-only intent dataset export. This does not train,
 * promote, read closed/pilot evaluation, or alter the frozen policy. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,canonicalJson,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {analyzeArmy} from '../../apps/server/practice/strategy.ts';
import {evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest,readPracticeSplitManifest,type PracticeComparison,type PracticeParentAssignment,type PracticeOutcome} from '../../apps/server/practice/learning.ts';
import {evaluateIntentFeaturesV3,INTENT_FEATURE_NAMES,INTENT_FEATURE_VERSION} from './intent-features-v3.ts';
import type {Seat,Snapshot,Command} from '@techlab/protocol';

type Action=Command['action'];
type Assignment=PracticeParentAssignment&{id:string;learnerSeat:Seat;seed:number};
type Provenance={source:'v6'|'opportunity-v1';sampleSlot:string;sourceVersion:number;sourceAuditPath:string;sourceAuditSha256:string;endpointKind:string};
type ExportGroup=Omit<PracticeComparison,'alternatives'>&{alternatives:{actionId:string;features:number[];heuristic:number;outcome:PracticeOutcome}[];provenance:Provenance};
type SourceAudit={sourceVersion:number;sourceTapeSha256:string;sampleSlot?:string;observation:Snapshot;
  alternatives:Array<{actionId:string;action:Action;features:number[];heuristic:number}>;
  groups:PracticeComparison[];audit:Array<{actionId:string;seed:number;status:string;endpoint:string;outcome?:PracticeOutcome;steps:Tape['entries']}>;
  diagnosis:{status:string;endpoint?:string}};
const args=process.argv.slice(2),opt=(name:string,defaultValue='')=>args.includes('--'+name)?args[args.indexOf('--'+name)+1]:defaultValue;
const dir=opt('v6','.practice-artifacts/league-v6'),out=opt('out','.practice-artifacts/intent-v3-v6');
const baseExport=opt('base-export'),opportunity=opt('opportunity');
if(!!baseExport!==!!opportunity)throw Error('combined export requires both --base-export and --opportunity');
const sha=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex');
const read=async(path:string)=>JSON.parse(await readFile(path,'utf8'));
const fileSha=async(path:string)=>sha(await readFile(path));
const pathKey=(id:string)=>sha(id).slice(0,24);
const scenario=await loadPracticeScenario(),league=await read(join(dir,'plan.json'));
const rulesVersion=scenario.config.rulesVersion,plannerSeed=0x50524143;
if(league.rulesVersion!==rulesVersion||league.assignments.some((a:Assignment)=>a.split!=='train'&&a.split!=='validation'))throw Error('non-disclosed or incompatible source plan');
const assignments:Assignment[]=league.assignments;
const parentManifest=createPracticeSplitManifest(assignments.map(({parentGameId,scenarioId,split})=>({parentGameId,scenarioId,split})));
if(readPracticeSplitManifest(join(dir,'split.json')).sha256!==parentManifest.sha256)throw Error('parent split mismatch');
const examples=await read(join(dir,'examples.json'));
if(examples.closedGroupCount!==0||examples.groups.some((g:PracticeComparison)=>g.split==='closed')||examples.rulesVersion!==rulesVersion||
  examples.splitManifestSha256!==parentManifest.sha256||(await readFile(join(dir,'examples.json.sha256'),'utf8')).trim()!==await fileSha(join(dir,'examples.json')))throw Error('source dataset provenance mismatch');
const scripts=['scripts/practice/intent-dataset-v3.ts','scripts/practice/intent-features-v3.ts',
  'apps/server/practice/observation.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts',
  'apps/server/practice/candidates.ts','apps/server/practice/simulator.ts','apps/server/practice/scenarios.ts',
  'apps/server/practice/learning.ts','apps/server/practice/league.ts','apps/server/match.ts','apps/server/command-step.ts',
  'apps/server/match-random.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/sight.ts',
  'data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json'];
const v6Inputs=[join(dir,'plan.json'),join(dir,'examples.json'),join(dir,'examples.json.sha256'),join(dir,'split.json'),join(dir,'source-provenance.json'),
  ...assignments.flatMap(a=>[join(dir,'games',pathKey(a.id)+'.json'),join(dir,'comparisons',pathKey(a.id)+'.json')])];
let strictGroups:PracticeComparison[]|undefined,strictAuditFiles:string[]=[], strictAccepted=new Map<string,{id:string;split:string;auditSha:string}>();
if(opportunity){
  const strictSummary=await read(join(opportunity,'strict-summary.json'));
  const raw=await read(join(opportunity,'strict-comparisons.json'));
  strictGroups=raw.groups;
  if(!Array.isArray(strictGroups)||strictGroups.some(g=>g.split==='closed'||g.rulesVersion!==rulesVersion)||
    raw.closedGroupCount!==0||raw.splitManifestSha256!==parentManifest.sha256||
    strictSummary.groups!==strictGroups.length||
    strictSummary.datasetSha256!==await fileSha(join(opportunity,'strict-comparisons.json'))||
    strictSummary.datasetSha256!==(await readFile(join(opportunity,'strict-comparisons.json.sha256'),'utf8')).trim()||
    strictSummary.planSha!==contentHash(await read(join(opportunity,'plan.json')))||
    readPracticeSplitManifest(join(opportunity,'split.json')).sha256!==parentManifest.sha256)
      throw Error('bad strict opportunity group/manifest/hash');
  // Accepted IDs and exact hashes are the strict collector's predeclared
  // admission boundary; don't read a rejected or unlisted audit.
  if(!Array.isArray(strictSummary.accepted))throw Error('strict summary missing admitted IDs');
  for(const entry of strictSummary.accepted){
    if(strictAccepted.has(entry.id)||!assignments.some(a=>a.id===entry.id&&a.split===entry.split))throw Error('duplicate or invalid strict admitted assignment');
    strictAccepted.set(entry.id,entry);
  }
  const assignmentIds=new Set(strictGroups.map(g=>assignments.find(a=>a.parentGameId===g.parentGameId)?.id));
  if(assignmentIds.has(undefined)||assignmentIds.size!==strictAccepted.size||[...assignmentIds].some(id=>!strictAccepted.has(id!)))
    throw Error('strict opportunity accepted set differs from admitted labels');
  strictAuditFiles=[...strictAccepted.keys()].sort().map(id=>join(opportunity,id+'.audit.json'));
  for(const [id,entry] of strictAccepted)if(entry.auditSha!==contentHash(await read(join(opportunity,id+'.audit.json'))))
    throw Error('strict admitted audit checksum mismatch '+id);
}
const opportunityInputs=opportunity?[join(opportunity,'strict-summary.json'),join(opportunity,'strict-comparisons.json'),join(opportunity,'strict-comparisons.json.sha256'),join(opportunity,'plan.json'),join(opportunity,'split.json'),...strictAuditFiles]:[];
const baseInputs=baseExport?[join(baseExport,'dataset.json'),join(baseExport,'dataset.json.sha256'),join(baseExport,'split.json'),join(baseExport,'plan.json'),join(baseExport,'summary.json')]:[];
const sources=[...scripts,...v6Inputs,...opportunityInputs,...baseInputs];
const sourceHashes=Object.fromEntries(await Promise.all(sources.map(async path=>[path,await fileSha(path)])));
const plan={version:'practice-intent-export-v3',featureVersion:INTENT_FEATURE_VERSION,featureNames:INTENT_FEATURE_NAMES,
  purpose:'disclosed V6 and strict opportunity audits; no closed/pilot; no model training',rulesVersion,plannerSeed,
  style:league.incumbent.style,splitManifestSha256:parentManifest.sha256,sourceHashes,baseExport:baseExport||null,opportunity:opportunity||null,
  outcomeFields:['vpDiff','lossDiff','terminal','win'],baselinePrior:'exact source heuristic; compare with independent v2 feature parity',
  exclusionRule:'exclude whole decision for unsupported/illegal/missing feature parity only; fail export on source integrity, replay or label mismatch; never exclude by observed outcome or tie'};
await mkdir(out,{recursive:true});
await writeFile(join(out,'plan.json'),canonicalJson(plan)+'\n',{flag:'wx'});
writePracticeSplitManifest(join(out,'split.json'),parentManifest);
const exported:ExportGroup[]=[];
const excluded:Array<{source:string;decisionId:string;groupIds:string[];reason:string}>=[];
const auditRows:Array<{source:string;decisionId:string;parent:string;groups:number;branches:number;commands:number;status:string;reason?:string}>=[];
const vp=(s:Snapshot,seat:Seat)=>{const p=s.scores?.[seat];return(p?.primary??0)+(p?.secondary??0)+(p?.battleReady??0);};
const other=(s:Seat):Seat=>s===1?2:1;
const relativeMaterial=(s:Snapshot,seat:Seat)=>analyzeArmy(s,seat).reduce((n,u)=>n+u.value,0)-analyzeArmy(s,other(seat)).reduce((n,u)=>n+u.value,0);
const near=(x:number,y:number)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=1e-8*Math.max(1,Math.abs(x),Math.abs(y));
const sameNumbers=(a:number[],b:number[])=>a.length===b.length&&a.every((v,i)=>near(v,b[i]));
function assertGroup(g:PracticeComparison,assignment:Assignment){
  if(g.parentGameId!==assignment.parentGameId||g.scenarioId!==assignment.scenarioId||g.split!==assignment.split||g.rulesVersion!==rulesVersion)
    throw Error('group parent/rules/split mismatch '+g.id);
}
function checkpoint(raw:any,assignment:Assignment){
  const {sha256,...body}=raw;
  if(raw.assignmentId!==assignment.id||raw.planFingerprint!==league.fingerprint||contentHash(body)!==sha256)
    throw Error('immutable source checkpoint integrity mismatch '+assignment.id);
  return raw.content;
}
async function auditedSource(assignment:Assignment,audits:{record:SourceAudit;path:string;source:Provenance['source']}[],allowed:Map<string,PracticeComparison>){
  const parentPath=join(dir,'games',pathKey(assignment.id)+'.json');
  const parent=checkpoint(await read(parentPath),assignment);
  if(parent.status!=='finished'||parent.illegal||contentHash(parent.tape)!==parent.tapeSha256)throw Error('parent source not complete '+assignment.id);
  const tape: Tape=parent.tape,sim=new PracticeSimulator(scenario.config,tape.initial);
  let cursor=0;
  for(const {record:r,path,source} of audits.sort((a,b)=>a.record.sourceVersion-b.record.sourceVersion)){
    const prefix=r.sourceVersion-1;
    if(prefix<cursor||prefix>tape.entries.length)throw Error('source version outside tape');
    while(cursor<prefix){
      const e=tape.entries[cursor++],event=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
      if(contentHash(event.after)!==e.digest||canonicalJson(event.vp)!==canonicalJson(e.vp))throw Error('parent replay divergence '+assignment.id+':'+cursor);
    }
    if(sim.version!==r.sourceVersion||contentHash(sim.tape())!==r.sourceTapeSha256||
      canonicalJson(sim.observe(assignment.learnerSeat))!==canonicalJson(r.observation))throw Error('sample source snapshot/tape mismatch '+assignment.id);
    const admitted=r.groups.filter(g=>allowed.has(g.id));
    if(!admitted.length)continue;
    if(admitted.length!==r.groups.length||r.diagnosis.status!=='verified-comparison')throw Error('partial decision or incomplete diagnosis admitted');
    if(admitted.some(g=>canonicalJson(allowed.get(g.id))!==canonicalJson(g)))throw Error('source labels differ from admitted immutable dataset');
    for(const g of admitted)assertGroup(g,assignment);
    const seat=assignment.learnerSeat,view=sim.observe(seat),origin=sim.snapshot(),decisionId=admitted[0].decisionId;
    const row={source,decisionId,parent:assignment.parentGameId,groups:admitted.length,branches:0,commands:0,status:'complete'};
    const measured=new Map<string,{features:number[];heuristic:number}>();
    let reason:string|undefined;
    // Features are extracted from only the current observation and fixed
    // preview stream, before reading actual branch outcomes below.
    try{
      for(const alt of r.alternatives){
        if(contentHash(alt.action)!==alt.actionId)throw Error('action hash mismatch');
        const options={layouts:scenario.layouts,missionPack:scenario.missionPack,style:league.incumbent.style,plannerSeed};
        const parity=evaluatePracticeCandidate(view,seat,alt.action,options);
        if(!sameNumbers(parity.features,alt.features)||!near(parity.heuristic,alt.heuristic))throw Error('V2 source feature/heuristic parity mismatch');
        const result=evaluateIntentFeaturesV3(view,seat,alt.action,options);
        measured.set(alt.actionId,{features:result.features,heuristic:alt.heuristic});
      }
    }catch(error){reason=String(error);}
    // Validate complete source outcomes even if the new feature extractor
    // cannot represent a decision; provenance and legality do not depend on labels.
    for(const g of admitted){
      for(const alt of g.alternatives){
        const match=r.audit.filter(a=>a.actionId===alt.actionId&&a.seed===g.seed);
        if(match.length!==1||match[0].status!=='complete'||!alt.outcome||canonicalJson(match[0].outcome)!==canonicalJson(alt.outcome))
          throw Error('missing/invalid admitted continuation '+g.id);
        const branch=sim.fork(g.seed),trace=match[0];
        if(!trace.steps.length||trace.steps[0].actor!==seat||contentHash(trace.steps[0].action)!==alt.actionId)throw Error('branch does not start at compared action');
        let lastBefore=origin,lastAfter=origin;
        for(const [index,e] of trace.steps.entries()){
          const event=await branch.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
          if(contentHash(event.after)!==e.digest||canonicalJson(event.vp)!==canonicalJson(e.vp))throw Error('exact continuation divergence '+g.id+':'+index);
          lastBefore=event.before;lastAfter=event.after;
        }
        const end=branch.snapshot(),vpDiff=vp(end,seat)-vp(end,other(seat)),lossDiff=relativeMaterial(end,seat)-relativeMaterial(origin,seat);
        if(vpDiff!==alt.outcome.vpDiff||!near(lossDiff,alt.outcome.lossDiff)||!!end.finished!==!!alt.outcome.terminal)
          throw Error('replayed outcome mismatch '+g.id);
        const targetRound=origin.active===other(seat)||origin.firstPlayer===seat?origin.round:origin.round+1;
        if(end.finished){if(trace.endpoint!=='terminal'||alt.outcome.win!==(vpDiff>0?1:vpDiff<0?0:.5))throw Error('terminal endpoint mismatch');}
        else if(trace.endpoint!=='opponent-turn-end'||lastBefore.active!==other(seat)||lastBefore.round!==targetRound||lastBefore.phase!==4||
          !(lastAfter.active!==lastBefore.active||lastAfter.round!==lastBefore.round))throw Error('short endpoint mismatch '+g.id);
        row.branches++;row.commands+=trace.steps.length;
      }
    }
    if(reason||admitted.some(g=>g.alternatives.some(a=>!measured.has(a.actionId)))){
      const missing=reason??'missing feature representation';
      excluded.push({source,decisionId,groupIds:admitted.map(g=>g.id),reason:missing});
      auditRows.push({...row,status:'excluded',reason:missing});
    }else{
      for(const g of admitted){
        const alternatives=g.alternatives.map(a=>({actionId:a.actionId,...measured.get(a.actionId)!,outcome:a.outcome!}));
        exported.push({...g,alternatives,provenance:{source,sampleSlot:r.sampleSlot??'strict-opportunity',
          sourceVersion:r.sourceVersion,sourceAuditPath:path,sourceAuditSha256:sourceHashes[path],endpointKind:r.diagnosis.endpoint??r.audit[0].endpoint}});
      }
      auditRows.push(row);
    }
    console.log(JSON.stringify({source,assignment:assignment.id,slot:r.sampleSlot,decisionId,branches:row.branches,commands:row.commands,status:reason?'excluded':'complete',reason}));
  }
  // Verify the entire original parent tape, even after its last sample.
  while(cursor<tape.entries.length){
    const e=tape.entries[cursor++],event=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
    if(contentHash(event.after)!==e.digest||canonicalJson(event.vp)!==canonicalJson(e.vp))throw Error('parent replay divergence '+assignment.id+':'+cursor);
  }
  if(!sim.finished||contentHash(sim.tape())!==parent.tapeSha256)throw Error('parent terminal replay mismatch '+assignment.id);
}
if(baseExport){
  // Reuse the already replay-verified immutable base export; no training
  // label/feature recomputation or silent replacement. Verify lineage.
  const base=await read(join(baseExport,'dataset.json')),bp=await read(join(baseExport,'plan.json')),bs=await read(join(baseExport,'summary.json'));
  if(base.featureVersion!==INTENT_FEATURE_VERSION||canonicalJson(base.featureNames)!==canonicalJson(INTENT_FEATURE_NAMES)||base.rulesVersion!==rulesVersion||
    base.splitManifestSha256!==parentManifest.sha256||base.groups.some((g:ExportGroup)=>g.provenance.source!=='v6')||
    (await readFile(join(baseExport,'dataset.json.sha256'),'utf8')).trim()!==sourceHashes[join(baseExport,'dataset.json')]||
    bs.datasetSha256!==sourceHashes[join(baseExport,'dataset.json')])throw Error('base V3 export incompatible or corrupt');
  // The exporting script itself may now include strict source support; every
  // runtime/feature source and original V6 input must still match exactly.
  for(const path of [...scripts.filter(p=>p!=='scripts/practice/intent-dataset-v3.ts'),...v6Inputs])
    if(bp.sourceHashes[path]!==sourceHashes[path])throw Error('base V3 provenance changed '+path);
  exported.push(...base.groups);excluded.push(...base.excluded);auditRows.push(...bs.auditRows);
  const strictMap=new Map(strictGroups!.map(g=>[g.id,g]));
  if(strictMap.size!==strictGroups!.length)throw Error('duplicate strict group IDs');
  for(const path of strictAuditFiles){
    const raw=await read(path),assignment=assignments.find(a=>a.id===raw.selection.assignment.id);
    if(!assignment||!strictAccepted.has(assignment.id)||canonicalJson(raw.selection.assignment)!==canonicalJson(assignment)||raw.row?.verified!==raw.row?.branches||!Number.isInteger(raw.row?.branches)||raw.row.branches<2||raw.row?.complete!==true)throw Error('strict source not verified/complete '+path);
    await auditedSource(assignment,[{record:raw.result,path,source:'opportunity-v1'}],strictMap);
  }
}else{
  const allowed=new Map<string,PracticeComparison>(examples.groups.map((g:PracticeComparison)=>[g.id,g]));
  for(const assignment of assignments){
    const path=join(dir,'comparisons',pathKey(assignment.id)+'.json');
    const content=checkpoint(await read(path),assignment);
    const records:SourceAudit[]=content.comparisons;
    await auditedSource(assignment,records.filter(r=>r.groups.some(g=>allowed.has(g.id))).map(record=>({record,path,source:'v6'})),allowed);
  }
}
const expected=new Set<string>([...examples.groups.map((g:PracticeComparison)=>g.id),...strictGroups?.map(g=>g.id)??[]]);
const covered=[...exported.map(g=>g.id),...excluded.flatMap(x=>x.groupIds)];
if(covered.length!==new Set(covered).size||covered.length!==expected.size||covered.some(id=>!expected.has(id)))
  throw Error('unaccounted/duplicate source comparison labels');
for(const [path,expectedHash] of Object.entries(sourceHashes))if(await fileSha(path)!==expectedHash)throw Error('source changed during export '+path);
exported.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
const dataset={version:'practice-intent-comparisons-v3',featureVersion:INTENT_FEATURE_VERSION,featureNames:INTENT_FEATURE_NAMES,rulesVersion,
  splitManifestSha256:parentManifest.sha256,parents:parentManifest.parents,groups:exported,excluded,closedGroupCount:0};
const bytes=canonicalJson(dataset)+'\n',datasetSha256=sha(bytes);
await writeFile(join(out,'dataset.json'),bytes,{flag:'wx'});
await writeFile(join(out,'dataset.json.sha256'),datasetSha256+'\n',{flag:'wx'});
const label=(a:ExportGroup['alternatives'][number])=>a.outcome.terminal?a.outcome.win:a.outcome.vpDiff;
const summary={version:dataset.version,datasetSha256,splitManifestSha256:parentManifest.sha256,groups:exported.length,excludedGroups:excluded.flatMap(x=>x.groupIds).length,
  sourceCounts:Object.fromEntries(['v6','opportunity-v1'].map(source=>[source,Object.fromEntries(['train','validation'].map(split=>{
    const rows=exported.filter(g=>g.provenance.source===source&&g.split===split);
    return [split,{groups:rows.length,informative:rows.filter(g=>new Set(g.alternatives.map(label)).size>1).length,
      parents:new Set(rows.map(g=>g.parentGameId)).size,alternatives:rows.reduce((n,g)=>n+g.alternatives.length,0)}];
  }))])),
  exactReplayBranches:auditRows.reduce((n,a)=>n+a.branches,0),exactReplayCommands:auditRows.reduce((n,a)=>n+a.commands,0),auditRows,excluded};
await writeFile(join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({groups:summary.groups,excluded:summary.excludedGroups,sourceCounts:summary.sourceCounts,datasetSha256,exactReplayCommands:summary.exactReplayCommands}));
