import {objectiveControlForState} from '@techlab/protocol';
import {buildExercises, buildBoundaryExercises, evaluateVariant, runExercises, type ExerciseCase} from '../../apps/server/practice/exercises.ts';
import {choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {PracticeSimulator, contentHash} from '../../apps/server/practice/simulator.ts';
import {generateCandidates} from '../../apps/server/practice/candidates.ts';
import {screenProposal} from './screen-proposal.ts';
import {parseArgs} from 'node:util';

const {values} = parseArgs({options:{json:{type:'boolean'}, strict:{type:'boolean'},screen:{type:'boolean'}}});
const cases = [...await buildExercises(), ...await buildBoundaryExercises()]
  .filter(c => ['reply-blocked','control','score','terminal','attack'].includes(c.evaluation));

for (const source of cases.filter(c=>c.evaluation==='attack')) {
  const c = structuredClone(source);
  c.id += '-swap';
  const [first,second] = c.state.models!.filter(m=>m.owner!==c.seat);
  [first.position,second.position] = [second.position,first.position];
  c.target = second.id;
  c.state.objectiveState = objectiveControlForState(c.state).map(row=>({controller:row.controller}));
  const [a,b] = c.variants;
  [a.steps,b.steps] = [b.steps,a.steps];
  cases.push(c);
}

async function play(c:ExerciseCase, search:boolean) {
  const sim = new PracticeSimulator(c.config,c.state,c.seed);
  const observation = sim.observe(c.seat);
  const before = contentHash(observation);
  const decision = await choosePracticeAction(observation,c.seat,{
    layouts:c.config.layouts, missionPack:c.config.missionPack, search,
    plannerSeed:0x50524143, maxSimulations:256, budgetMs:3000, clock:()=>0
  });
  if (!decision || contentHash(observation)!==before) throw Error(c.id+' missing decision or modified observation');
  const result = await evaluateVariant(c,{id:'policy',steps:[{seat:c.seat,action:decision.action}]},'balanced');
  if (!result.completed || !Number.isFinite(result.metric))
    throw Error(c.id+' invalid replay '+JSON.stringify(result));
  return {action:decision.action,metric:result.metric!,vp:result.vp,probes:decision.simulations,
    fallback:decision.fallback,replies:decision.completedReplyComparisons,reason:decision.explanation};
}

// The evaluator alone knows the target. Never feed replay outcomes to the policy.
async function diagnose(c:ExerciseCase, search:boolean, target:number) {
  const observed = new PracticeSimulator(c.config,c.state,c.seed).observe(c.seat);
  const candidates = generateCandidates(observed,c.seat,{
    layouts:c.config.layouts, missionPack:c.config.missionPack, seed:0x50524143,
    maxCandidates:24, maxEngineProbes:Math.floor(256*(search ? .55 : .9)), clock:()=>0
  });
  let incomplete = 0;
  for (const {action} of candidates) {
    const result = await evaluateVariant(c,{id:'policy',steps:[{seat:c.seat,action}]},'balanced');
    if (!result.completed || !Number.isFinite(result.metric)) { incomplete++; continue; }
    if (result.metric!>=target) return {stage:'selection',count:candidates.length,witness:action};
  }
  return {stage:incomplete || !candidates.length ? 'unknown' : 'generation',count:candidates.length,incomplete};
}

const rows = [];
for (const c of cases) {
  if (c.variants.some(v=>v.steps.length!==1 || v.steps[0].seat!==c.seat)) throw Error(c.id+' requires a multi-step evaluator');
  const [reference] = await runExercises([c]);
  if (!reference.hypothesisConfirmed) throw Error(c.id+' invalid reference');
  const target = reference.variants.find(v=>v.id==='positive')!.metric!;
  const base = await play(c,false);
  const search = await play(c,true);
  const observation = new PracticeSimulator(c.config,c.state,c.seed).observe(c.seat);
  const proposal = screenProposal(observation,c.seat,base.action);
  let screen = {action:base.action,metric:base.metric,vp:base.vp,changed:false};
  if (proposal) {
    const result = await evaluateVariant(c,{id:'policy',steps:[{seat:c.seat,action:proposal}]},'balanced');
    if (!result.completed || !Number.isFinite(result.metric)) throw Error(c.id+' invalid screen '+JSON.stringify(result));
    screen = {action:proposal,metric:result.metric!,vp:result.vp,changed:true};
  }
  rows.push({id:c.id,skill:c.competency,metric:c.evaluation,seed:c.seed,referencePassed:reference.passed,
    target,base,search,screen,
    baseMiss:base.metric<target ? await diagnose(c,false,target) : undefined,
    searchMiss:search.metric<target ? await diagnose(c,true,target) : undefined,
    delta:(values.screen ? screen : search).metric-base.metric});
}
if (!rows.length) throw Error('Empty decision suite');
const summary = {challenger:values.screen?'screen':'search',
  screenMet:rows.filter(r=>r.screen.metric>=r.target).length,
  changed:rows.filter(r=>contentHash((values.screen?r.screen:r.search).action)!==contentHash(r.base.action)).length,
  cases:rows.length,referencePassed:rows.filter(r=>r.referencePassed).length,
  baseMet:rows.filter(r=>r.base.metric>=r.target).length,searchMet:rows.filter(r=>r.search.metric>=r.target).length,
  improved:rows.filter(r=>r.delta>0).length,regressed:rows.filter(r=>r.delta<0).length,
  fallback:rows.filter(r=>r.base.fallback||r.search.fallback).length};
if (values.json) console.log(JSON.stringify({summary,rows},null,2));
else {
  console.table(rows.map(r=>({id:r.id,skill:r.skill,target:r.target,base:r.base.metric,search:r.search.metric,
    screen:r.screen.metric,baseMiss:r.baseMiss?.stage??'-',searchMiss:r.searchMiss?.stage??'-',delta:r.delta})));
  console.log(JSON.stringify(summary));
}
if (values.strict && (summary.regressed || summary.fallback || summary.referencePassed!==rows.length || !summary.improved)) process.exitCode=1;
