/** Disclosed-only paired heuristic ablation of the opt-in allocator.
 * No model from the prior feature semantics, no independent evaluation.
 * Exact replay and actual start-plan / turn-end proxies. */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import type {Seat,Snapshot,Command} from '@techlab/protocol';
import {modelInObjectiveRange,objectiveControlForState} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {canonicalJson,contentHash,replayTape} from '../../apps/server/practice/simulator.ts';
import type {TurnPlan,RoleAllocationMode} from '../../apps/server/practice/strategy.ts';

const args=process.argv.slice(2),out=args.includes('--out')?args[args.indexOf('--out')+1]:'.practice-artifacts/role-candidate/comparison';
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const runtimePaths=['apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/runner.ts',
  'apps/server/practice/candidates.ts','apps/server/practice/scenarios.ts','apps/server/practice/simulator.ts','apps/server/practice/observation.ts',
  'apps/server/match.ts','apps/server/command-step.ts','apps/server/match-random.ts','packages/protocol/index.ts','packages/protocol/geometry.ts',
  'data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json','scripts/practice/compare-role-allocation.ts'];
const hashes=async()=>Object.fromEntries(await Promise.all(runtimePaths.map(async p=>[p,sha(await readFile(p))])));
const sourceHashes=await hashes(),scenario=await loadPracticeScenario();
const assignments=[{id:'R1',seed:52731,seats:{1:'role-aware-candidate',2:'legacy'}},{id:'R2',seed:60650,seats:{1:'legacy',2:'role-aware-candidate'}}] as const;
const budget={budgetMs:3000,maxSimulations:256,style:'balanced' as const};
const plan={version:'role-allocation-disclosed-ablation-v1',purpose:'two disclosed seeds only; heuristic role allocator candidate vs legacy; not strength/admission',
  scenarioId:scenario.id,rulesVersion:scenario.config.rulesVersion,sourceHashes,assignments,budget,
  maxCommands:1500,maxGameMs:300000,metrics:'actual start command phase plans; objective goal proxy at last own phase4 snapshot; actual accepted displacement and declarations; actual VP, final material not inferred causal'};
await mkdir(out,{recursive:true});await writeFile(join(out,'plan.json'),canonicalJson(plan)+'\n',{flag:'wx'});
const seats=[1,2] as const,other=(s:Seat):Seat=>s===1?2:1;
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const board=(s:Snapshot,seat:Seat,id?:string)=>s.models?.filter(m=>m.owner===seat&&m.wounds>0&&m.position&&(!id||unit(m.id)===id))??[];
const goalRange=(s:Snapshot,seat:Seat,id:string,o:number)=>s.layout?.objectives[o]&&board(s,seat,id).some(m=>modelInObjectiveRange(m,s.layout!.objectives[o]));
const ctrl=(s:Snapshot,index:number,control:ReturnType<typeof objectiveControlForState>)=>s.objectiveState?.[index]?.override?s.objectiveState[index].override!.controller:control[index]?.controller??null;
const vp=(s:Snapshot,seat:Seat)=>{const p=s.scores?.[seat];return {primary:p?.primary??0,secondary:p?.secondary??0,total:(p?.primary??0)+(p?.secondary??0)+(p?.battleReady??0)};};
type Turn={id:string;seat:Seat;round:number;plan:TurnPlan;start:Snapshot;startVersion:number};
type Row={id:string;seed:number;finished:boolean;illegal:number;replay:boolean;steps:number;failure?:string;
  layout?:string;firstPlayer?:Seat;participants:Record<Seat,any>;rawSha?:string};
const rows:Row[]=[];
for(const assignment of assignments){
  console.log(JSON.stringify({start:assignment.id,seed:assignment.seed}));
  const turns=new Map<string,Turn>();
  const result=await runPracticeGame(scenario,{seed:assignment.seed,maxCommands:plan.maxCommands,maxGameMs:plan.maxGameMs,
    policies:{1:{...budget,roleAllocation:assignment.seats[1]},2:{...budget,roleAllocation:assignment.seats[2]}},
    onDecision(sim,seat,decision){
      const s=sim.observe(seat),id=s.round+':'+seat;
      if(s.firstPlayer&&!s.preBattle&&s.active===seat&&s.phase===0&&!turns.has(id)){
        turns.set(id,{id,seat,round:s.round,plan:decision.plan,start:s,startVersion:sim.version});
      }
    }});
  const replay=await replayTape(scenario.config,result.tape),verified=replay.ok&&contentHash(replay.snapshot)===result.digest;
  if(canonicalJson(await hashes())!==canonicalJson(sourceHashes))throw Error('candidate source changed');
  const participants=Object.fromEntries(seats.map(seat=>[seat,{seat,mode:assignment.seats[seat],turns:0,
    roleCombatTotal:0,roleCombatObjective:0,roleCombatDedicated:0,reservedTurns:0,essentialHomeAssignments:0,
    objectiveAssignments:0,goalMet:0,initialOutside:0,arrival:0,initialHold:0,holdRetained:0,
    phaseMovementCommands:0,chargeMovementCommands:0,shots:0,melee:0,charges:0,missionDeclarations:0,
    cpDecreases:0,cpIncreases:0,woundsLost:0,score:vp(result.state,seat),
    fallback:0,decisionCount:0,p95DecisionMs:0,probeOverruns:0,timeOverruns:0,probes:0}])) as Record<Seat,any>;
  const turnAudits:any[]=[];
  const moved=(before:Snapshot,after:Snapshot,seat:Seat)=>board(after,seat).some(m=>{
    const old=board(before,seat).find(x=>x.id===m.id)?.position;
    return old&&Math.hypot(old.x-m.position!.x,old.y-m.position!.y,(old.z??0)-(m.position!.z??0))>1e-6;
  });
  for(const e of result.sim.events()){
    const {before,after,actor,action}=e;
    if(!before.firstPlayer||before.preBattle||before.finished)continue;
    const p=participants[actor],own=before.active===actor;
    if(own&&['reformUnit','moveUnit','finishFallBack','finishProximityMove','arriveUnit','positionSelection'].includes(action.type)&&moved(before,after,actor)){
      if(before.phase===1)p.phaseMovementCommands++;
      if(before.phase===3)p.chargeMovementCommands++;
    }
    if(action.type==='proposeShot')p[action.mode==='melee'?'melee':'shots']++;
    if(action.type==='rollMeleeAttacks')p.melee++;
    if(action.type==='rollCharge')p.charges++;
    if(['beginCleanse','beginPlunder','beginDeathTrap','designateBeacon','beginObjectiveMissionAction','beginVanguardOperation','assignBurdenGuards'].includes(action.type))p.missionDeclarations++;
    for(const seat of seats){
      const row=participants[seat],cp=(after.scores?.[seat]?.cp??0)-(before.scores?.[seat]?.cp??0);
      if(cp<0)row.cpDecreases-=cp;else row.cpIncreases+=cp;
      for(const m of after.models??[])if(m.owner===seat){const old=before.models?.find(x=>x.id===m.id);if(old&&old.wounds>m.wounds)row.woundsLost+=old.wounds-m.wounds;}
    }
    if(before.phase===4&&(after.active!==before.active||after.round!==before.round||after.finished)){
      const id=before.round+':'+before.active,t=turns.get(id);
      if(!t)continue;
      const row=participants[t.seat],s=t.start,c0=objectiveControlForState(s),c1=objectiveControlForState(before),details=[];
      row.turns++;
      const combat=t.plan.assignments.filter(a=>a.role==='assault'||a.role==='fire-support');
      row.roleCombatTotal+=combat.length;row.roleCombatObjective+=combat.filter(a=>a.objective!==undefined).length;
      row.roleCombatDedicated+=combat.filter(a=>a.objective===undefined&&['engage','fire-support','screen'].includes(a.task)).length;
      if(t.plan.assignments.some(a=>a.combatReserved))row.reservedTurns++;
      row.essentialHomeAssignments+=t.plan.assignments.filter(a=>a.coverageEssential&&a.objective!==undefined&&t.plan.objectives[a.objective].territory==='home').length;
      for(const a of t.plan.assignments.filter(a=>a.objective!==undefined&&['hold','capture','deny','mission'].includes(a.task)&&board(s,t.seat,a.unit).length)){
        const i=a.objective!,startPresent=!!goalRange(s,t.seat,a.unit,i),endPresent=!!goalRange(before,t.seat,a.unit,i),
          ownsStart=ctrl(s,i,c0)===t.seat,ownsEnd=ctrl(before,i,c1)===t.seat,denies=ctrl(before,i,c1)!==other(t.seat);
        const success=endPresent&&(a.task==='deny'?denies:ownsEnd);
        row.objectiveAssignments++;if(success)row.goalMet++;
        if(!startPresent){row.initialOutside++;if(endPresent)row.arrival++;}
        if(a.task==='hold'&&startPresent&&ownsStart){row.initialHold++;if(endPresent&&ownsEnd)row.holdRetained++;}
        details.push({unit:a.unit,objective:i,task:a.task,startPresent,endPresent,ownsStart,ownsEnd,success});
      }
      turnAudits.push({id,seat:t.seat,startVersion:t.startVersion,endVersion:e.version-1,plan:t.plan,details});
    }
  }
  for(const seat of seats){
    const d=result.decisions.filter(x=>x.seat===seat),ms=d.map(x=>x.elapsedMs).sort((a,b)=>a-b),p=participants[seat];
    p.decisionCount=d.length;p.p95DecisionMs=ms.length?ms[Math.ceil(.95*ms.length)-1]:0;
    p.fallback=d.filter(x=>x.fallback).length;p.probes=d.reduce((n,x)=>n+x.simulations,0);
    p.probeOverruns=d.filter(x=>x.simulations>budget.maxSimulations).length;p.timeOverruns=d.filter(x=>x.elapsedMs>budget.budgetMs).length;
  }
  const row:Row={id:assignment.id,seed:assignment.seed,finished:result.finished,illegal:result.illegal,replay:verified,
    steps:result.tape.entries.length,failure:result.failure,layout:result.state.layout?.id,firstPlayer:result.state.firstPlayer,participants};
  const raw=canonicalJson({row,tape:result.tape,final:result.state,decisions:result.decisions,turnAudits})+'\n';
  await writeFile(join(out,assignment.id+'.json'),raw,{flag:'wx'});row.rawSha=sha(Buffer.from(raw));rows.push(row);
  await writeFile(join(out,'summary.json'),canonicalJson({planHash:sha(await readFile(join(out,'plan.json'))),rows})+'\n');
  console.log(JSON.stringify(row));
}
