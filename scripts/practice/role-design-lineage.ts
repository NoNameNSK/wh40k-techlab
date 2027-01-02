/** Design provenance for the deterministic role allocator; no fitting,
 * no closed-pool files, no match outcomes. Only sealed training splits and
 * disclosed comparison plan metadata. Run from repository root. */
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {artifactFingerprint,canonicalEvaluationJSON} from '../../apps/server/practice/evaluation.ts';
import {createPracticeSplitManifest,readPracticeSplitManifest,writePracticeSplitManifest,type PracticeParentAssignment} from '../../apps/server/practice/learning.ts';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {trainingLineageFromSplit} from '../../apps/server/practice/evaluation-runner.ts';

const out=process.argv.includes('--out')?process.argv[process.argv.indexOf('--out')+1]:'.practice-artifacts/role-design-v1';
if(!out)throw Error('Missing output directory');
const V6='.practice-artifacts/league-v6/split.json';
const D4='.practice-artifacts/diversity-v4/split.json';
const D4_PROOF='.practice-artifacts/diversity-v4/training-lineage.json';
const ROLE='.practice-artifacts/role-candidate/comparison-r2/plan.json';
const sources=[
  {path:V6,sha256:'9f455a27ae9a9b6aa2f2b860c159b94ca2b50d883344f7973f7f306eea9ddb52'},
  {path:D4,sha256:'0103b8930039ba617140d28c97f5a780cf91d44b6f2b0c6767555fbaaba476b7'},
  {path:D4_PROOF,sha256:'1f72c02cad231cb77c50e336e18067c5793c89713d3357b4c6da3c4bfa204d75'},
  {path:ROLE,sha256:'4d5f62203912a7d3faf2ba652493a08cf41e69d0f1d330eb48e540ad1fb0c044'},
] as const;
const bytes=new Map<string,Buffer>();
for(const source of sources){
  const data=await readFile(source.path);
  if(artifactFingerprint(data)!==source.sha256)throw Error('Pinned design source changed: '+source.path);
  bytes.set(source.path,data);
}
const base=await loadPracticeScenario(),v6=readPracticeSplitManifest(V6),d4=readPracticeSplitManifest(D4);
const d4Proof=JSON.parse(bytes.get(D4_PROOF)!.toString('utf8'));
const rolePlan=JSON.parse(bytes.get(ROLE)!.toString('utf8'));
const strategySha256=artifactFingerprint(await readFile('apps/server/practice/strategy.ts'));
const baseScenarioSha=artifactFingerprint(await readFile('apps/server/practice/scenarios.ts'));
const v6Provenance=JSON.parse(await readFile('.practice-artifacts/league-v6/source-provenance.json','utf8'));
if(v6.parents.some(p=>p.scenarioId!==base.id||p.split==='closed')||d4.parents.some(p=>p.split==='closed')||
   d4Proof.schema!=='practice-training-lineage-v1'||d4Proof.splitManifestSha256!==d4.sha256||
   rolePlan.version!=='role-allocation-disclosed-ablation-v1'||rolePlan.scenarioId!==base.id||
   rolePlan.rulesVersion!==base.config.rulesVersion||rolePlan.sourceHashes['apps/server/practice/strategy.ts']!==strategySha256||
   rolePlan.sourceHashes['apps/server/practice/scenarios.ts']!==baseScenarioSha||
   v6Provenance.fingerprints?.['apps/server/practice/scenarios.ts']!==baseScenarioSha)
  throw Error('Design lineage scenario, source or split mismatch');
const prescribed=[{id:'R1',seats:{1:'role-aware-candidate',2:'legacy'},seed:52731},{id:'R2',seats:{1:'legacy',2:'role-aware-candidate'},seed:60650}];
if(canonicalEvaluationJSON(rolePlan.assignments)!==canonicalEvaluationJSON(prescribed))
  throw Error('Disclosed role comparison assignments changed');
const roleParents:PracticeParentAssignment[]=prescribed.map(a=>({parentGameId:'role-comparison-r2-'+a.id,scenarioId:base.id,split:'train'}));
const split=createPracticeSplitManifest([...v6.parents,...d4.parents,...roleParents]);
await mkdir(out,{recursive:true});
const write=async(name:string,value:unknown)=>{
  const path=join(out,name),data=canonicalEvaluationJSON(value)+'\n';
  if(existsSync(path)){if(await readFile(path,'utf8')!==data)throw Error('Immutable design artifact differs '+path);}
  else await writeFile(path,data,{flag:'wx'});
  return artifactFingerprint(data);
};
writePracticeSplitManifest(join(out,'split.json'),split);
const sidecarSha=await write('training-lineage.json',{schema:'practice-training-lineage-v1',splitManifestSha256:split.sha256,scenarios:d4Proof.scenarios});
const provenanceSha=await write('source-provenance.json',{fingerprints:{'apps/server/practice/scenarios.ts':baseScenarioSha}});
const lineage=await trainingLineageFromSplit(join(out,'split.json'));
const design={schema:'techlab-role-design-evidence/v1',kind:'deterministic-role-policy-design-not-trained-model',
  rulesVersion:base.config.rulesVersion,allocation:'role-aware-candidate',splitManifestSha256:split.sha256,strategySha256,
  sources,originalSplitSha256:v6.sha256,diversitySplitSha256:d4.sha256,
  roleComparisonPlanAssignments:prescribed,roleComparisonParents:roleParents,sidecarSha256:sidecarSha,sourceProvenanceSha256:provenanceSha,
  lineage,closedInputsRead:false,matchOutcomesRead:false,modelFittingPerformed:false};
const designEvidenceSha256=await write('design-evidence.json',design);
console.log(JSON.stringify({out,splitManifestSha256:split.sha256,splitFileSha256:artifactFingerprint(await readFile(join(out,'split.json'))),
  designEvidenceSha256,strategySha256,trainingParents:lineage.training.parentGameIds.length,validationParents:lineage.validation.parentGameIds.length,
  scenarioKeys:[...new Set([...lineage.training.scenarioKeys,...lineage.validation.scenarioKeys])]},null,2));
