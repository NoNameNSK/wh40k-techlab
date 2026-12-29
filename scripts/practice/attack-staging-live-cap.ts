/** Read-only deployment availability diagnostic on the sealed selection.
 * No reselection, no labels and no wall-clock deadline. This isolates the
 * actual live candidate-count/probe caps, not live timing or rank quality. */
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {generateCandidates} from '../../apps/server/practice/candidates.ts';
import {buildTurnPlan,buildSoftCombatIntents,type SoftCombatIntent} from '../../apps/server/practice/strategy.ts';
import {contentHash,canonicalJson} from '../../apps/server/practice/simulator.ts';
import {practiceActionId} from '../../apps/server/practice/league.ts';
const args=process.argv.slice(2),opt=(n:string)=>{const i=args.indexOf(n);return i<0?undefined:args[i+1];};
const dir=opt('--selection-directory')??'.practice-artifacts/attack-staging-opportunities-v1',expected=opt('--selection-sha');
if(!expected||!args.includes('--offline-no-deadline'))throw Error('explicit immutable selection SHA and offline-no-deadline flag required');
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
if(await sha(join(dir,'selections.json'))!==expected)throw Error('selection hash mismatch');
const source=await read(join(dir,'selections.json')),plan=await read(join(dir,'plan.json'));
if(contentHash(plan)!==source.planSha||plan.version!=='attack-staging-opportunities-v1')throw Error('selector lineage mismatch');
for(const [p,h] of Object.entries(plan.sourceHashes))if(await sha(p)!==h)throw Error('source drift '+p);
const base=await loadPracticeScenario(),parent=await read('.practice-artifacts/attack-staging-parents-v1/plan.json');
if(contentHash(parent)!==plan.sourcePlanSha)throw Error('parent plan drift');
const rows=[];
for(const sel of source.selected){
 const obs=sel.maskedObservation,seat=sel.actor,sc=parent.scenarioRows.find((s:any)=>s.id===sel.assignment.scenarioId),layouts=base.layouts.filter(l=>l.id===sc.layout);
 if(contentHash(obs)!==sel.maskedObservationSha||contentHash(layouts)!==sc.layoutHash||contentHash(base.missionPack)!==sc.missionPackHash||
  practiceActionId(sel.actual)!==sel.actualActionId||practiceActionId(sel.alternative)!==sel.alternativeActionId)throw Error('selected source drift');
 const turn=buildTurnPlan(obs,seat,undefined,sel.execution.style,'legacy');
 if(canonicalJson(turn)!==canonicalJson(sel.turnPlan))throw Error('source plan drift');
 let intents:readonly SoftCombatIntent[]|undefined,probes=0;
 const candidates=generateCandidates(obs,seat,{layouts,missionPack:base.missionPack,expanded:false,maxCandidates:24,maxEngineProbes:230,seed:sel.execution.plannerSeed,
   combatIntents:(stopped)=>intents??=buildSoftCombatIntents(obs,seat,turn,stopped),onEngineProbe:()=>probes++});
 const ids=new Map(candidates.map(c=>[practiceActionId(c.action),c]));
 rows.push({parentGameId:sel.assignment.parentGameId,split:sel.assignment.split,family:sel.family,sourceVersion:sel.sourceVersion,actualActionId:sel.actualActionId,alternativeActionId:sel.alternativeActionId,
   actualPresent:ids.has(sel.actualActionId),alternativePresent:ids.has(sel.alternativeActionId),actualReason:ids.get(sel.actualActionId)?.reason,alternateReason:ids.get(sel.alternativeActionId)?.reason,
   candidates:candidates.length,probes,mode:'offline-no-deadline'});
}
const report={version:'attack-staging-live-cap-v1',selectionFileSha:expected,sourcePlanSha:source.planSha,generatorCap:{maxCandidates:24,maxEngineProbes:230,expanded:false,deadline:'none; offline cap only'},
 rows,actualPresent:rows.filter(r=>r.actualPresent).length,alternativePresent:rows.filter(r=>r.alternativePresent).length,bothPresent:rows.filter(r=>r.actualPresent&&r.alternativePresent).length,
 note:'Absence does not remove or replace selected data. Presence is offline deployment-count/probe availability only, not real 3s coverage or policy strength.'};
await writeFile(join(dir,'deployment-cap-diagnostic.json'),canonicalJson(report)+'\n',{flag:'wx'});
console.log(JSON.stringify(report));
