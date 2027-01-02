import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,existsSync} from 'node:fs';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as P from '@techlab/protocol';
import {matchRandomInt,withEvaluationSeed,withRecordedMatchRandom,withCommandMatchRandom,withExactMatchRandom} from '../apps/server/match-random.ts';
import {PracticeSimulator,contentHash,canonicalJson} from '../apps/server/practice/simulator.ts';
import {loadMovementTraits} from '../apps/server/roster.ts';
import {decisionOwners} from '../apps/server/practice/candidates.ts';
import {baselineFingerprint,practiceExecutionFingerprint,recheckPilotRun,runSealedSeries,loadEvaluationPool} from '../apps/server/practice/evaluation-runner.ts';
import {evaluationFingerprint} from '../apps/server/practice/evaluation.ts';
const step=(n:number)=>(Math.imul(n,1664525)+1013904223)>>>0,d6=(n:number)=>1+Math.floor(n/4294967296*6);
test('seeded nested old trace is a pure lookup, fresh rolls alone advance cursor and whole-command tape',async()=>{
 const seed=0x524e4731,trace=[3,4],tape:number[]=[];
 const result=withEvaluationSeed(seed,cursor=>withCommandMatchRandom(tape,()=>{
  assert.deepEqual(withRecordedMatchRandom(trace,()=>[matchRandomInt(1,7),matchRandomInt(1,7)],true),[3,4]);
  assert.equal(cursor(),seed);assert.deepEqual(tape,[]);
  // Read-only preview exhaustion must fail without advancing either store.
  assert.throws(()=>withRecordedMatchRandom(trace,()=>{matchRandomInt(1,7);matchRandomInt(1,7);matchRandomInt(1,7);},true),/Missing recorded/);
  assert.equal(cursor(),seed);assert.deepEqual(tape,[]);
  const fresh=withRecordedMatchRandom(trace,()=>{assert.equal(matchRandomInt(1,7),3);assert.equal(matchRandomInt(1,7),4);return matchRandomInt(1,7);});
  assert.equal(fresh,d6(step(seed)));assert.equal(cursor(),step(seed));assert.deepEqual(tape,[fresh]);assert.deepEqual(trace,[3,4,fresh]);return fresh;
 }));
 // Exact replay consumes only the fresh command sample, not the nested trace prefix.
 const known=[3,4];
 assert.equal(await withExactMatchRandom(tape,()=>withRecordedMatchRandom(known,()=>{assert.equal(matchRandomInt(1,7),3);assert.equal(matchRandomInt(1,7),4);return matchRandomInt(1,7);})),result);
 assert.deepEqual(known,[3,4,result]);
 await assert.rejects(withExactMatchRandom([result,1],()=>withRecordedMatchRandom([3,4],()=>{matchRandomInt(1,7);matchRandomInt(1,7);return matchRandomInt(1,7);})),/Unused recorded/);
 await assert.rejects(withExactMatchRandom([],()=>withRecordedMatchRandom([3,4],()=>{matchRandomInt(1,7);matchRandomInt(1,7);return matchRandomInt(1,7);})),/Missing recorded/);
});
test('nested exceptions restore context; independent seeded forks and exact playback retain fresh entropy only',async()=>{
 const seed=0x54415045;
 const once=()=>withEvaluationSeed(seed,cur=>{
  const outer=[2],tape:number[]=[];
  return withCommandMatchRandom(tape,()=>{
   const first=withRecordedMatchRandom(outer,()=>{
    assert.equal(matchRandomInt(1,7),2);
    assert.throws(()=>withRecordedMatchRandom([5],()=>{assert.equal(matchRandomInt(1,7),5);throw Error('discard preview');},true),/discard preview/);
    assert.equal(cur(),seed);assert.deepEqual(tape,[]);
    return matchRandomInt(1,7);
   });
   return {first,tape:[...tape],cursor:cur()};
  });
 });
 const a=once(),b=once();assert.deepEqual(a,b);assert.equal(a.cursor,step(seed));assert.deepEqual(a.tape,[a.first]);
 // No evaluation sampler: preprovided nested values still have exactly
 // their old semantics. Test avoids any actual random crypto request.
 assert.deepEqual(withRecordedMatchRandom([1,6],()=>[matchRandomInt(1,7),matchRandomInt(1,7)],true),[1,6]);
});
const publicSource=()=>JSON.parse(readFileSync(new URL('./fixtures/practice-rng-isolation-dg-tyr-public.json',import.meta.url),'utf8')) as P.Snapshot;
test('certified public Leapers pending-shot mechanics: equivalent casualty preview versus FNP leaves equal fresh pre-FNP roll cursor',async()=>{
 // This is a new narrow regression fixture, not a rerun of any R2/R3
 // parent or arm. Use one independent fixed test-control seed selected
 // by integer fixture construction: first D6s 4,4,1,1.
 const mask=publicSource(),h=contentHash(mask),seed=777777;
 assert.equal(h,'b0dc5657ec21626e072494a6ee88349a268ec907a0148ea5039678d6af9ad07f');assert.equal(mask.pending?.type,'shot');assert.deepEqual(decisionOwners(mask),[2]);
 const config={rulesVersion:'seeded-entropy-regression-fixture-v2',layouts:[mask.layout!],missionPack:mask.missions!.pack,withMovementTraits:await loadMovementTraits()};
 const origin=new PracticeSimulator(config,mask,seed,85),free=origin.fork(),paid=origin.fork();
 // Fault-injection test of the supported command-step trait seam, not a
 // game rule or an accepted action. Consume one *fresh seeded* draw then
 // throw to prove the simulator commits cursor/history only on success.
 let injected:number|undefined;
 const faulted=new PracticeSimulator({...config,withMovementTraits:()=>{injected=matchRandomInt(1,7);throw Error('fixture failure after fresh seeded draw');}},mask,seed,85);
 await assert.rejects(faulted.dispatch(2,{type:'approve'}),/fixture failure after fresh seeded draw/);
 assert.equal(injected,d6(step(seed)));assert.equal(faulted.seed,seed);assert.equal(faulted.version,85);assert.equal(faulted.events().length,0);assert.equal(contentHash(faulted.snapshot()),h);
 const rejected=origin.fork();await assert.rejects(rejected.dispatch(2,{type:'approve'},{exactRandom:[4,4]}),/Missing recorded/);
 assert.equal(rejected.seed,seed);assert.equal(rejected.version,85);assert.equal(contentHash(rejected.snapshot()),h);assert.equal(rejected.events().length,0);
 const payment=await paid.dispatch(2,{type:'useRosterStratagem',rule:'Rapid Regeneration',units:['2-9']},{version:85,exactRandom:[]});
 assert.deepEqual(payment.random,[]);assert.equal(paid.seed,seed);assert.equal(payment.after.scores?.[2]?.cp,2);
 assert.deepEqual(payment.after.pending,mask.pending);assert.deepEqual(payment.after.models,mask.models);
 const a=await free.dispatch(2,{type:'approve'}),b=await paid.dispatch(2,{type:'approve'});
 assert.deepEqual(a.random,[4,4,1]);assert.deepEqual(a.random,b.random);assert.equal(free.seed,step(step(step(seed))));assert.equal(paid.seed,free.seed);
 assert.equal(a.after.attackRollWindow?.stage,'casualty');assert.equal(b.after.attackRollWindow?.stage,'casualty');
 const choice={type:'resolveAttackRoll',choice:{casualtyTarget:'2-9-0-0'}} as const;
 assert.ok(a.after.attackRollWindow?.casualtyTargets?.includes(choice.choice.casualtyTarget));assert.ok(b.after.attackRollWindow?.casualtyTargets?.includes(choice.choice.casualtyTarget));
 // Reject a wrong-owner and stale command without changing state/seed/history.
 const before=contentHash(free.snapshot()),priorSeed=free.seed,events=free.events().length;
 await assert.rejects(free.dispatch(1,choice));await assert.rejects(free.dispatch(2,choice,{version:free.version-1}));
 await assert.rejects(free.dispatch(2,{type:'rollback',target:85},{human:true}),/rollback is not supported/);
 assert.equal(contentHash(free.snapshot()),before);assert.equal(free.seed,priorSeed);assert.equal(free.events().length,events);
 const ca=await free.dispatch(2,choice),cb=await paid.dispatch(2,choice);assert.equal(ca.random[0],1);assert.equal(cb.random[0],1);
 const pa=ca.after.lastShot!.dicePools![0],pb=cb.after.lastShot!.dicePools![0];
 assert.deepEqual(pa.hit,pb.hit);assert.deepEqual(pa.wound,pb.wound);assert.deepEqual(pa.saves,pb.saves);assert.deepEqual(pa.damageDice,pb.damageDice);assert.equal(pa.damage?.[0]?.rolled,1);assert.equal(pb.damage?.[0]?.rolled,1);
 assert.equal(ca.after.pending,null);assert.equal(cb.after.pending,null);assert.equal(ca.after.lastShot?.sequence,2);assert.equal(cb.after.lastShot?.sequence,2);
 assert.equal(pa.feelNoPain?.length??0,0);assert.equal(pb.feelNoPain?.length,1);assert.equal(pb.feelNoPain?.[0]?.threshold,6);
 assert.equal(free.seed,step(priorSeed));assert.equal(paid.seed,step(step(priorSeed)));
 // Replaying the freshly generated regression tape in exact mode keeps stored
 // input semantics and accepted digests unchanged. No old seeded artifact is replayed.
 for(const sim of [free,paid]){
  const replay=new PracticeSimulator(config,mask,seed,85);
  for(const row of sim.tape().entries){const e=await replay.dispatch(row.actor,row.action,{version:replay.version,exactRandom:row.random});assert.equal(contentHash(e.after),row.digest);assert.deepEqual(e.random,row.random);assert.equal(canonicalJson(e.vp),canonicalJson(row.vp));}
  assert.equal(contentHash(replay.snapshot()),contentHash(sim.snapshot()));assert.equal(replay.seed,seed);
 }
 assert.equal(origin.seed,seed);assert.equal(origin.version,85);assert.equal(contentHash(origin.snapshot()),h);assert.equal(contentHash(mask),h);assert.equal(origin.events().length,0);
});

test('old seeded execution and baseline source identities reject before any historical replay',async()=>{
 // Exact previous execution and independently computed previous modelFiles
 // baseline hashes. The fixture carries no historical manifest, game or tape.
 const oldExecution='e7339bb4d548735ae4961b2a9a94ac6ff36bc19296f9d103b435aa72682246f7';
 const oldBaseline='aa2e10ec630381ed07a6fd96a165435e6ed899070d23a2e85855ef86736b1b14';
 assert.notEqual(await practiceExecutionFingerprint(),oldExecution);assert.notEqual(await baselineFingerprint(),oldBaseline);
 const rulesVersion='rng-fingerprint-metadata-only-fixture',budget={decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:1,maxGameMs:1000};
 const body={schema:'techlab-pilot-plan/v1' as const,id:'rng-isolation-fingerprint-only',rulesVersion,candidate:{id:'fixture',rulesVersion,fingerprint:evaluationFingerprint('fixture candidate')},incumbent:{id:'baseline-v1',rulesVersion,fingerprint:oldBaseline},budget,scenarios:[],assignments:[],sizingCriterion:{targetEffect:.30,minimumScenarios:4}};
 const manifest={...body,fingerprint:evaluationFingerprint(body)};
 const executionBody={schema:'techlab-evaluation-execution/v1' as const,kind:'pilot' as const,manifestFingerprint:manifest.fingerprint,executionFingerprint:oldExecution,candidatePolicy:'baseline-aggressive' as const,incumbentPolicy:'baseline' as const};
 const execution={...executionBody,fingerprint:evaluationFingerprint(executionBody)};
 // A case-less pool is intentional: no eligible game can be opened. Only
 // the sealed identity guards may execute. No closed pool is loaded.
 const pool={rulesVersion,cases:[]} as unknown as Awaited<ReturnType<typeof loadEvaluationPool>>;
 const dir=await mkdtemp(join(tmpdir(),'techlab-rng-identity-'));
 try{
  await writeFile(join(dir,'manifest.json'),JSON.stringify(manifest));
  await writeFile(join(dir,'execution.json'),JSON.stringify(execution));
  await assert.rejects(recheckPilotRun(dir,pool),/Execution fingerprint differs/);
  await assert.rejects(runSealedSeries(manifest,pool,{outDir:join(dir,'new'),budget}),/Baseline source mismatch/);
  assert.ok(!existsSync(join(dir,'games'))&&!existsSync(join(dir,'new')));
 }finally{await rm(dir,{recursive:true,force:true});}
});
