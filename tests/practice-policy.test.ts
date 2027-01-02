import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadPracticeScenario,bootstrapPractice} from '../apps/server/practice/scenarios.ts';
import {choosePracticeAction} from '../apps/server/practice/policy.ts';
import {decisionOwners} from '../apps/server/practice/candidates.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';

test('early budget exhaustion returns real legal fallback; stale and concurrent dispatch cannot duplicate',async()=>{
 const scenario=await loadPracticeScenario(),sim=await bootstrapPractice(scenario,71);
 const seat=decisionOwners(sim.observe(1),{layouts:scenario.layouts,missionPack:scenario.missionPack})[0];
 const version=sim.version,hash=contentHash(sim.snapshot());
 const decision=await choosePracticeAction(sim.observe(seat),seat,{layouts:scenario.layouts,missionPack:scenario.missionPack,budgetMs:1,maxSimulations:64});
 assert.ok(decision);assert.ok(decision.fallback);assert.ok(decision.simulations<=64);
 assert.equal(contentHash(sim.snapshot()),hash);
 const promise=sim.dispatch(seat,decision.action,{version});
 await assert.rejects(sim.dispatch(seat,decision.action,{version}),/in flight|Stale/);
 await promise;
 const after=contentHash(sim.snapshot());
 await assert.rejects(sim.dispatch(seat,decision.action,{version}),/Stale/);
 assert.equal(contentHash(sim.snapshot()),after);
 const abort=new AbortController();abort.abort();
 assert.equal(await choosePracticeAction(sim.observe(seat),seat,{signal:abort.signal}),undefined);
});

test('Advance has an actual attack opportunity cost and is not ranked ahead of every normal move',async()=>{
 const scenario=await loadPracticeScenario(),sim=await bootstrapPractice(scenario,71);
 const {buildExercises}=await import('../apps/server/practice/exercises.ts');
 const {evaluatePracticeCandidate}=await import('../apps/server/practice/policy.ts');
 const P=await import('@techlab/protocol');
 const cases=await buildExercises(),example=cases.find(x=>x.id==='S07')!;
 const state=structuredClone(example.state);
 state.phase=1;state.phaseOpening=state.round+':1:1';
 const own=state.models!.find(m=>m.owner===1)!;
 const advance={type:'rollAdvance' as const,id:own.id};
 const evaluated=evaluatePracticeCandidate(state,1,advance,{plannerSeed:43});
 assert.ok(evaluated.reasons.some(r=>r.includes('Advance attack opportunity cost')));
 assert.ok(evaluated.heuristic<1);
});
test('real attack reply reverses the immediate attack choice on a fixed independent tape',async()=>{
 const {buildExercises}=await import('../apps/server/practice/exercises.ts');
 const {evaluatePracticeCandidate}=await import('../apps/server/practice/policy.ts');
 const {scorePosition}=await import('../apps/server/practice/strategy.ts');
 const P=await import('@techlab/protocol');
 const {PracticeSimulator}=await import('../apps/server/practice/simulator.ts');
 const x=(await buildExercises()).find(c=>c.id==='S07')!;
 const s=structuredClone(x.state),a=s.models!.find(m=>m.owner===1)!,mauler=s.models!.find(m=>m.owner===2&&m.name==='Maulerfiend')!,lord=s.models!.find(m=>m.owner===2&&m.name==='Lord Exultant')!;
 a.position={x:17,y:22};mauler.position={x:30,y:22};lord.position={x:23,y:10};
 mauler.wounds=1;lord.wounds=1;s.missions!.players![1].primary='Vital Link';
 s.objectiveState=P.objectiveControlForState(s).map(o=>({controller:o.controller}));
 const acts=[mauler,lord].map(m=>({type:'proposeShot' as const,attacker:a.id,target:m.id,weapon:0}));
 const immediate=acts.map(action=>evaluatePracticeCandidate(s,1,action,{plannerSeed:43}).heuristic);
 assert.ok(immediate[0]>immediate[1],JSON.stringify(immediate));
 const values=[],wounds=[];
 for(const action of acts){
  const sim=new PracticeSimulator(x.config,s,11);
  await sim.dispatch(1,action);await sim.dispatch(2,{type:'approve'});
  const after=sim.snapshot();values.push(scorePosition(after,1));wounds.push(after.models!.find(m=>m.id===action.target)!.wounds);
 }
 assert.deepEqual(wounds,[1,0]);assert.ok(values[1]>values[0],JSON.stringify({immediate,values}));
});

test('streaming planner ranks productive real terrain moves before exhausting the probe cap',async()=>{
 const {readFile}=await import('node:fs/promises');
 const scenario=await loadPracticeScenario();
 const snapshot=JSON.parse(await readFile(new URL('./fixtures/practice-movement-starvation.json',import.meta.url),'utf8'));
 const {generateCandidates}=await import('../apps/server/practice/candidates.ts');
 const {evaluatePracticeCandidate}=await import('../apps/server/practice/policy.ts');
 let accepted=0,positive=0,probes=0;
 const choices=generateCandidates(snapshot,1,{layouts:scenario.layouts,missionPack:scenario.missionPack,maxEngineProbes:192,maxCandidates:24,seed:1347662696,
  onEngineProbe:()=>probes++,
  onLegalCandidate(candidate,hypothetical){
   accepted++;assert.ok(hypothetical);
   assert.equal(hypothetical!.rosterSources,undefined);
   if(candidate.action.type==='reformUnit'&&evaluatePracticeCandidate(snapshot,1,candidate.action,{plannerSeed:1347662696}).heuristic>0)positive++;
  }});
 assert.equal(accepted,choices.length);assert.ok(positive>0);assert.ok(probes<=192);
 const d=await choosePracticeAction(snapshot,1,{layouts:scenario.layouts,missionPack:scenario.missionPack,plannerSeed:1347662696,budgetMs:3000,maxSimulations:256,style:'balanced'});
 assert.ok(d);assert.equal(d.action.type,'reformUnit');assert.equal(d.fallback,false);assert.ok(d.heuristic>0);
 const {PracticeSimulator}=await import('../apps/server/practice/simulator.ts');
 const sim=new PracticeSimulator(scenario.config,snapshot,123);await sim.dispatch(1,d.action);
});

test('runner default planner stream matches an explicit public seed, independent of match entropy',async()=>{
 const {runPracticeGame}=await import('../apps/server/practice/runner.ts');
 const scenario=await loadPracticeScenario();
 const policy={budgetMs:10000,maxSimulations:48};
 const normalize=(result:Awaited<ReturnType<typeof runPracticeGame>>)=>({
  entries:result.tape.entries.map(e=>({actor:e.actor,action:e.action,random:e.random})),
  decisions:result.decisions.map(d=>({seat:d.seat,type:d.type,fallback:d.fallback,explanation:d.explanation})),
 });
 const seed=91231;
 const implicit=await runPracticeGame(scenario,{seed,maxCommands:150,policies:{1:policy,2:policy}});
 const explicit=await runPracticeGame(scenario,{seed,maxCommands:150,policies:{1:{...policy,plannerSeed:0x50524143},2:{...policy,plannerSeed:0x50524143}}});
 assert.equal(implicit.illegal,0);assert.equal(explicit.illegal,0);
 assert.equal(implicit.decisions.length,150);assert.equal(explicit.decisions.length,150);
 assert.ok(implicit.tape.entries.some(e=>e.random.length>0),'test must reach actual random engine commands');
 assert.deepEqual(normalize(implicit),normalize(explicit));
});

test('zero intent residual preserves legal baseline ordering, scored intent is bounded and no extra probes',async()=>{
 const {buildExercises}=await import('../apps/server/practice/exercises.ts');
 const {INTENT_FEATURE_NAMES,INTENT_FEATURE_VERSION}=await import('../apps/server/practice/intent-features-v3.ts');
 const {PRACTICE_INTENT_MODEL_VERSION,isPracticeIntentModel}=await import('../apps/server/practice/intent-model.ts');
 const x=(await buildExercises()).find(c=>c.id==='S07')!;
 const n=INTENT_FEATURE_NAMES.length;
 const model:import('../apps/server/practice/intent-model.ts').PracticeIntentModel={version:PRACTICE_INTENT_MODEL_VERSION,featureVersion:INTENT_FEATURE_VERSION,featureNames:[...INTENT_FEATURE_NAMES],
  rulesVersion:x.config.rulesVersion,datasetSha256:'a'.repeat(64),splitManifestSha256:'b'.repeat(64),
  cap:2,epochs:1,learningRate:.15,l2:.1,trainingPairs:1,mean:Array(n).fill(0),scale:Array(n).fill(1),weights:Array(n).fill(0),
  metrics:{},parity:[],sha256:'c'.repeat(64)};
 assert.ok(isPracticeIntentModel(model));
 const opts={layouts:x.config.layouts,missionPack:x.config.missionPack,budgetMs:10000,maxSimulations:64,plannerSeed:43};
 const hash=contentHash(x.state);
 const baseline=await choosePracticeAction(x.state,x.seat,opts);
 const augmented=await choosePracticeAction(x.state,x.seat,{...opts,model});
 assert.ok(baseline&&augmented);assert.equal(augmented.intentScored,true);assert.equal(augmented.intentFallback,false);
 assert.equal(augmented.intentResidual,0);assert.equal(augmented.intentFeatures?.length,n);
 assert.deepEqual(augmented.action,baseline.action);assert.equal(augmented.simulations,baseline.simulations);
 assert.equal(contentHash(x.state),hash);
 const {PracticeSimulator}=await import('../apps/server/practice/simulator.ts');
 const sim=new PracticeSimulator(x.config,x.state,71);await sim.dispatch(x.seat,augmented.action);
});
