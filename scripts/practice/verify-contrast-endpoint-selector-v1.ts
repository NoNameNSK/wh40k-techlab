/** Source-only legacy TRAIN window controls (no old held masks, no outcomes).
 * These historical masks are regression fixtures only, never new curriculum
 * parents or labels. No runtime changes. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
import {compareObservableEndpoints,selectObservableEndpointWindow,observedTargetLane,missionObservation} from './contrast-endpoint-selector-v1.ts';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const source='.practice-artifacts/attack-staging-opportunities-v1/selections.json';
assert.equal(await sha(source),'20b66664326a19f1cb38aa76d357a92985920a9d7eaa0193d4f7b779ffdded4f');
const selected=(await read(source)).selected.filter((s:any)=>s.assignment.split==='train'),plan=await read('.practice-artifacts/attack-staging-parents-v1/plan.json');
const base=await loadPracticeScenario(),checks:any[]=[];
for(const s of selected){
 const sc=plan.scenarioRows.find((x:any)=>x.id===s.assignment.scenarioId),cfg={family:s.family,style:s.execution.style,plannerSeed:s.execution.plannerSeed,layouts:base.layouts.filter(l=>l.id===sc.layout),missionPack:base.missionPack};
 const sourceHash=contentHash(s.maskedObservation);
 const r=await compareObservableEndpoints(s.maskedObservation,s.actor,s.actual,s.alternative,cfg,s.combatTarget);
 assert.equal(contentHash(s.maskedObservation),sourceHash);
 const same=await compareObservableEndpoints(s.maskedObservation,s.actor,s.actual,s.actual,cfg,s.combatTarget);assert.equal(same.eligible,false);
 const missing=await compareObservableEndpoints(s.maskedObservation,s.actor,s.actual,s.alternative,{...cfg,family:'attack-staging'},undefined);assert.equal(missing.eligible,false);
 const hidden=structuredClone(s.maskedObservation),enemy=s.actor===1?2:1;
 hidden.rosterSources={sentinel:'not available to player'};if(hidden.missions)hidden.missions.privateChoices={...hidden.missions.privateChoices,[enemy]:{sentinel:'hidden'}};
 const h=await compareObservableEndpoints(hidden,s.actor,s.actual,s.alternative,cfg,s.combatTarget);assert.equal(canonicalJson(h),canonicalJson(r));
 checks.push({parentGameId:s.assignment.parentGameId,family:s.family,eligible:r.eligible,reason:r.reason??null,sourceMaskUnchanged:true,hiddenInvariance:true,sameEndpointRejected:true,missingTargetRejected:true});
 console.log(JSON.stringify(checks.at(-1)));
}
// Test actual bounded candidate selector on a train source mask only, with
// deterministic no-label selection; no requirement to manufacture success.
const s=selected.find((s:any)=>s.assignment.parentGameId==='attack-staging-v1-parent-7');
const sc=plan.scenarioRows.find((x:any)=>x.id===s.assignment.scenarioId),cfg={family:s.family,style:s.execution.style,plannerSeed:s.execution.plannerSeed,layouts:base.layouts.filter(l=>l.id===sc.layout),missionPack:base.missionPack};
const a=await selectObservableEndpointWindow(s.maskedObservation,s.actor,s.actual,cfg),b=await selectObservableEndpointWindow(s.maskedObservation,s.actor,s.actual,cfg);
assert.equal(canonicalJson(a),canonicalJson(b));
const result={sourceSha:await sha(source),selectorSha:await sha('scripts/practice/contrast-endpoint-selector-v1.ts'),checks,boundedSelectorDeterministic:true,boundedSelectorResult:a,noLabels:true,noNewParentGames:true};
const dir='.practice-artifacts/contrast-endpoint-selector-v1-tests';await mkdir(dir,{recursive:true});await writeFile(dir+'/verification.json',canonicalJson(result)+'\n',{flag:'wx'});console.log(JSON.stringify({checks:checks.length,accepted:checks.filter(x=>x.eligible).length,boundedSelectorEligible:a.eligible,noLabels:true}));
