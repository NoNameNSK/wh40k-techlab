import assert from 'node:assert/strict';
import{test}from'node:test';
import{readFile}from'node:fs/promises';
import type{Snapshot,Seat,Command}from'@techlab/protocol';
import{generateCandidates}from'../apps/server/practice/candidates.ts';
import{choosePracticeAction,decisionBudgetWindow}from'../apps/server/practice/policy.ts';
import{applyAction}from'../apps/server/match.ts';
import{withEvaluationSeed}from'../apps/server/match-random.ts';

const fixture=JSON.parse(await readFile(new URL('./fixtures/practice-deadline-fight-real.json',import.meta.url),'utf8')) as {
  snapshot:Snapshot;seat:Seat;plannerSeed:number;style:'balanced';originalAction:Command['action'];prefixCommands:number;
};
const state=()=>structuredClone(fixture.snapshot);
const context=(s:Snapshot)=>({layouts:s.layout?[s.layout]:[],missionPack:s.missions?.pack,seed:fixture.plannerSeed});
function realValidate(s:Snapshot,seat:Seat,a:Command['action']){
  try{withEvaluationSeed(fixture.plannerSeed,()=>applyAction(structuredClone(s),[],seat,a,context(s).layouts,context(s).missionPack));return true;}
  catch{return false;}
}
test('headroom fractions and final return reserve are bounded, tiny budget is best-effort only',()=>{
  assert.deepEqual(decisionBudgetWindow(0,3000),{hardDeadline:3000,probeDeadline:2850,rankDeadline:2975,tinyInitialProbeGrace:false});
  assert.deepEqual(decisionBudgetWindow(100,600),{hardDeadline:700,probeDeadline:670,rankDeadline:694,tinyInitialProbeGrace:false});
  for(const budget of [1,5,20,100,600,3000,10000]){
    const w=decisionBudgetWindow(0,budget);
    assert.equal(w.hardDeadline,budget);assert.ok(w.probeDeadline>0&&w.probeDeadline<=w.rankDeadline&&w.rankDeadline<=w.hardDeadline);
    assert.ok(budget-w.probeDeadline<=Math.min(150,budget*.05)+1e-7);
    assert.equal(w.tinyInitialProbeGrace,budget<=5);
  }
});
test('hard cutoff blocks even first expensive probe; tiny compatibility permits exactly one legal initial fallback',()=>{
  const s=state();let probes=0;
  const common={...context(s),clock:()=>3001,deadlineMs:2850,hardDeadlineMs:3000,onEngineProbe:()=>probes++};
  assert.deepEqual(generateCandidates(s,fixture.seat,common),[]);
  assert.equal(probes,0);
  const tiny=generateCandidates(s,fixture.seat,{...context(s),clock:()=>2,deadlineMs:.95,hardDeadlineMs:1,tinyInitialProbeGrace:true,onEngineProbe:()=>probes++});
  assert.equal(probes,1);assert.equal(tiny.length,1);
  assert.deepEqual(tiny[0].action,fixture.originalAction);
  assert.ok(realValidate(s,fixture.seat,tiny[0].action));
});
test('soft cutoff preserves completed legal fallback, hard cutoff stops next probe even before a legal candidate exists',()=>{
  const s=state();let now=2849,probes=0,callbacks=0;
  const choices=generateCandidates(s,fixture.seat,{...context(s),clock:()=>now,deadlineMs:2850,hardDeadlineMs:3000,onEngineProbe:()=>probes++,
    validate(s,seat,a){const valid=realValidate(s,seat,a);now=2860;return valid;},onLegalCandidate(){callbacks++;}});
  assert.equal(probes,1);assert.equal(callbacks,1);assert.equal(choices.length,1);assert.deepEqual(choices[0].action,fixture.originalAction);
  now=2849;probes=0;
  // Simulate a rejected synchronously-expensive initial probe extending
  // past the external cap. No legal fallback yet: no second probe.
  const empty=generateCandidates(s,fixture.seat,{...context(s),clock:()=>now,deadlineMs:2850,hardDeadlineMs:3000,onEngineProbe:()=>probes++,
    validate(){now=3005;return false;}});
  assert.equal(probes,1);assert.deepEqual(empty,[]);
});
test('policy retains an already-scored legal decision, skips ranking past return cutoff, never clamps elapsed',async()=>{
  const s=state(),run=async(rankTime:number)=>{
    // Real engine first probe, deterministic time seam models it finishing
    // in the reserved window, or past the external deadline.
    let calls=0;
    return choosePracticeAction(s,fixture.seat,{layouts:context(s).layouts,missionPack:context(s).missionPack,style:fixture.style,
      plannerSeed:fixture.plannerSeed,budgetMs:3000,maxSimulations:256,clock:()=>{calls++;return calls<=3?0:calls===4?rankTime:3005;}});
  };
  const completed=await run(2860);
  assert.ok(completed);assert.deepEqual(completed.action,fixture.originalAction);
  assert.equal(completed.simulations,1);assert.equal(completed.fallback,false);assert.equal(completed.heuristic,-.2);assert.equal(completed.elapsedMs,3005);
  assert.ok(realValidate(s,fixture.seat,completed.action));
  const exceeded=await run(3005);
  assert.ok(exceeded);assert.deepEqual(exceeded.action,fixture.originalAction);
  assert.equal(exceeded.simulations,1);assert.equal(exceeded.fallback,true);
  assert.equal(exceeded.elapsedMs,3005);assert.ok(realValidate(s,fixture.seat,exceeded.action));
});
