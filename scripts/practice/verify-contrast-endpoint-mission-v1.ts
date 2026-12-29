/** Train-only old source-mask regression for genuine mission contrast.
 * No branch labels loaded. This is not a new curriculum parent selection. */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
import {selectObservableEndpointWindow} from './contrast-endpoint-selector-v1.ts';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const path='.practice-artifacts/movement-confirmation-combined-v1/selections.json';
assert.equal(await sha(path),'ccfe97872680d0c60fe9aa0dabc6427d0c797f361fa6384150e2ac1ad1412540');
const s=(await read(path)).selected.find((x:any)=>x.assignment.split==='train'&&x.assignment.parentGameId==='movement-confirmation-extra-v1-parent-0');
const p=await read('.practice-artifacts/movement-confirmation-extra-v1-run/plan.json'),sc=p.scenarioRows.find((x:any)=>x.id===s.assignment.scenarioId),base=await loadPracticeScenario();
const cfg={family:'mission-staging' as const,style:s.execution.style,plannerSeed:s.execution.plannerSeed,layouts:base.layouts.filter(l=>l.id===sc.layout),missionPack:base.missionPack};
const sourceHash=contentHash(s.maskedObservation),a=await selectObservableEndpointWindow(s.maskedObservation,s.actor,s.actual,cfg),b=await selectObservableEndpointWindow(s.maskedObservation,s.actor,s.actual,cfg);
assert.equal(a.eligible,true);assert.equal(canonicalJson(a),canonicalJson(b));assert.equal(contentHash(s.maskedObservation),sourceHash);
assert(a.mission.contrast.some((v:number)=>Math.abs(v)>1e-12));
const result={sourceSHA:await sha(path),sourceParentId:s.assignment.parentGameId,split:'train',selectorSha:await sha('scripts/practice/contrast-endpoint-selector-v1.ts'),
 deterministic:true,actualLegalContrast:a.mission.contrast,actualActionId:a.actualActionId,alternativeActionId:a.alternativeActionId,actualPreviewMaskSha:a.actualPreviewMaskSha,alternatePreviewMaskSha:a.alternatePreviewMaskSha,
 noLabels:true,noNewParentGames:true};
await writeFile('.practice-artifacts/contrast-endpoint-selector-v1-tests/mission-verification.json',canonicalJson(result)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
