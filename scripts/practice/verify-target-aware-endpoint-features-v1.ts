/** Source-only real mask/preview feature checks; no branch labels. */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
import {buildTurnPlan} from '../../apps/server/practice/strategy.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';
import {targetEndpointFeatures} from './target-aware-endpoint-features-v1.ts';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const dir='.practice-artifacts/target-aware-endpoint-features-v1',file=dir+'/features.json',selectionPath='.practice-artifacts/attack-staging-opportunities-v1/selections.json';
const data=await read(file),selection=await read(selectionPath),parentPlan=await read('.practice-artifacts/attack-staging-parents-v1/plan.json'),base=await loadPracticeScenario();
assert.equal(await sha(file),'d76389536013a06ec6075765c1e1b4e0a51d7ea571fd526da08c24e47e0cb391');
assert.equal(await sha(selectionPath),data.selectionSha);
for(const [p,h] of Object.entries(data.runtimeHashes))assert.equal(await sha(p),h);
let exact=0,hidden=0,missing=0,lastRound=0;
for(const row of data.rows){
 const sel=selection.selected.find((s:any)=>s.assignment.parentGameId===row.parentGameId),obs=sel.maskedObservation,seat=sel.actor;
 const sc=parentPlan.scenarioRows.find((s:any)=>s.id===row.scenarioId),layouts=base.layouts.filter(l=>l.id===sc.layout),cfg={layouts,missionPack:base.missionPack,plannerSeed:sel.execution.plannerSeed};
 const p=buildTurnPlan(obs,seat,undefined,sel.execution.style,'legacy'),srcHash=contentHash(obs);
 for(const a of row.alternatives){
  const next=withEvaluationSeed(cfg.plannerSeed,()=>applyAction(structuredClone(obs),[],seat,a.action,layouts,cfg.missionPack).state),nextHash=contentHash(next);
  const r=await targetEndpointFeatures(obs,next,seat,p,sel.goal.unit,sel.combatTarget,cfg);
  assert.deepEqual(r.features,a.features);assert.deepEqual(r.diagnostics,a.diagnostics);assert.equal(contentHash(obs),srcHash);assert.equal(contentHash(next),nextHash);exact++;
  const hide=(s:any)=>{const x=structuredClone(s),enemy=seat===1?2:1;x.rosterSources={synthetic:'never read'};if(x.missions)x.missions.privateChoices={...x.missions.privateChoices,[enemy]:{synthetic:'opponent secret'}};if(x.setup)x.setup.privateFormations={...x.setup.privateFormations,[enemy]:{synthetic:'opponent secret'}};return x;};
  const masked=await targetEndpointFeatures(hide(obs),hide(next),seat,p,sel.goal.unit,sel.combatTarget,cfg);
  assert.deepEqual(masked,r);hidden++;
  // Missing target cannot acquire positive certified access by distance.
  const remove=(s:any)=>({...structuredClone(s),models:s.models.filter((m:any)=>m.id!==sel.combatTarget.targetModel)});
  const no=await targetEndpointFeatures(remove(obs),remove(next),seat,p,sel.goal.unit,sel.combatTarget,cfg);
  assert.equal(no.features[0],0);assert.equal(no.features[1],0);assert.equal(no.diagnostics.before.nextLane.known,false);missing++;
  const b5={...structuredClone(obs),round:5},n5={...structuredClone(next),round:5},p5={...p,round:5};
  const fin=await targetEndpointFeatures(b5,n5,seat,p5,sel.goal.unit,sel.combatTarget,cfg);
  assert.equal(fin.diagnostics.before.nextLane.value,0);assert.equal(fin.diagnostics.after.nextLane.value,0);lastRound++;
 }
}
const r={featureDatasetSha:await sha(file),exactFeatureAndDiagnosticsParity:exact,hiddenOpponentInvariance:hidden,missingTargetControls:missing,lastRoundControls:lastRound,sourceMaskAndPreviewImmutable:true,noLabels:true};
await writeFile(dir+'/verification.json',canonicalJson(r)+'\n',{flag:'wx'});console.log(JSON.stringify(r));
