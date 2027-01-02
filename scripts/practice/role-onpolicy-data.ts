/** On-policy training-side parent acquisition for the opt-in deterministic
 * role allocator. This script never reads evaluation inputs or trains a
 * model. Default is preflight-only; --run requires root's explicit frozen
 * commit string and exact immutable preflight evidence. */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {loadPracticeScenario, bootstrapPractice,type PracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {candidateCoverage,decisionOwners} from '../../apps/server/practice/candidates.ts';
import {choosePracticeAction,type PracticePolicyOptions} from '../../apps/server/practice/policy.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {contentHash,canonicalJson,replayTape} from '../../apps/server/practice/simulator.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest,type PracticeParentAssignment} from '../../apps/server/practice/learning.ts';
import type {Seat} from '@techlab/protocol';
import type {StrategyStyle} from '../../apps/server/practice/strategy.ts';

const args=process.argv.slice(2);
const option=(name:string)=>{const i=args.indexOf(name);return i<0?undefined:args[i+1];};
const dir=option('--out')??'.practice-artifacts/role-onpolicy-v1-preflight';
const run=args.includes('--run');
const expectedCommit=option('--commit');
if(!expectedCommit)throw Error('Explicit runtime commit required');
const commit=execFileSync('git',['rev-parse',expectedCommit],{encoding:'utf8'}).trim();
// Later commits containing docs or other unrelated files are fine. The
// exact runtime-source fingerprint remains mandatory before/after games.
execFileSync('git',['merge-base','--is-ancestor',commit,'HEAD']);
const source='.practice-artifacts/diversity-v4';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const shaFile=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const proof=await read(join(source,'preflight.json')),sourcePlan=await read(join(source,'plan.json'));
if(await shaFile(join(source,'preflight.json'))!=='14e1a175e5f3807be95b75f8afcc086fc672eefd9b6e13eac26aa572266cecfb'||await shaFile(join(source,'plan.json'))!=='689b15e138e5beeec625c101360b0939e48a724992c649a4e06cf8c07d3b43f6'||contentHash(proof)!==sourcePlan.preflightSha)throw Error('unexpected roster preflight lineage');
const base=await loadPracticeScenario();
const scenarios:PracticeScenario[]=proof.scenarios.map((s:any)=>{
 const layouts=base.layouts.filter(l=>l.id===s.layout);
 if(contentHash(layouts)!==s.layoutHash||contentHash(base.missionPack)!==s.missionPackHash||s.rulesVersion!==base.config.rulesVersion||
    contentHash(s.rosters[1].roster)!==s.rosterHashes[0]||contentHash(s.rosters[2].roster)!==s.rosterHashes[1])throw Error('scenario source mismatch');
 const result:PracticeScenario={id:s.id,config:{...base.config,layouts},seats:s.rosters,layouts,missionPack:base.missionPack};
 const coverage=candidateCoverage({1:result.seats[1].roster,2:result.seats[2].roster},{1:[result.seats[1].detachment],2:[result.seats[2].detachment]});
 if(!coverage.supported)throw Error('unsupported roster: '+coverage.issues.join(';'));
 return result;
});
if(scenarios.length!==2)throw Error('expected two preflight matchups');
const fields=['scripts/practice/role-onpolicy-data.ts','apps/server/practice/policy.ts','apps/server/practice/runner.ts','apps/server/practice/candidates.ts','apps/server/practice/strategy.ts','apps/server/practice/intent-features-v3.ts','apps/server/practice/intent-model.ts','apps/server/practice/learning.ts','apps/server/practice/observation.ts','apps/server/practice/scenarios.ts','apps/server/practice/simulator.ts','apps/server/match.ts','apps/server/command-step.ts','apps/server/match-random.ts','apps/server/mission-options.ts','apps/server/roster.ts','apps/server/army-reference.ts','packages/protocol/index.ts','packages/protocol/missions.ts','packages/protocol/geometry.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json'];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(fields.map(async p=>[p,await shaFile(p)])));
const fingerprint=await sourceHashes();
const choices=[
 {scenario:0,swap:false,roleSeat:1,seed:812013,split:'train',opponentStyle:'balanced'},
 {scenario:1,swap:true,roleSeat:2,seed:812037,split:'train',opponentStyle:'aggressive'},
 {scenario:0,swap:true,roleSeat:1,seed:812071,split:'train',opponentStyle:'defensive'},
 {scenario:1,swap:false,roleSeat:2,seed:812093,split:'validation',opponentStyle:'shooting'},
 {scenario:0,swap:false,roleSeat:2,seed:812119,split:'validation',opponentStyle:'assault'},
 {scenario:1,swap:true,roleSeat:1,seed:812147,split:'validation',opponentStyle:'missions'},
] as const;
const assignments=choices.map((a,i)=>({...a,parentGameId:'role-onpolicy-v1-parent-'+i,scenarioId:scenarios[a.scenario].id}));
const split=createPracticeSplitManifest(assignments.map(a=>({parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split} satisfies PracticeParentAssignment)));
if(assignments.some(a=>sourcePlan.assignments.some((p:any)=>p.parentGameId===a.parentGameId||p.seed===a.seed)))throw Error('existing parent identity/seed reused');
const budgetMs=600,maxCommands=700,maxGameMs=180000,plannerSeed=0x50524143;
const policies=(roleSeat:Seat,opponentStyle:StrategyStyle):Record<Seat,PracticePolicyOptions>=>({
  1:{style:roleSeat===1?'balanced':opponentStyle,roleAllocation:roleSeat===1?'role-aware-candidate':'legacy',budgetMs,plannerSeed},
  2:{style:roleSeat===2?'balanced':opponentStyle,roleAllocation:roleSeat===2?'role-aware-candidate':'legacy',budgetMs,plannerSeed},
});
await mkdir(dir,{recursive:true});
const write=async(file:string,data:unknown)=>writeFile(join(dir,file),canonicalJson(data)+'\n',{flag:'wx'});
const plan={version:'role-onpolicy-v1',runtimeCommit:commit,purpose:'training-only on-policy parent tapes; same disclosed roster scenarios, not independent admission',
 sourceHashes:fingerprint,sourceLineage:{preflightPath:join(source,'preflight.json'),preflightSha256:await shaFile(join(source,'preflight.json')),planPath:join(source,'plan.json'),planSha256:await shaFile(join(source,'plan.json'))},
 scenarios:proof.scenarios,assignments,splitSha:split.sha256,budgetMs,maxCommands,maxGameMs,plannerSeed,
 policies:'role-aware candidate deterministic heuristic vs legacy explicit style; no learned residual, no search, no model',preflightSeed:812001};
if(!run){
 const results=[];
 for(const [index,scenario] of scenarios.entries()){
   for(const swap of [false,true]){
    const sim=await bootstrapPractice(scenario,plan.preflightSeed,swap);
    let layout=false,rolloff=false,placement=false;
    const ps=policies(swap?2:1,'balanced');
    for(let j=0;j<60&&!placement;j++){
      const actors=decisionOwners(sim.observe(1),{layouts:scenario.layouts,missionPack:scenario.missionPack});
      if(!actors.length)throw Error('setup has no owner');
      const seat=actors.includes(sim.snapshot().active)?sim.snapshot().active:actors[0];
      const d=await choosePracticeAction(sim.observe(seat),seat,{...ps[seat],layouts:scenario.layouts,missionPack:scenario.missionPack});
      if(!d||d.roleAllocationUsed!==ps[seat].roleAllocation)throw Error('preflight policy dispatch mismatch');
      const ev=await sim.dispatch(seat,d.action);
      if(ev.action.type==='chooseLayout')layout=true;
      if(ev.action.type==='rollSides')rolloff=true;
      if(layout&&rolloff&&ev.after.models?.some(m=>m.position))placement=true;
    }
    if(!layout||!rolloff||!placement)throw Error('preflight did not reach deployment');
    const tape=sim.tape(),exact=await replayTape(scenario.config,tape);
    if(!exact.ok)throw Error('setup replay mismatch');
    const filename='setup-'+index+'-'+(swap?'swap':'normal')+'.json';
    await write(filename,tape);
    results.push({scenarioId:scenario.id,swap,steps:exact.steps,exactReplay:true,tapeSha:contentHash(tape),filename});
   }
 }
 if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during preflight');
 await write('preflight.json',{plan,planSha:contentHash(plan),results});
 // Seal actual assignments before the first game and preserve exact split.
 await write('plan.json',plan);writePracticeSplitManifest(join(dir,'split.json'),split);
 console.log(JSON.stringify({planSha:contentHash(plan),splitSha:split.sha256,runtimeCommit:commit,results,plannedGames:assignments.length}));
 process.exit(0);
}
const preflight=await read(join(dir,'preflight.json'));
if(canonicalJson(preflight.plan)!==canonicalJson(plan)||preflight.planSha!==contentHash(plan)||canonicalJson(await read(join(dir,'plan.json')))!==canonicalJson(plan)||preflight.results.length!==4)throw Error('sealed plan mismatch');
for(const row of preflight.results){
 const tape=await read(join(dir,row.filename)),scenario=scenarios.find(s=>s.id===row.scenarioId);
 if(!scenario||contentHash(tape)!==row.tapeSha||!(await replayTape(scenario.config,tape)).ok)throw Error('preflight tape replay mismatch');
}
const rows=[];
for(const assignment of assignments){
 const scenario=scenarios[assignment.scenario],ps=policies(assignment.roleSeat,assignment.opponentStyle);
 const turns:any[]=[],policyCounts:Record<Seat,number>={1:0,2:0};
 let dispatchMismatches=0;
 const result=await runPracticeGame(scenario,{seed:assignment.seed,swap:assignment.swap,policies:ps,maxCommands,maxGameMs,
   onDecision(sim,seat,d){
     policyCounts[seat]++;
     if(d.roleAllocationUsed!==ps[seat].roleAllocation)dispatchMismatches++;
     const observation=sim.observe(seat);
     if(observation.firstPlayer&&!observation.preBattle&&observation.active===seat&&observation.phase<=1&&
        !turns.some(t=>t.round===observation.round&&t.phase===observation.phase&&t.seat===seat)){
       turns.push({round:observation.round,phase:observation.phase,seat,sourceVersion:sim.version,observationHash:contentHash(observation),
         plan:d.plan,roleAllocationUsed:d.roleAllocationUsed,action:d.action});
     }
   }});
 const exact=await replayTape(scenario.config,result.tape);
 const row={assignment,finished:result.finished,illegal:result.illegal,failure:result.failure,commands:result.tape.entries.length,
  exactReplay:exact.ok,steps:exact.ok?exact.steps:undefined,policyCounts,dispatchMismatches,scores:result.state.scores,tapeSha:contentHash(result.tape),metrics:result.metrics,
  fallbackCounts:{1:result.decisions.filter(d=>d.seat===1&&d.fallback).length,2:result.decisions.filter(d=>d.seat===2&&d.fallback).length}};
 await write(assignment.parentGameId+'.json',{row,tape:result.tape,decisions:result.decisions,turns,replay:exact.ok?{ok:true,steps:exact.steps}:exact});
 rows.push(row);console.log(JSON.stringify(row));
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during games');
await write('summary.json',{planSha:contentHash(plan),rows,finished:rows.filter(r=>r.finished&&r.exactReplay&&!r.illegal&&!r.dispatchMismatches).length,
 commands:rows.reduce((n,r)=>n+r.commands,0),splitSha:split.sha256});
