/** Disclosed-only, fixed 16-game generation-only screen. No independent result access. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import * as P from '@techlab/protocol';
import type {Seat,Snapshot} from '@techlab/protocol';
import {loadPracticeScenario,type PracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {candidateCoverage} from '../../apps/server/practice/candidates.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {contentHash,canonicalJson,replayTape,type PracticeEvent} from '../../apps/server/practice/simulator.ts';
import {describeEvaluationScenario} from '../../apps/server/practice/evaluation-runner.ts';
import {evaluationScenarioKey} from '../../apps/server/practice/evaluation.ts';
import {detachmentSelection} from '../../apps/server/army-reference.ts';

const out='.practice-artifacts/soft-combat-generation-screen-v1',src='../techlab-dot/.practice-artifacts/movement-confirmation-v1-run/plan.json',reserved='../techlab-dot/.practice-artifacts/reserved-scenario-keys-only-v3.json';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const write=(f:string,x:unknown)=>writeFile(join(out,f),canonicalJson(x)+'\n',{flag:'wx'});
const expectedPatch='7db6162dba2f5d2cf909e7f2e221aa3d7ab596b22ccb9896504987bf0b55839c';
if(await sha('../techlab-agenda-v1.patch')!==expectedPatch)throw Error('patch hash mismatch');
const reservedHash='763321aceba6fa7884c802af43236380f9f0d0aeb72be9211f57306b7cd0d5f1';
if(await sha(reserved)!==reservedHash||await sha(src)!=='b74eeff1da1d2333b151cbbd16764409fe1ca7b56a54aba38ad2147349c87cf9')throw Error('source metadata mismatch');
const old=await read(src),forbidden=await read(reserved);
if(contentHash(old)!=='5f4eacd1016c2f09722e7fe30c5fe8baf455e2bf386f94aa3cd43818222e6ba0'||forbidden.count!==26||forbidden.keys.length!==26)throw Error('wrong declaration');
const sourceFiles=[...new Set([...Object.keys(old.sourceHashes),'scripts/practice/soft-combat-generation-screen.ts','apps/server/practice/candidates.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/runner.ts','apps/server/practice/observation.ts','apps/server/practice/action-policy.ts','tests/practice-soft-combat-intent.test.ts','tests/fixtures/practice-soft-combat-disclosed.json','docs/ai/soft-combat-generation-v1.md'])].sort();
const hashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async p=>[p,await sha(p)])));
const sourceHashes=await hashes();
if(sourceHashes['apps/server/practice/strategy.ts']!=='238b6756f1608bef1dde6e3f8d4fe6d1f0a0b70c37cfb0cdc93ddc53a7e620fd'||sourceHashes['apps/server/practice/candidates.ts']!=='36c087fb4b2973520cfe6cc51e67889503b3bb9ed018c72c15cbf5fca06a2165'||sourceHashes['apps/server/practice/policy.ts']!=='338fd852a6e6e91b6ac2e5f587a80da9b8d28eaf3f8f56d40f8c824a75fa7e8b')throw Error('runtime differs from final patch');
const base=await loadPracticeScenario(),scenarios:PracticeScenario[]=[];
const ids=['diversity-v2-tyr-necron-starshatter','diversity-v2-ec-sm-ironstorm','movement-confirmation-v1-tyr-necron-destroyers','movement-confirmation-v1-ec-sm-armour-variant'];
for(const id of ids){
 const d=old.scenarioRows.find((x:any)=>x.id===id),layouts=base.layouts.filter(l=>l.id===d.layout);
 const scenario:PracticeScenario={id,seats:d.rosters,layouts,missionPack:base.missionPack,config:{...base.config,layouts}};
 if(!d.coverage.supported||d.rulesVersion!==base.config.rulesVersion||contentHash(layouts)!==d.layoutHash||contentHash(base.missionPack)!==d.missionPackHash||
   contentHash(d.rosters[1].roster)!==d.rosterHashes[0]||contentHash(d.rosters[2].roster)!==d.rosterHashes[1])throw Error('exact predeclared roster/layout changed');
 for(const seat of [1,2] as const){const a=scenario.seats[seat];if(!(await detachmentSelection(a.roster,[a.detachment],a.faction)).ready)throw Error('roster rejected '+id);}
 const key=evaluationScenarioKey(describeEvaluationScenario(scenario,1));
 if(key!==d.scenarioKey||forbidden.keys.includes(key)||!candidateCoverage({1:d.rosters[1].roster,2:d.rosters[2].roster},{1:[d.rosters[1].detachment],2:[d.rosters[2].detachment]}).supported)throw Error('scenario overlap or coverage '+id);
 scenarios.push(scenario);
}
const seeds=[[1831011,1831037],[1831061,1831087],[1831111,1831139],[1831163,1831193]];
const assignments=ids.flatMap((scenarioId,scenario)=>seeds[scenario].flatMap((seed,i)=>([1,2] as const).map(candidateSeat=>({id:'soft-combat-v1-'+scenario+'-'+i+'-'+candidateSeat,scenarioId,scenario,seed,swap:i===1,candidateSeat}))));
if(new Set(seeds.flat()).size!==8||old.assignments.some((a:any)=>seeds.flat().includes(a.seed)))throw Error('seed collision');
const gate={terminalLegalExact:16,matchScoreMin:.5,meanVpMin:0,minChosenTargetMoves:8,minGamesChosen:4,minFamiliesChosen:2,minGamesRealized:3,minFamiliesRealized:2,
 maxPrimaryMeanDeficit:2,maxCombinedMissionMeanDeficit:3,maxGoalRateDeficit:.10,maxHolderRateDeficit:.10,p95Ratio:1.25,p95AllowanceMs:50,fallbackRateDeficit:.02};
const plan={version:'soft-combat-generation-screen-v1',purpose:'disclosed development screen, NOT independent or training fit',baseCommit:'6edd769b08d62df351e5e7ecb7e8e5051ce705f1',patchSha:expectedPatch,sourceHashes,
 sourceDeclarationSha:contentHash(old),reservedHash,scenarioRows:ids.map(id=>old.scenarioRows.find((x:any)=>x.id===id)),assignments,
 budgetMs:3000,maxSimulations:256,maxCommands:600,maxGameMs:180000,plannerSeed:0x50524143,style:'balanced',legacy:'heuristic',candidate:'target-aware-v1 generation only',gate,
 audit:'same seed and setup within each mirrored candidate-seat pair; second seed uses reversed factions. Accepted turn-start objective plans measured at own end, actual displacement/declaration/attack resolution separately. Realized means matching target and source after chosen movement in same own turn; resolved shot or charge displacement, not claimed causal. No selective reruns/substitution. Stop on source drift, preserve partial on runtime issue.'};
await mkdir(out,{recursive:true});
if(process.argv.includes('--declare')){
 await write('plan.json',plan);console.log(JSON.stringify({planSha:contentHash(plan),sourceScriptSha:sourceHashes['scripts/practice/soft-combat-generation-screen.ts'],assignments,scenarioKeys:plan.scenarioRows.map((s:any)=>s.scenarioKey),gate}));process.exit(0);
}
if(!process.argv.includes('--games')||contentHash(await read(join(out,'plan.json')))!==contentHash(plan))throw Error('sealed plan mismatch');
const unit=(id:string)=>id.split('-').slice(0,2).join('-'),other=(s:Seat):Seat=>s===1?2:1;
const board=(s:Snapshot,seat:Seat,id?:string)=>(s.models??[]).filter(m=>m.owner===seat&&m.wounds>0&&m.position&&(!id||unit(m.id)===id));
const vp=(s:Snapshot,seat:Seat)=>{const a=s.scores?.[seat];return {primary:a?.primary??0,secondary:a?.secondary??0,total:(a?.primary??0)+(a?.secondary??0)+(a?.battleReady??0)};};
const positionChanged=(before:Snapshot,after:Snapshot,seat:Seat,id?:string)=>board(after,seat,id).some(m=>{const p=board(before,seat,id).find(x=>x.id===m.id)?.position;return p&&Math.hypot(p.x-m.position!.x,p.y-m.position!.y,(p.z??0)-(m.position!.z??0))>1e-6;});
const occupied=(s:Snapshot,seat:Seat,id:string,i:number)=>!!s.layout?.objectives[i]&&board(s,seat,id).some(m=>P.modelInObjectiveRange(m,s.layout!.objectives[i]));
const ctrl=(s:Snapshot,i:number)=>P.objectiveControlForState(s)[i]?.controller;
const percentile=(v:number[],p:number)=>v.length?[...v].sort((a,b)=>a-b)[Math.max(0,Math.ceil(p*v.length)-1)]:0;
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
const results:any[]=[];
for(const a of assignments){
 console.log(JSON.stringify({start:a.id,seed:a.seed,candidateSeat:a.candidateSeat,planSha:contentHash(plan)}));
 const scenario=scenarios[a.scenario],turns=new Map<string,any>(),chosen:any[]=[],meta={calls:0,hints:0,wrongMode:0};
 const budget={style:'balanced' as const,roleAllocation:'legacy' as const,budgetMs:plan.budgetMs,maxSimulations:plan.maxSimulations,plannerSeed:plan.plannerSeed};
 try{
 const game=await runPracticeGame(scenario,{seed:a.seed,swap:a.swap,maxCommands:plan.maxCommands,maxGameMs:plan.maxGameMs,
   policies:{1:{...budget,...(a.candidateSeat===1?{combatGeneration:'target-aware-v1' as const}:{})},2:{...budget,...(a.candidateSeat===2?{combatGeneration:'target-aware-v1' as const}:{})}},
   onDecision(sim,seat,d){
     const version=sim.version,id=d.plan.round+':'+seat;
     if(d.roleAllocationUsed!=='legacy'||seat!==a.candidateSeat&&d.combatIntents)meta.wrongMode++;
     if(d.combatIntents){meta.calls++;meta.hints+=sum(d.combatIntents.map(x=>x.targets.length));}
     if(d.plan.phase===0&&!turns.has(id)){const s=sim.observe(seat);if(s.firstPlayer&&!s.preBattle&&s.active===seat)turns.set(id,{start:s,plan:d.plan,version});}
     const r=d.explanation[0];
     if(d.action.type==='reformUnit'&&r?.startsWith('experimental target-aware ')){
       const target=r.split(' ')[2],source=unit(d.action.id),hint=d.combatIntents?.find(x=>x.unit===source);
       chosen.push({seat,version,round:d.plan.round,source,target,reason:r,hints:hint?.targets.filter(h=>h.targetUnit===target),heldObjectives:hint?.heldObjectives??[]});
       if(seat!==a.candidateSeat||!hint?.targets.some(h=>h.targetUnit===target))meta.wrongMode++;
     }
   }});
 const events=game.sim.events(),participants=Object.fromEntries(([1,2] as const).map(seat=>[seat,{mode:seat===a.candidateSeat?'target-aware-v1':'legacy',score:vp(game.state,seat),
  goals:0,goalMet:0,holders:0,holderRetained:0,moveCommands:0,chargeDeclarations:0,chargeDisplacements:0,rangedDeclarations:0,meleeDeclarations:0,resolvedAttacks:0,resolvedTargetWounds:0,missionDeclarations:0,woundsLost:0,decisions:0,fallback:0,p95DecisionMs:0,probeOverruns:0,timeOverruns:0}])) as Record<Seat,any>;
 for(const e of events){
   const b=e.before,n=e.after,p=participants[e.actor],act=e.action;
   if(!b.firstPlayer||b.preBattle||b.finished)continue;
   if(b.active===e.actor&&positionChanged(b,n,e.actor)){
     if(b.phase===1)p.moveCommands++;
     if(b.phase===3)p.chargeDisplacements++;
   }
   if(act.type==='rollCharge')p.chargeDeclarations++;
   if(act.type==='proposeShot')p[act.mode==='melee'?'meleeDeclarations':'rangedDeclarations']++;
   if(['beginCleanse','beginPlunder','beginDeathTrap','designateBeacon','beginObjectiveMissionAction','beginVanguardOperation','assignBurdenGuards'].includes(act.type))p.missionDeclarations++;
   if(b.pending?.type==='shot'&&n.pending?.type!=='shot'){
     const shot=b.pending,attacker=unit(shot.attacker),target=unit(shot.target),owner=Number(attacker[0]) as Seat;
     participants[owner].resolvedAttacks++;
     const wounds=sum((b.models??[]).filter(m=>unit(m.id)===target).map(m=>Math.max(0,m.wounds-(n.models?.find(q=>q.id===m.id)?.wounds??0))));
     participants[owner].resolvedTargetWounds+=wounds;
   }
   for(const seat of [1,2] as const)participants[seat].woundsLost+=sum((b.models??[]).filter(m=>m.owner===seat).map(m=>Math.max(0,m.wounds-(n.models?.find(q=>q.id===m.id)?.wounds??0))));
   if(b.phase===4&&(n.active!==b.active||n.round!==b.round||n.finished)){
     const t=turns.get(b.round+':'+b.active);if(!t)continue;const p=participants[b.active];
     for(const g of t.plan.assignments.filter((g:any)=>g.objective!==undefined&&['hold','capture','deny','mission'].includes(g.task)&&board(t.start,b.active,g.unit).length)){
       const i=g.objective,end=occupied(b,b.active,g.unit,i),held=ctrl(b,i);
       p.goals++;if(end&&(g.task==='deny'?held!==other(b.active):held===b.active))p.goalMet++;
       if(g.task==='hold'&&occupied(t.start,b.active,g.unit,i)&&ctrl(t.start,i)===b.active){p.holders++;if(end&&held===b.active)p.holderRetained++;}
     }
   }
 }
 const opportunities=chosen.map(c=>{
   const event=events.find(e=>e.version===c.version+1&&e.actor===c.seat&&e.action.type==='reformUnit');
   const later=events.filter(e=>e.version>c.version+1&&e.before.round===c.round&&e.before.active===c.seat);
   const declarations=later.filter(e=>e.actor===c.seat&&e.action.type==='proposeShot'&&unit(e.action.attacker)===c.source&&unit(e.action.target)===c.target);
   const charge=later.filter(e=>e.actor===c.seat&&e.action.type==='rollCharge'&&unit(e.action.id)===c.source&&e.action.targets.includes(c.target));
   const chargeMoves=later.filter(e=>e.actor===c.seat&&e.before.phase===3&&positionChanged(e.before,e.after,c.seat,c.source)&&charge.some(q=>q.version<e.version));
   const resolved=later.filter(e=>e.before.pending?.type==='shot'&&e.after.pending?.type!=='shot'&&unit(e.before.pending.attacker)===c.source&&unit(e.before.pending.target)===c.target&&declarations.some(q=>q.version<e.version));
   const wounds=sum(resolved.map(e=>sum((e.before.models??[]).filter(m=>unit(m.id)===c.target).map(m=>Math.max(0,m.wounds-(e.after.models?.find(q=>q.id===m.id)?.wounds??0))))));
   return {...c,accepted:!!event,displaced:!!event&&positionChanged(event.before,event.after,c.seat,c.source),
    heldRetainedAtMove:!!event&&c.heldObjectives.every((i:number)=>occupied(event.after,c.seat,c.source,i)&&ctrl(event.after,i)===c.seat),
    attackDeclarations:declarations.map(e=>e.version),chargeDeclarations:charge.map(e=>e.version),chargeDisplacements:chargeMoves.map(e=>e.version),resolvedAttacks:resolved.map(e=>e.version),resolvedTargetWounds:wounds};
 });
 for(const seat of [1,2] as const){
   const ds=game.decisions.filter(d=>d.seat===seat),p=participants[seat];p.decisions=ds.length;p.fallback=ds.filter(d=>d.fallback).length;p.p95DecisionMs=percentile(ds.map(d=>d.elapsedMs),.95);p.probeOverruns=ds.filter(d=>d.simulations>plan.maxSimulations).length;p.timeOverruns=ds.filter(d=>d.elapsedMs>plan.budgetMs).length;
 }
 const replay=await replayTape(scenario.config,game.tape),exactReplay=replay.ok&&contentHash(replay.snapshot)===game.digest;
 const own=participants[a.candidateSeat].score,opp=participants[other(a.candidateSeat)].score;
 const row={assignment:a,finished:game.finished,illegal:game.illegal,failure:game.failure,commands:game.tape.entries.length,exactReplay,actualTerminal:!!game.state.finished,firstPlayer:game.state.firstPlayer,
  tapeSha:contentHash(game.tape),metrics:game.metrics,participants,meta,chosen:opportunities.length,realized:opportunities.filter(o=>o.resolvedAttacks.length||o.chargeDisplacements.length).length,vpDiff:own.total-opp.total};
 await write(a.id+'.json',{row,tape:game.tape,decisions:game.decisions,opportunities,replay:replay.ok?{ok:true,steps:replay.steps}:replay});
 results.push(row);console.log(JSON.stringify(row));
 }catch(error){await write(a.id+'-error.json',{assignment:a,error:String(error)});throw error;}
 if(canonicalJson(await hashes())!==canonicalJson(sourceHashes))throw Error('runtime source drift after '+a.id);
 globalThis.gc?.();
}
const rate=(x:number,y:number)=>y?x/y:0;
const pair=(r:any,seat:'candidate'|'legacy')=>r.participants[seat==='candidate'?r.assignment.candidateSeat:other(r.assignment.candidateSeat)];
const metrics=(rs:any[])=>{
 const x=rs.map(r=>pair(r,'candidate')),y=rs.map(r=>pair(r,'legacy')),sumk=(a:any[],key:string)=>sum(a.map(p=>p[key])),mean=(a:number[])=>sum(a)/a.length;
 return {games:rs.length,valid:rs.filter(r=>r.finished&&r.actualTerminal&&r.exactReplay&&!r.illegal&&!r.meta.wrongMode).length,matchScore:mean(rs.map(r=>r.vpDiff>0?1:r.vpDiff===0?.5:0)),meanVp:mean(rs.map(r=>r.vpDiff)),
 chosen:sum(rs.map(r=>r.chosen)),realized:sum(rs.map(r=>r.realized)),chosenGames:rs.filter(r=>r.chosen>0).length,realizedGames:rs.filter(r=>r.realized>0).length,
 primaryDiff:mean(x.map((p,i)=>p.score.primary-y[i].score.primary)),missionDiff:mean(x.map((p,i)=>p.score.primary+p.score.secondary-y[i].score.primary-y[i].score.secondary)),
 goalRates:[rate(sumk(x,'goalMet'),sumk(x,'goals')),rate(sumk(y,'goalMet'),sumk(y,'goals'))],holderRates:[rate(sumk(x,'holderRetained'),sumk(x,'holders')),rate(sumk(y,'holderRetained'),sumk(y,'holders'))],
 fallbacks:[rate(sumk(x,'fallback'),sumk(x,'decisions')),rate(sumk(y,'fallback'),sumk(y,'decisions'))],p95GameDecisionMs:[percentile(x.map(p=>p.p95DecisionMs),.95),percentile(y.map(p=>p.p95DecisionMs),.95)],
 probeOverruns:sumk(x,'probeOverruns')+sumk(y,'probeOverruns'),timeOverruns:sumk(x,'timeOverruns')+sumk(y,'timeOverruns')};
};
const m=metrics(results),byScenario=ids.map(id=>({id,...metrics(results.filter(r=>r.assignment.scenarioId===id))})),bySeat=([1,2] as const).map(seat=>({seat,...metrics(results.filter(r=>r.assignment.candidateSeat===seat))}));
const passes=m.valid===16&&m.matchScore>=gate.matchScoreMin&&m.meanVp>=gate.meanVpMin&&m.chosen>=gate.minChosenTargetMoves&&m.chosenGames>=gate.minGamesChosen&&byScenario.filter(r=>r.chosen>0).length>=gate.minFamiliesChosen&&m.realizedGames>=gate.minGamesRealized&&byScenario.filter(r=>r.realized>0).length>=gate.minFamiliesRealized&&m.primaryDiff>=-gate.maxPrimaryMeanDeficit&&m.missionDiff>=-gate.maxCombinedMissionMeanDeficit&&m.goalRates[0]>=m.goalRates[1]-gate.maxGoalRateDeficit&&m.holderRates[0]>=m.holderRates[1]-gate.maxHolderRateDeficit&&m.fallbacks[0]<=m.fallbacks[1]+gate.fallbackRateDeficit&&m.p95GameDecisionMs[0]<=m.p95GameDecisionMs[1]*gate.p95Ratio+gate.p95AllowanceMs&&!m.probeOverruns&&!m.timeOverruns;
await write('summary.json',{planSha:contentHash(plan),metrics:m,byScenario,bySeat,passes,disposition:passes?'nomination only, independent check required':'do not promote',results});
console.log(JSON.stringify({metrics:m,byScenario,bySeat,passes}));
