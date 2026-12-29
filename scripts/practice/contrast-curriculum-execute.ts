/** Execute exactly the existing 24-parent declaration. The original
 * preflight collector has an obsolete 8-proof guard; do not edit its
 * sealed bytes or re-declare the plan. This executor correctly verifies
 * all 16 orientations and full first-turn proofs before any game. */
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadPracticeScenario,type PracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {contentHash,canonicalJson,replayTape} from '../../apps/server/practice/simulator.ts';
import {candidateCoverage} from '../../apps/server/practice/candidates.ts';
import {createPracticeSplitManifest} from '../../apps/server/practice/learning.ts';
import type {Seat} from '@techlab/protocol';
import type {PracticePolicyOptions} from '../../apps/server/practice/policy.ts';

const dir='.practice-artifacts/contrast-curriculum-v1';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const plan=await read(join(dir,'plan.json')),pf=await read(join(dir,'preflight.json')),first=await read(join(dir,'first-turn-preflight.json')),manifest=await read(join(dir,'split.json'));
const planSha='95a72dd187613f5393a8cf90019372bd7820f307979c44098ceb5a138608d25e';
if(contentHash(plan)!==planSha||pf.planSha!==planSha||first.planSha!==planSha||canonicalJson(pf.plan)!==canonicalJson(plan)||
 pf.setup.length!==16||first.rows.length!==16||first.completed!==16||plan.assignments.length!==24||manifest.parents.length!==24||createPracticeSplitManifest(manifest.parents).sha256!==plan.splitSha||manifest.sha256!==plan.splitSha)throw Error('sealed declaration/preflight mismatch');
if(await sha(join(dir,'preflight.json'))!=='18226db9895a702f81eee40bb1caa870e1b0f25a6b91435fdee56458e0f6d4ae'||await sha(join(dir,'first-turn-preflight.json'))!=='1964ce0dd635e1b1148c8e311f2a4e4a896fee717ea1f151d3a23632e85bfac1')throw Error('preflight file digest mismatch');
execFileSync('git',['merge-base','--is-ancestor',plan.runtimeCommit,'HEAD']);
for(const [p,h] of Object.entries(plan.sourceHashes))if(await sha(p)!==h)throw Error('frozen runtime/source drift '+p);
const sourceFields=['scripts/practice/contrast-curriculum-execute.ts',...Object.keys(plan.sourceHashes)];
const fingerprint=Object.fromEntries(await Promise.all(sourceFields.map(async p=>[p,await sha(p)])));
const metadataPath='.practice-artifacts/contrast-curriculum-forbidden-keys-v2.json',metadataSha='9d661ce7422f9ddcb558aeb247aa191d2be843e6e2774a54b232679736f074f8';
if(await sha(metadataPath)!==metadataSha)throw Error('supplemental metadata drift');
const metadata=await read(metadataPath);
if(metadata.scenarioPlanSha!==planSha||metadata.count!==48||!metadata.disjoint||plan.scenarioRows.some((s:any)=>metadata.keys.includes(s.scenarioKey)))throw Error('reserved scenario collision');
const base=await loadPracticeScenario();
const scenarios:PracticeScenario[]=plan.scenarioRows.map((s:any)=>{
 const layouts=base.layouts.filter(l=>l.id===s.layout);
 if(contentHash(layouts)!==s.layoutHash||contentHash(base.missionPack)!==s.missionPackHash||base.config.rulesVersion!==s.rulesVersion||
    contentHash(s.rosters[1].roster)!==s.rosterHashes[0]||contentHash(s.rosters[2].roster)!==s.rosterHashes[1])throw Error('sealed source scenario drift');
 const coverage=candidateCoverage({1:s.rosters[1].roster,2:s.rosters[2].roster},{1:[s.rosters[1].detachment],2:[s.rosters[2].detachment]});
 if(!coverage.supported)throw Error('coverage changed');
 return {id:s.id,seats:s.rosters,layouts,missionPack:base.missionPack,config:{...base.config,layouts}};
});
for(const row of [...pf.setup,...first.rows]){
 const scenario=scenarios.find(s=>s.id===row.id),tape=await read(join(dir,row.filename));
 if(!scenario||contentHash(tape)!==row.tapeSha)throw Error('setup tape source drift');
 const proof=await replayTape(scenario.config,tape);
 if(!proof.ok||proof.steps!==row.steps||('complete'in row&&(!row.complete||proof.snapshot.firstPlayer!==row.firstPlayer)))throw Error('setup exact proof mismatch');
}
const execution={version:'contrast-curriculum-execution-v1',sealedPlanSha:planSha,sourceHashes:fingerprint,runtimeCommit:plan.runtimeCommit,
 sourcePreflightFileSha:await sha(join(dir,'preflight.json')),firstTurnPreflightFileSha:await sha(join(dir,'first-turn-preflight.json')),supplementalMetadataSha:metadataSha,
 assignments:plan.assignments,splitSha:plan.splitSha,budgetMs:plan.budgetMs,maxCommands:plan.maxCommands,maxGameMs:plan.maxGameMs,plannerSeed:plan.plannerSeed,
 note:'Correct standalone guard count16; no change to actual plan or source gameplay. No outcomes selected; all24 fixed actual calls.'};
const write=(n:string,v:unknown)=>writeFile(join(dir,n),canonicalJson(v)+'\n',{flag:'wx'});
await write('execution-plan.json',execution);
const policies=(a:any):Record<Seat,PracticePolicyOptions>=>({1:{style:a.style1,roleAllocation:'legacy',budgetMs:plan.budgetMs,plannerSeed:plan.plannerSeed},2:{style:a.style2,roleAllocation:'legacy',budgetMs:plan.budgetMs,plannerSeed:plan.plannerSeed}});
async function runOne(a:any){
 const scenario=scenarios[a.scenario];
 if(scenario.id!==a.scenarioId)throw Error('sealed scenario assignment drift');
 try{
   const result=await runPracticeGame(scenario,{seed:a.seed,swap:a.swap,policies:policies(a),maxGameMs:plan.maxGameMs,maxCommands:plan.maxCommands});
   const replay=await replayTape(scenario.config,result.tape);
   const row={assignment:a,finished:result.finished,illegal:result.illegal,failure:result.failure,commands:result.tape.entries.length,exactReplay:replay.ok,
     steps:replay.ok?replay.steps:undefined,firstPlayer:result.state.firstPlayer,scores:result.state.scores,metrics:result.metrics,tapeSha:contentHash(result.tape),
     fallbackCount:result.decisions.filter(d=>d.fallback).length,roleMismatch:result.decisions.filter(d=>d.roleAllocationUsed!=='legacy').length};
   await write(a.parentGameId+'.json',{row,tape:result.tape,decisions:result.decisions,replay:replay.ok?{ok:true,steps:replay.steps}:replay});return row;
 }catch(error){
   const row={assignment:a,finished:false,illegal:0,commands:0,exactReplay:false,error:String(error)};
   await write(a.parentGameId+'.error.json',row);return row;
 }
}
const rows=[];
for(const a of plan.assignments){const row=await runOne(a);rows.push(row);console.log(JSON.stringify(row));globalThis.gc?.();}
for(const [p,h] of Object.entries(fingerprint))if(await sha(p)!==h)throw Error('source drift during full parents');
await write('summary.json',{planSha,executionPlanSha:contentHash(execution),rows,finished:rows.filter(r=>r.finished&&r.exactReplay&&!r.illegal&&!r.roleMismatch).length,
 commands:rows.reduce((n,r)=>n+r.commands,0),noFit:true});
