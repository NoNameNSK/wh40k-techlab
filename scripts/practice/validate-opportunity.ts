/** Strict postcollection admission. Never fit; no outcome-driven exclusions. */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { contentHash, canonicalJson } from '../../apps/server/practice/simulator.ts';
import { writePracticeComparisons, type PracticeComparison } from '../../apps/server/practice/learning.ts';
const root='.practice-artifacts/opportunity-v1';
const read=async(file:string)=>JSON.parse(await readFile(join(root,file),'utf8'));
const plan=await read('plan.json'),selections=await read('selections.json'),summary=await read('summary.json'),manifest=await read('split.json');
if(contentHash(plan)!==summary.planSha||contentHash(plan)!==selections.planSha||summary.sourceSplitSha!==manifest.sha256)throw Error('source mismatch');
const exclusion=await read('prelabel-exclusion.json');
const sourceGroups:PracticeComparison[]=[];
const accepted:any[]=[], excluded:any[]=[];
for(const s of selections.selections){
  const id=s.assignment.id;
  const audit=await read(id+'.audit.json');
  if(canonicalJson(audit.selection)!==canonicalJson(s))throw Error('selection drift');
  const sameChargeTarget=s.actual.type==='rollCharge'&&s.alt.type==='rollCharge'&&canonicalJson([...s.actual.targets].sort())===canonicalJson([...s.alt.targets].sort());
  if(sameChargeTarget&&id!==exclusion.assignmentId)throw Error('unrecorded deviation');
  if(id===exclusion.assignmentId&&!sameChargeTarget)throw Error('invalid prelabel exclusion');
  if(sameChargeTarget){excluded.push({id,reason:'predeclared distinct charge target criterion; recorded before outcome inspection'});continue;}
  if(!audit.row.complete||audit.row.verified!==4){excluded.push({id,reason:'incomplete or unequal endpoint/replay mismatch'});continue;}
  const groups=audit.result.groups as PracticeComparison[];
  if(groups.length!==2||groups.some(g=>g.parentGameId!==s.assignment.parentGameId||g.split!==s.assignment.split||g.alternatives.length!==2||!plan.seeds.includes(g.seed)))throw Error('invalid result identity');
  sourceGroups.push(...groups);accepted.push({id,type:s.actual.type,mode:s.actual.mode??null,split:s.assignment.split,informative:audit.row.informative,auditSha:contentHash(audit)});
}
const dataset=sourceGroups.length?writePracticeComparisons(join(root,'strict-comparisons.json'),sourceGroups,manifest):undefined;
const strict={planSha:contentHash(plan),rawSummarySha:contentHash(summary),prelabelExclusionSha:contentHash(exclusion),accepted,excluded,groups:dataset?.exportedGroups??0,
  datasetSha256:dataset?.sha256,informative:accepted.reduce((n,r)=>n+r.informative,0),noFit:true,sourceParents:manifest.parents.length};
await writeFile(join(root,'strict-summary.json'),canonicalJson(strict)+'\n',{flag:'wx'});
console.log(JSON.stringify(strict));
