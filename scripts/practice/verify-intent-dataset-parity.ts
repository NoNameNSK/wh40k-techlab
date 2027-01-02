/** Recheck extracted intent features on actual masked, disclosed audit actions
 * after moving the extractor into the runtime. Labels are not inputs. */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {evaluateIntentFeaturesV3,INTENT_FEATURE_NAMES,INTENT_FEATURE_VERSION} from '../../apps/server/practice/intent-features-v3.ts';
import {evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
import type {Seat,Snapshot,Command} from '@techlab/protocol';
const [file,out]=process.argv.slice(2);if(!file||!out)throw Error('DATASET NEW_PROOF required');
const sha=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
const raw=await readFile(file),ds=JSON.parse(raw.toString('utf8'));
if((await readFile(file+'.sha256','utf8')).trim()!==sha(raw)||ds.featureVersion!==INTENT_FEATURE_VERSION||
 canonicalJson(ds.featureNames)!==canonicalJson(INTENT_FEATURE_NAMES)||ds.closedGroupCount!==0)throw Error('incompatible or closed dataset');
const source=await loadPracticeScenario(),plan=JSON.parse(await readFile('.practice-artifacts/league-v6/plan.json','utf8'));
const audits=new Map<string,any>();const checked=new Map<string,{features:number[];heuristic:number}>();
let comparisons=0;let maxDelta=0;
for(const g of ds.groups){
 if(!['train','validation'].includes(g.split))throw Error('closed group');
 const assignment=plan.assignments.find((a:any)=>a.parentGameId===g.parentGameId&&a.scenarioId===g.scenarioId&&a.split===g.split);
 if(!assignment)throw Error('unassigned parent');
 const path=g.provenance.sourceAuditPath as string;
 if(!path.startsWith('.practice-artifacts/league-v6/comparisons/')&&!path.startsWith('.practice-artifacts/opportunity-v1/'))throw Error('non-training audit path');
 if(!audits.has(path)){const b=await readFile(path);if(sha(b)!==g.provenance.sourceAuditSha256)throw Error('audit SHA mismatch');audits.set(path,JSON.parse(b.toString('utf8')));}
 const a=audits.get(path);
 const record=g.provenance.source==='v6'?a.content.comparisons.find((c:any)=>c.sourceVersion===g.provenance.sourceVersion&&c.groups.some((h:any)=>h.id===g.id)):a.result;
 if(!record||record.sourceVersion!==g.provenance.sourceVersion)throw Error('audit selection mismatch');
 const obs=record.observation as Snapshot,seat=assignment.learnerSeat as Seat,opts={layouts:source.layouts,missionPack:source.missionPack,style:plan.incumbent.style,plannerSeed:0x50524143};
 const before=contentHash(obs);
 for(const alt of g.alternatives){
  const key=[g.parentGameId,g.decisionId,alt.actionId].join(':');
  if(!checked.has(key)){
   const action=record.alternatives.find((x:any)=>x.actionId===alt.actionId)?.action as Command['action']|undefined;
   if(!action||contentHash(action)!==alt.actionId)throw Error('action identity mismatch');
   const v=evaluateIntentFeaturesV3(obs,seat,action,opts);
   const h=evaluatePracticeCandidate(obs,seat,action,opts).heuristic;
   checked.set(key,{features:v.features,heuristic:h});
  }
  const p=checked.get(key)!;
  if(p.features.length!==alt.features.length)throw Error('feature length mismatch');
  const d=Math.max(...p.features.map((n,i)=>Math.abs(n-alt.features[i])));maxDelta=Math.max(maxDelta,d);
  if(d>1e-9||Math.abs(p.heuristic-alt.heuristic)>1e-9)throw Error('feature/heuristic mismatch '+key);
  comparisons++;
 }
 if(before!==contentHash(obs))throw Error('source mutated');
}
const result={datasetSha256:sha(raw),featureVersion:INTENT_FEATURE_VERSION,groups:ds.groups.length,uniqueAlternatives:checked.size,featureComparisons:comparisons,maxAbsFeatureDelta:maxDelta,baselineHeuristicParity:true,trainingOnly:true};
await writeFile(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
