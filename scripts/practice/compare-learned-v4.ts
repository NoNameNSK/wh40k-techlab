/** Development-only, predeclared cross-faction comparison. No independent pool
 * or outcomes read. The selected artifact must be fixed by disclosed validation
 * before running. Same four assignments for any separately labelled experiment. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {type Seat,type Snapshot,modelInObjectiveRange,objectiveControlForState} from '@techlab/protocol';
import {loadPracticeScenario,type PracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {loadAnyPracticeModel,isPracticeIntentModel} from '../../apps/server/practice/intent-model.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {canonicalJson,contentHash,replayTape} from '../../apps/server/practice/simulator.ts';
import type {TurnPlan} from '../../apps/server/practice/strategy.ts';
const args=process.argv.slice(2),arg=(name:string)=>{const i=args.indexOf('--'+name);if(i<0||!args[i+1])throw Error('Missing --'+name);return args[i+1];};
const sha=(raw:Buffer|string)=>createHash('sha256').update(raw).digest('hex');
const base=await loadPracticeScenario(),artifact=arg('candidate'),candidateSha=arg('candidate-sha256'),out=arg('out');
const model=loadAnyPracticeModel(artifact,{rulesVersion:base.config.rulesVersion,sha256:candidateSha});
assert.ok(isPracticeIntentModel(model),'expected learned residual');
assert.equal(model.version,'practice-legacy-corrected-intent-residual-v4','expected corrected legacy V4');
const sourcePath='.practice-artifacts/diversity-v4/preflight.json',sourceSha='14e1a175e5f3807be95b75f8afcc086fc672eefd9b6e13eac26aa572266cecfb';
const sourceRaw=await readFile(sourcePath);assert.equal(sha(sourceRaw),sourceSha);const source=JSON.parse(sourceRaw.toString());
assert.deepEqual(source.exclusions,[]);
const scenarios:PracticeScenario[]=source.scenarios.map((s:any)=>{
 const layout=base.layouts.find(l=>l.id===s.layout);assert.ok(layout);assert.equal(contentHash([layout]),s.layoutHash);
 assert.equal(contentHash(base.missionPack),s.missionPackHash);assert.equal(s.rulesVersion,base.config.rulesVersion);
 assert.deepEqual([contentHash(s.rosters[1].roster),contentHash(s.rosters[2].roster)],s.rosterHashes);
 return {id:s.id,config:{...base.config,layouts:[layout]},seats:s.rosters,layouts:[layout],missionPack:base.missionPack};
});
assert.deepEqual(scenarios.map(s=>s.id),['diversity-v2-tyr-necron-starshatter','diversity-v2-ec-sm-ironstorm']);
const assignments=[{id:'D1-L1',scenario:0,seed:865013,candidate:1},{id:'D1-L2',scenario:0,seed:865013,candidate:2},
 {id:'D2-L1',scenario:1,seed:865037,candidate:1},{id:'D2-L2',scenario:1,seed:865037,candidate:2}] as const;
const runtimeFiles=['scripts/practice/compare-learned-v4.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/candidates.ts','apps/server/practice/action-policy.ts','apps/server/practice/runner.ts','apps/server/practice/simulator.ts','apps/server/practice/intent-model.ts','apps/server/practice/intent-features-v3.ts','apps/server/practice/observation.ts','apps/server/practice/scenarios.ts','apps/server/match.ts','apps/server/command-step.ts','apps/server/match-random.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json'];
const hashes=async()=>Object.fromEntries(await Promise.all(runtimeFiles.map(async p=>[p,sha(await readFile(p))]))),runtime=await hashes();
const budget={budgetMs:3000,maxSimulations:256,plannerSeed:0x50524143,style:'balanced' as const,roleAllocation:'legacy' as const};
const plan={version:'practice-learned-v4-disclosed-screen-v1',purpose:'development-only predeclared comparison; no independent gate',candidateSha,sourceSha,runtime,assignments,budget,maxCommands:600,maxGameMs:180000,
 screen:{allTerminal:true,exactReplay:true,noIllegal:true,allActualLegacy:true,positiveActualIntentScoring:true,minMatchScore:.5,minMeanVpDiff:0,p95LimitMs:2700,maxFallbackRate:.25},
 metrics:'actual start-of-turn plan, surviving assigned unit objective proxy at final own phase4 before scoring; actual accepted movement/charge displacements and attack/mission declarations; no causal strength claim'};
await mkdir(out,{recursive:true});const write=async(name:string,x:unknown)=>{const body=canonicalJson(x)+'\n';await writeFile(join(out,name),body,{flag:'wx'});return sha(body);};
const planHash=await write('plan.json',plan);
const unit=(id:string)=>id.split('-').slice(0,2).join('-'),other=(s:Seat):Seat=>s===1?2:1;
const board=(s:Snapshot,seat:Seat,id?:string)=>s.models?.filter(m=>m.owner===seat&&m.position&&m.wounds>0&&(!id||unit(m.id)===id))??[];
const range=(s:Snapshot,seat:Seat,id:string,i:number)=>!!s.layout?.objectives[i]&&board(s,seat,id).some(m=>modelInObjectiveRange(m,s.layout!.objectives[i]));
const ctrl=(s:Snapshot,i:number)=>s.objectiveState?.[i]?.override?s.objectiveState[i].override!.controller:objectiveControlForState(s)[i]?.controller??null;
const vp=(s:Snapshot,seat:Seat)=>{const p=s.scores?.[seat];return (p?.primary??0)+(p?.secondary??0)+(p?.battleReady??0);};
const moved=(a:Snapshot,b:Snapshot,seat:Seat)=>board(b,seat).some(m=>{const p=board(a,seat).find(x=>x.id===m.id)?.position;return p&&Math.hypot(p.x-m.position!.x,p.y-m.position!.y,(p.z??0)-(m.position!.z??0))>1e-5;});
const results:any[]=[];
for(const a of assignments){
 console.log(JSON.stringify({start:a.id,seed:a.seed,candidate:a.candidate}));
 const turns=new Map<string,{plan:TurnPlan;start:Snapshot;version:number}>();
 const policies={1:{...budget,...(a.candidate===1?{model}:{})},2:{...budget,...(a.candidate===2?{model}:{})}};
 const game=await runPracticeGame(scenarios[a.scenario],{seed:a.seed,policies,maxCommands:plan.maxCommands,maxGameMs:plan.maxGameMs,onDecision(sim,seat,d){
  const s=sim.observe(seat),key=s.round+':'+seat;
  if(s.firstPlayer&&!s.preBattle&&s.active===seat&&s.phase===0&&!turns.has(key))turns.set(key,{plan:d.plan,start:s,version:sim.version});
 }});
 const replay=await replayTape(scenarios[a.scenario].config,game.tape);
 const exact=replay.ok&&contentHash(replay.snapshot)===game.digest&&replay.steps===game.tape.entries.length;
 assert.equal(canonicalJson(await hashes()),canonicalJson(runtime),'runtime changed');
 assert.equal(sha(await readFile(artifact)),candidateSha,'artifact changed');
 const rows=Object.fromEntries(([1,2] as Seat[]).map(seat=>[seat,{task:0,taskMet:0,initialHold:0,holdKept:0,movement:0,chargeMovement:0,shots:0,melee:0,charges:0,missions:0,turns:0,turnTasks:[] as unknown[]}])) as Record<Seat,any>;
 for(const e of game.sim.events()){
  const {before,after,actor,action}=e;if(!before.firstPlayer||before.preBattle||before.finished)continue;
  const p=rows[actor];
  if(before.active===actor&&['reformUnit','moveUnit','finishFallBack','finishProximityMove','arriveUnit','positionSelection'].includes(action.type)&&moved(before,after,actor)){if(before.phase===1)p.movement++;if(before.phase===3)p.chargeMovement++;}
  if(action.type==='proposeShot')p[action.mode==='melee'?'melee':'shots']++;
  if(action.type==='rollMeleeAttacks')p.melee++;
  if(action.type==='rollCharge')p.charges++;
  if(['beginCleanse','beginPlunder','beginDeathTrap','designateBeacon','beginObjectiveMissionAction','beginVanguardOperation','assignBurdenGuards'].includes(action.type))p.missions++;
  if(before.phase===4&&(after.active!==before.active||after.round!==before.round||after.finished)){
   const seat=before.active,t=turns.get(before.round+':'+seat);if(!t)continue;
   const metrics=rows[seat];metrics.turns++;
   const details=[];
   for(const assignment of t.plan.assignments.filter(x=>x.objective!==undefined&&['hold','capture','deny','mission'].includes(x.task)&&board(t.start,seat,x.unit).length)){
    const i=assignment.objective!,start=range(t.start,seat,assignment.unit,i)&&ctrl(t.start,i)===seat;
    const met=range(before,seat,assignment.unit,i)&&(assignment.task==='deny'?ctrl(before,i)!==other(seat):ctrl(before,i)===seat);
    metrics.task++;if(met)metrics.taskMet++;if(start){metrics.initialHold++;if(range(before,seat,assignment.unit,i)&&ctrl(before,i)===seat)metrics.holdKept++;}
    details.push({unit:assignment.unit,role:assignment.role,task:assignment.task,objective:i,startHold:start,met});
   }
   metrics.turnTasks.push({round:before.round,version:t.version,posture:t.plan.posture,details});
  }
 }
 const candidateDecisions=game.decisions.filter(d=>d.seat===a.candidate),legacyDecisions=game.decisions.filter(d=>d.seat===other(a.candidate));
 const timings=candidateDecisions.map(d=>d.elapsedMs).sort((x,y)=>x-y),p95=timings[Math.max(0,Math.ceil(timings.length*.95)-1)]??0;
 const result={assignment:a,finished:game.finished,failure:game.failure??null,illegal:game.illegal,exact,replayCommands:replay.steps,commands:game.tape.entries.length,score:[vp(game.state,1),vp(game.state,2)],vpDiff:vp(game.state,a.candidate)-vp(game.state,other(a.candidate)),candidateDecisions:candidateDecisions.length,legacyDecisions:legacyDecisions.length,intentScored:candidateDecisions.filter(d=>d.intentScored).length,intentFallback:candidateDecisions.filter(d=>d.intentFallback).length,fallback:candidateDecisions.filter(d=>d.fallback).length,wrongRole:game.decisions.filter(d=>d.roleAllocationUsed!=='legacy').length,baselineIntent:legacyDecisions.filter(d=>d.intentScored).length,p95,rows};
 const rawSha=await write(a.id+'.json',{result,tape:game.tape,decisions:game.decisions,digest:game.digest});
 results.push({...result,rawSha});console.log(JSON.stringify({...result,rows:undefined}));
}
const matchScore=results.reduce((n,r)=>n+(r.vpDiff>0?1:r.vpDiff===0?.5:0),0)/results.length,meanVpDiff=results.reduce((n,r)=>n+r.vpDiff,0)/results.length;
const screenPassed=results.every(r=>r.finished&&r.exact&&!r.illegal&&!r.wrongRole&&!r.baselineIntent&&r.intentScored>0&&r.p95<=plan.screen.p95LimitMs&&r.fallback/Math.max(1,r.candidateDecisions)<=plan.screen.maxFallbackRate)&&matchScore>=plan.screen.minMatchScore&&meanVpDiff>=plan.screen.minMeanVpDiff;
await write('summary.json',{planHash,results,matchScore,meanVpDiff,screenPassed,scope:'disclosed development screen only'});
console.log(JSON.stringify({matchScore,meanVpDiff,screenPassed,results:results.length}));
