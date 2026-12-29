/** Separate disclosed generation/charge-ranking-only screen. The 16 source
 * assignments, setup seeds and gate were sealed before any game. No old
 * held/closed inputs, model fitting, substitutions, or promotion. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import * as P from '@techlab/protocol';
import type {Snapshot,Seat,Command} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,canonicalJson,contentHash,replayTape,type Tape,type PracticeConfig} from '../../apps/server/practice/simulator.ts';
import {decisionOwners,isPracticeAction,candidateCoverage} from '../../apps/server/practice/candidates.ts';
import {choosePracticeAction,type PracticeDecision} from '../../apps/server/practice/policy.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';
import {describeEvaluationScenario,practiceExecutionFingerprint} from '../../apps/server/practice/evaluation-runner.ts';
import {evaluationScenarioKey} from '../../apps/server/practice/evaluation.ts';

type Action=Command['action'];type Roll=Extract<Action,{type:'rollCharge'}>;
const args=process.argv.slice(2),opt=(n:string)=>{const i=args.indexOf('--'+n);return i<0?undefined:args[i+1];};
const src=opt('source'),out=opt('out'),declare=args.includes('--declare'),run=args.includes('--run');
if(!src||!out||declare===run)throw Error('require --source --out and exactly --declare or --run');
const POOL_SHA='35ec86afaa3c34d3b90d5a229e8de82eb0bb5eac38a2a3941c42e06a6bde3f23',POOL_CANONICAL='8873b81a833c18f7aa80cf7cf6aa777cbf5d8537783a57ee2651793f98d3279c',
 DECLARATION_SHA='a219359a73c0301ffb3ccab0114807008f7794b93cc69b894e7873f00e4f2bcc';
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),hash=async(p:string)=>sha(await readFile(p));
const put=async(name:string,x:unknown)=>{const b=canonicalJson(x)+'\n';await writeFile(join(out,name),b,{flag:'wx'});return sha(b);};
const poolPath=join(src,'pool.json'),declarationPath=join(src,'declaration.json');
if(await hash(poolPath)!==POOL_SHA||await hash(declarationPath)!==DECLARATION_SHA)throw Error('sealed charge source bytes differ');
const pool=await read(poolPath);assert.equal(contentHash(pool),POOL_CANONICAL);
assert.equal(pool.eligible,4);assert.equal(pool.gameplayCommands,0);assert.equal(pool.scoreRead,false);
assert.equal(pool.assignments.length,16);assert.equal(pool.cases.length,4);assert.equal(pool.setupProofs,16);
assert.equal(new Set(pool.assignments.map(a=>a.id)).size,16);assert.equal(new Set(pool.cases.map(c=>c.key)).size,4);
const base=await loadPracticeScenario(),sourceFingerprint=await practiceExecutionFingerprint();
const policyPins=Object.fromEntries(await Promise.all(['apps/server/practice/charge-target-ranking.ts','apps/server/practice/policy.ts','apps/server/practice/candidates.ts','apps/server/practice/strategy.ts','apps/server/practice/runner.ts','scripts/practice/charge-target-screen.ts'].map(async p=>[p,await hash(p)])));
const cases=new Map<string,{source:any;config:PracticeConfig;setups:Map<string,Tape>}>();
const setupKey=(a:any)=>[a.seed,a.swap,a.first].join(':');
const preflight:any[]=[];
async function seededSetup(config:PracticeConfig,tape:Tape,seed:number){
 const sim=new PracticeSimulator(config,tape.initial,seed);
 for(const e of tape.entries){
  assert.ok(isPracticeAction(e.action),'sealed setup illegal policy action');
  const ev=await sim.dispatch(e.actor,e.action);
  assert.equal(contentHash(ev.after),e.digest,'seeded setup state mismatch');assert.equal(canonicalJson(ev.random),canonicalJson(e.random),'seeded setup entropy mismatch');
  assert.equal(canonicalJson(ev.vp),canonicalJson(e.vp));
 }
 assert.equal(contentHash(sim.tape()),contentHash(tape));return sim;
}
for(const c of pool.cases){
 const layouts=base.layouts.filter(l=>l.id===c.layout);assert.equal(layouts.length,1);assert.equal(contentHash(layouts),c.layoutHash);
 assert.equal(contentHash(base.missionPack),c.missionPackHash);assert.equal(c.rulesVersion,base.config.rulesVersion);
 const config={...base.config,layouts},scenario={id:c.id,seats:c.rosters,layouts,missionPack:base.missionPack,config};
 assert.equal(evaluationScenarioKey(describeEvaluationScenario(scenario,c.description.seed)),c.key);
 assert.ok(!pool.excludedKeys.includes(c.key));assert.ok(candidateCoverage({1:c.rosters[1].roster,2:c.rosters[2].roster},{1:[c.rosters[1].detachment],2:[c.rosters[2].detachment]}).supported);
 const setups=new Map<string,Tape>();
 for(const setup of c.setups){
  const path=join(src,setup.filename);assert.equal(await hash(path),setup.fileSha);const tape=await read(path) as Tape;
  assert.equal(contentHash(tape),setup.tapeSha);assert.equal(tape.entries.length,setup.commands);assert.ok(setup.stoppedBeforeGameplay);
  const replay=await replayTape(config,tape);assert.ok(replay.ok&&replay.steps===setup.commands&&contentHash(replay.snapshot)===setup.snapshotSha);
  const sim=await seededSetup(config,tape,setup.seed);assert.equal(sim.snapshot().firstPlayer,setup.first);assert.equal(contentHash(sim.snapshot()),setup.snapshotSha);
  setups.set(setupKey(setup),tape);preflight.push({scenarioId:c.id,first:setup.first,swap:setup.swap,seed:setup.seed,commands:setup.commands,exact:true,seededExact:true,tapeSha:setup.tapeSha});
 }
 cases.set(c.id,{source:c,config,setups});
}
assert.equal(preflight.length,16);
const budget=pool.runBudget,gate=pool.strictGate;
assert.deepEqual([budget.budgetMs,budget.maxSimulations,budget.maxCommands,budget.maxGameMs,budget.plannerSeed,budget.style],[3000,256,600,180000,0x50524143,'balanced']);
const plan={version:'charge-target-screen-execution-v1',scope:'disclosed charge-target ranking screen only; no independent admission or fit',
 sourcePoolSha:POOL_SHA,sourceDeclarationSha:DECLARATION_SHA,sourceFingerprint,policyPins,preflight,
 assignments:pool.assignments,budget,gate,
 audit:'Actual fixed seeded setup common to both modes; actual post-setup decisions keyed by version, actor, observation SHA, action, explicit mode, legal scored charge-target alternatives and unchanged prior before rerank. Replay exact prefix+game and per-decision observation, re-probe audited charge alternatives on visible state using independent planner seed. No actual future random reading.',
 commandCap:'Full tape including fixed setup must not exceed sealed maxCommands; game wall budget begins after fixed setup',
 denominator:'Candidate true choices = actual accepted charge declaration with >=2 distinct same-unit scored engine legal targets and prior in set; changed target = actual accepted candidate different from unchanged prior same unit; matching displaced = changed target declared then actual successful charge transition with source displacement and living member engaged declared target. Goal/holder rates across actual turn-start plans, qualifying family requires both sides meeting source denominator. Speed p95 of per-game player p95. Failed game kept, no substitution.'};
if(declare){await mkdir(out,{recursive:false});const planSha=await put('plan.json',plan);console.log(JSON.stringify({planSha,sourceFingerprint,setupProofs:preflight.length,setupCommands:preflight.reduce((n,r)=>n+r.commands,0),games:0}));process.exit(0);}
const expectedPlan=opt('plan-sha');if(!expectedPlan||await hash(join(out,'plan.json'))!==expectedPlan||canonicalJson(await read(join(out,'plan.json')))!==canonicalJson(plan))throw Error('strict current execution plan mismatch; declare first');
const unit=(id:string)=>id.split('-').slice(0,2).join('-'),other=(s:Seat):Seat=>s===1?2:1;
const living=(s:Snapshot,id:string)=>s.models?.filter(m=>unit(m.id)===id&&m.position&&m.wounds>0)??[];
const vp=(s:Snapshot,seat:Seat)=>{const v=s.scores?.[seat];return {primary:v?.primary??0,secondary:v?.secondary??0,total:(v?.primary??0)+(v?.secondary??0)+(v?.battleReady??0)};};
const holders=(s:Snapshot,seat:Seat,i:number)=>[...new Set((P.objectiveControlForState(s)[i]?.contributing??[]).filter(id=>s.models?.some(m=>m.id===id&&m.owner===seat&&m.wounds>0)).map(unit))];
const ctrl=(s:Snapshot,i:number)=>P.objectiveControlForState(s)[i]?.controller??null;
const targets=(a:Action)=>a.type==='rollCharge'&&a.targets?.length===1?a.targets[0]:undefined;
const material=(s:Snapshot,id:string)=>({wounds:s.models?.filter(m=>unit(m.id)===id).reduce((n,m)=>n+Math.max(0,m.wounds),0)??0,living:living(s,id).length});
const positions=(s:Snapshot,id:string)=>Object.fromEntries(living(s,id).map(m=>[m.id,m.position!]));
const dist=(p:{x:number;y:number;z?:number},q:{x:number;y:number;z?:number})=>Math.hypot(p.x-q.x,p.y-q.y,(p.z??0)-(q.z??0));
const percentile=(xs:number[],p=.95)=>xs.length?[...xs].sort((a,b)=>a-b)[Math.max(0,Math.ceil(xs.length*p)-1)]:0;
function validateDecision(d:PracticeDecision,seat:Seat,candidateSeat:Seat){
 assert.equal(d.roleAllocationUsed,'legacy');assert.equal(d.chargeTargetRankingUsed,seat===candidateSeat?'target-specific-v1':undefined);
 assert.equal(d.intentScored,undefined);assert.equal(d.intentResidual,undefined);assert.equal(d.intentFallback,undefined);assert.ok(!d.searchChanged);
 const c=d.chargeChoiceAudit,t=d.chargeRankingTrace;
 if(!c){assert.equal(t,undefined);return;}
 assert.equal(c.baseline.type,'rollCharge');assert.ok(c.legalTargets.length&&c.legalTargets.every(q=>q.action.type==='rollCharge'&&Number.isFinite(q.score)&&targets(q.action)));
 assert.ok(c.legalTargets.some(q=>contentHash(q.action)===contentHash(c.baseline)));
 if(t){
  assert.equal(seat,candidateSeat);assert.equal(contentHash(t.baseline),contentHash(c.baseline));assert.ok(c.legalTargets.some(q=>contentHash(q.action)===contentHash(t.alternate)));
  assert.equal(contentHash(d.action),contentHash(t.changed?t.alternate:t.baseline));
 }else assert.equal(contentHash(d.action),contentHash(c.baseline));
}
const initPlayer=()=>({decisions:0,fallbacks:0,overBudget:0,probeOverruns:0,times:[] as number[],goals:0,goalMet:0,holders:0,holderRetained:0,successors:0,chargeDeclarations:0,successfulDisplacements:0,failedCharges:0,trueChoices:0,changedDeclarations:0,changedDisplacements:0,actualMatchedMeleeDeclarations:0,actualMatchedMeleeResolved:0,attributedWounds:0,goalRows:[] as unknown[],chargeRows:[] as any[]});
const results:any[]=[];
for(const assignment of plan.assignments){
 assert.equal(await practiceExecutionFingerprint(),sourceFingerprint);
 for(const [p,h] of Object.entries(policyPins))assert.equal(await hash(p),h);
 const c=cases.get(assignment.scenarioId)!;assert.equal(c.source.key,assignment.scenarioKey);
 const setup=c.setups.get(setupKey(assignment));assert.ok(setup);
 const sim=await seededSetup(c.config,setup,assignment.seed),startCount=sim.tape().entries.length,started=performance.now(),audit:any[]=[],turns=new Map<string,{plan:PracticeDecision['plan'];start:Snapshot;version:number}>(),players={1:initPlayer(),2:initPlayer()};
 let failure:string|null=null,illegal=0;
 console.log(JSON.stringify({start:assignment.id,setupCommands:startCount}));
 try{
  for(let n=0;n<budget.maxCommands-startCount&&!sim.finished;n++){
   if(performance.now()-started>budget.maxGameMs){failure='game budget expired';break;}
   const before=sim.snapshot(),owners=decisionOwners(sim.observe(1),{layouts:c.config.layouts,missionPack:c.config.missionPack});
   if(!owners.length){failure='no decision owner';break;}
   const seat=owners.includes(before.active)?before.active:owners[0],observation=sim.observe(seat),version=sim.version,p=players[seat];
   const decision=await choosePracticeAction(observation,seat,{layouts:c.config.layouts,missionPack:c.config.missionPack,style:'balanced',roleAllocation:'legacy',
    budgetMs:budget.budgetMs,maxSimulations:budget.maxSimulations,plannerSeed:budget.plannerSeed,auditChargeChoices:true,...(seat===assignment.candidateSeat?{chargeTargetRanking:'target-specific-v1' as const}:{})});
   if(!decision){failure='no legal candidate';break;}
   validateDecision(decision,seat,assignment.candidateSeat);const action=decision.action;assert.ok(isPracticeAction(action));
   p.decisions++;p.fallbacks+=Number(decision.fallback);p.overBudget+=Number(decision.elapsedMs>budget.budgetMs);p.probeOverruns+=Number(decision.simulations>budget.maxSimulations);p.times.push(decision.elapsedMs);
   const record={seat,version,observationSha:contentHash(observation),action,mode:decision.chargeTargetRankingUsed??'legacy',allocation:decision.roleAllocationUsed,
    fallback:decision.fallback,elapsedMs:decision.elapsedMs,simulations:decision.simulations,chargeChoiceAudit:decision.chargeChoiceAudit??null,chargeRankingTrace:decision.chargeRankingTrace??null};
   audit.push(record);
   const turnKey=before.round+':'+seat;
   if(before.firstPlayer&&!before.preBattle&&before.active===seat&&before.phase===0&&!turns.has(turnKey))turns.set(turnKey,{plan:decision.plan,start:observation,version});
   let e;try{e=await sim.dispatch(seat,action,{version});}catch(err){illegal++;failure=String(err);break;}
   const after=e.after;
   if(action.type==='rollCharge'){
    const u=unit(action.id),ts=(action.targets??[]).map(unit),ca=decision.chargeChoiceAudit,trace=decision.chargeRankingTrace;
    const trueChoice=!!ca&&new Set(ca.legalTargets.map(q=>targets(q.action))).size>=2&&ca.baseline.type==='rollCharge'&&unit(ca.baseline.id)===u;
    const changed=!!trace?.changed&&trueChoice&&contentHash(action)!==contentHash(ca!.baseline)&&trace.alternate.type==='rollCharge'&&unit(trace.alternate.id)===u;
    const a=decision.plan.assignments.find(x=>x.unit===u);
    const relevance=decision.plan.objectives.filter(o=>o.priority>0&&ctrl(before,o.objective)===other(seat)&&P.objectiveControlForState(before)[o.objective]?.contributing?.some(id=>ts.includes(unit(id)))).map(o=>o.objective);
    p.chargeDeclarations++;p.trueChoices+=Number(trueChoice);p.changedDeclarations+=Number(changed);
    p.chargeRows.push({version,round:before.round,phase:before.phase,unit:u,targets:ts,positions:positions(before,u),trueChoice,changed,assignment:a??null,
      targetAligned:!!a?.targetUnit&&ts.includes(a.targetUnit),relevantObjectives:relevance,sourceTargetMaterial:ts.map(id=>({id,...material(before,id)})),
      prior:ca?.baseline??null,trace:trace??null,failed:!!P.chargeFor(after,action.id)?.failed,displaced:false,matchedMelee:[]});
   }
   // Exact accepted current charge-state successful transition and living
   // engagement with the declared target after actual displacement.
   for(const owner of [1,2] as const)for(const row of players[owner].chargeRows){
    if(row.round!==before.round||row.displaced||row.phase!==3)continue;
    const old=P.chargeFor(before,row.unit),now=P.chargeFor(after,row.unit);
    if(now?.failed&&!old?.failed)row.failed=true;
    if(!now?.successful||old?.successful||!row.targets.every((t:string)=>P.chargeTargetUnits(now).includes(t)))continue;
    const movement=Object.entries(positions(after,row.unit)).filter(([id])=>row.positions[id]).map(([id,to])=>({id,from:row.positions[id],to,distance:dist(row.positions[id],to)}));
    const engaged=row.targets.every((target:string)=>living(after,row.unit).some(m=>P.inMeleeRange(m,living(after,target))));
    if(movement.some(m=>m.distance>1e-7)&&engaged){
      row.displaced=true;row.failed=false;row.displacementVersion=e.version;row.displacement=movement;
      row.denialAfter=row.relevantObjectives.map(i=>({objective:i,controller:ctrl(after,i),enemyContributors:holders(after,other(owner),i)}));
      players[owner].successfulDisplacements++;players[owner].changedDisplacements+=Number(row.changed);
    }
   }
   if(action.type==='proposeShot'&&action.mode==='melee'){
    for(const row of p.chargeRows.filter(q=>q.round===before.round&&q.displaced&&q.unit===unit(action.attacker)&&q.targets.includes(unit(action.target)))){
     row.matchedMelee.push({kind:'declaration',version:e.version,action});p.actualMatchedMeleeDeclarations++;
    }
   }
   if(before.pending?.type==='shot'&&before.pending.mode==='melee'&&after.lastShot&&(after.lastShot.sequence??0)!==(before.lastShot?.sequence??0)){
    const shot=before.pending,owner=shot.player,ps=players[owner];for(const row of ps.chargeRows.filter(q=>q.round===before.round&&q.displaced&&q.unit===unit(shot.attacker)&&q.targets.includes(unit(shot.target)))){
     const pairs=[shot,...(shot.additionalWeapons??[])],exact=pairs.every(q=>unit(q.attacker)===row.unit&&row.targets.includes(unit(q.target??shot.target)))&&
      !!after.lastShot.dicePools?.length&&(after.lastShot.declarations??[]).every(d=>row.targets.includes(unit(d.targetId)));
     const wounds=exact?after.lastShot.dicePools!.flatMap(p=>p.damage).filter(d=>row.targets.includes(unit(d.id))).reduce((n,d)=>n+d.lost,0):null;
     row.matchedMelee.push({kind:'resolved',version:e.version,exactAttribution:exact,attributedLostWounds:wounds,actualTargetMaterial:row.targets.map(id=>({id,...material(after,id)}))});
     ps.actualMatchedMeleeResolved++;ps.attributedWounds+=wounds??0;
    }
   }
   if(before.phase===4&&(after.active!==before.active||after.round!==before.round||after.finished)){
    const t=turns.get(before.round+':'+before.active),owner=before.active,q=players[owner];
    if(t)for(const g of t.plan.assignments.filter(a=>a.objective!==undefined&&['hold','capture','deny','mission'].includes(a.task)&&living(t.start,a.unit).length)){
      const i=g.objective!,startH=holders(t.start,owner,i),endH=holders(before,owner,i),startHeld=ctrl(t.start,i)===owner&&startH.includes(g.unit),
       actualGoal=endH.includes(g.unit)&&(g.task==='deny'?ctrl(before,i)!==other(owner):ctrl(before,i)===owner);
      const successor=startHeld&&ctrl(before,i)===owner&&!endH.includes(g.unit)&&endH.some(id=>!startH.includes(id));
      q.goals++;q.goalMet+=Number(actualGoal);if(startHeld){q.holders++;q.holderRetained+=Number(ctrl(before,i)===owner&&endH.length>0);q.successors+=Number(successor);}
      q.goalRows.push({round:before.round,sourceVersion:t.version,unit:g.unit,role:g.role,task:g.task,objective:i,startHeld,actualGoal,startH,endH,endController:ctrl(before,i),successor});
    }
   }
  }
  if(!sim.finished&&!failure)failure='command limit exceeded';
 }catch(err){failure=String(err);}
 const tape=sim.tape(),check=new PracticeSimulator(c.config,tape.initial);let replaySteps=0,observationChecks=0,replayIssue:string|null=null;
 try{
  for(const [i,e] of tape.entries.entries()){
   if(i>=startCount){
    const d=audit[i-startCount];assert.ok(d);assert.equal(d.version,check.version);assert.equal(d.seat,e.actor);assert.equal(contentHash(d.action),contentHash(e.action));
    const obs=check.observe(e.actor);assert.equal(contentHash(obs),d.observationSha);observationChecks++;
    for(const q of d.chargeChoiceAudit?.legalTargets??[])withEvaluationSeed(budget.plannerSeed,()=>applyAction(structuredClone(obs),[],e.actor,q.action,c.config.layouts,c.config.missionPack));
   }
   const actual=await check.dispatch(e.actor,e.action,{exactRandom:e.random});assert.equal(contentHash(actual.after),e.digest);assert.equal(canonicalJson(actual.vp),canonicalJson(e.vp));replaySteps++;
  }
  assert.equal(contentHash(check.snapshot()),contentHash(sim.snapshot()));assert.equal(audit.length,tape.entries.length-startCount+illegal);
  if(illegal){const rejected=audit.at(-1);assert.equal(rejected.version,check.version);assert.equal(rejected.observationSha,contentHash(check.observe(rejected.seat)));observationChecks++;}
 }catch(err){replayIssue=String(err);}
 const participants=([1,2] as const).map(seat=>{
  const p=players[seat];p.failedCharges=p.chargeRows.filter(r=>r.failed||!r.displaced).length;
  return {seat,...p,times:undefined,p95:percentile(p.times),score:vp(sim.snapshot(),seat)};
 });
 const row={assignment,terminal:sim.finished,round:sim.snapshot().round,illegal,failure,exact:replayIssue===null&&replaySteps===tape.entries.length,observationChecks,replayIssue,setupCommands:startCount,commands:tape.entries.length,participants,tapeSha:contentHash(tape)};
 const rawSha=await put(assignment.id+'.json',{row,tape,audit});results.push({...row,rawSha});console.log(JSON.stringify({...row,participants:participants.map(({goalRows,chargeRows,...p})=>p)}));
}
assert.equal(await practiceExecutionFingerprint(),sourceFingerprint);
for(const [p,h] of Object.entries(policyPins))assert.equal(await hash(p),h);
const sum=(xs:number[])=>xs.reduce((n,x)=>n+x,0),avg=(xs:number[])=>xs.length?sum(xs)/xs.length:null;
const pair=(r:any,mode:'candidate'|'legacy')=>r.participants.find(p=>p.seat===(mode==='candidate'?r.assignment.candidateSeat:other(r.assignment.candidateSeat)));
function aggregate(rs:any[]){
 const a=rs.map(r=>pair(r,'candidate')),b=rs.map(r=>pair(r,'legacy')),count=(q:any[],k:string)=>sum(q.map(p=>p[k])),rate=(q:any[],k:string,d:string)=>count(q,d)?count(q,k)/count(q,d):null;
 const margin=rs.map(r=>pair(r,'candidate').score.total-pair(r,'legacy').score.total);
 return {games:rs.length,valid:rs.filter(r=>r.terminal&&r.exact&&!r.illegal&&!r.failure).length,matchScore:avg(margin.map(n=>n>0?1:n===0?.5:0)),meanVP:avg(margin),
  meanPrimary:avg(rs.map(r=>pair(r,'candidate').score.primary-pair(r,'legacy').score.primary)),meanMission:avg(rs.map(r=>{const x=pair(r,'candidate').score,y=pair(r,'legacy').score;return x.primary+x.secondary-y.primary-y.secondary})),
  trueChoices:count(a,'trueChoices'),gamesTrueChoices:a.filter(p=>p.trueChoices>0).length,changedDeclarations:count(a,'changedDeclarations'),gamesChanged:a.filter(p=>p.changedDeclarations>0).length,
  changedDisplacements:count(a,'changedDisplacements'),gamesMatchedDisplacement:a.filter(p=>p.changedDisplacements>0).length,
  goals:[count(a,'goals'),count(b,'goals')],holders:[count(a,'holders'),count(b,'holders')],goalRates:[rate(a,'goalMet','goals'),rate(b,'goalMet','goals')],holderRates:[rate(a,'holderRetained','holders'),rate(b,'holderRetained','holders')],
  successfulChargeRates:[rate(a,'successfulDisplacements','chargeDeclarations'),rate(b,'successfulDisplacements','chargeDeclarations')],chargeDeclarations:[count(a,'chargeDeclarations'),count(b,'chargeDeclarations')],
  p95:[percentile(a.map(p=>p.p95)),percentile(b.map(p=>p.p95))],fallbacks:count(a,'fallbacks')+count(b,'fallbacks'),overBudget:count(a,'overBudget')+count(b,'overBudget'),probeOverruns:count(a,'probeOverruns')+count(b,'probeOverruns')};
}
const m=aggregate(results),families=[...cases.keys()].map(id=>({id,...aggregate(results.filter(r=>r.assignment.scenarioId===id))})),bySeat=([1,2] as const).map(seat=>({seat,...aggregate(results.filter(r=>r.assignment.candidateSeat===seat))}));
const deficits=(v:(number|null)[],max:number)=>v[0]!==null&&v[1]!==null&&v[0]>=v[1]-max;
const fg=gate.familyExecution,qualifiedGoals=families.filter(f=>f.goals.every(n=>n>=fg.qualifiedFamilyGoalMin)),qualifiedHolders=families.filter(f=>f.holders.every(n=>n>=fg.qualifiedFamilyHolderMin));
const checks={
 terminal:m.valid===gate.terminalLegalExact,zeroIllegalFallbackProbeTime:!m.fallbacks&&!m.overBudget&&!m.probeOverruns&&results.every(r=>!r.illegal),
 match:(m.matchScore??-1)>=gate.matchScoreMin,vp:(m.meanVP??-999)>=gate.meanVPMin,primary:(m.meanPrimary??-999)>=gate.meanPrimaryMin,mission:(m.meanMission??-999)>=gate.meanMissionMin,
 choices:m.trueChoices>=gate.minTrueMultiTargetChargeChoices&&m.gamesTrueChoices>=gate.minGamesTrueMultiTargetChoices&&families.filter(f=>f.trueChoices>=gate.minTrueChoicesPerQualifiedFamily).length>=gate.minFamiliesTrueMultiTargetChoices,
 changed:m.changedDeclarations>=gate.minActualChangedTargetDeclarations&&m.gamesChanged>=gate.minGamesChangedTargetDeclarations&&families.filter(f=>f.changedDeclarations>0).length>=gate.minFamiliesChangedTargetDeclarations,
 displaced:m.changedDisplacements>=gate.minMatchedResolvedChargeDisplacement&&m.gamesMatchedDisplacement>=gate.minGamesMatchedResolvedChargeDisplacement&&families.filter(f=>f.changedDisplacements>0).length>=gate.minFamiliesMatchedDisplacement,
 role:deficits(m.goalRates,gate.maxGoalRateDeficit)&&deficits(m.holderRates,gate.maxHolderRateDeficit)&&deficits(m.successfulChargeRates,gate.maxSuccessfulChargeRateDeficit),
 family:qualifiedGoals.length>=fg.minQualifiedFamiliesGoal&&qualifiedHolders.length>=fg.minQualifiedFamiliesHolder&&qualifiedGoals.every(f=>deficits(f.goalRates,fg.perFamilyGoalDeficitMax))&&qualifiedHolders.every(f=>deficits(f.holderRates,fg.perFamilyHolderDeficitMax))&&families.every(f=>(f.meanMission??-999)>=fg.perFamilyMissionMeanMin),
 speed:m.p95[0]<=m.p95[1]*gate.speed.p95Ratio+gate.speed.p95AllowanceMs};
const passes=Object.values(checks).every(Boolean);
await put('summary.json',{planSha:expectedPlan,sourceFingerprint,metrics:m,families,bySeat,checks,passes,disposition:passes?'nomination only; independent admission required':'do not nominate',results});
console.log(JSON.stringify({metrics:m,families,bySeat,checks,passes}));
