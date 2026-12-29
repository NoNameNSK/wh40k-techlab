import assert from 'node:assert/strict';
import test from 'node:test';
import {objectiveControlForState,type Snapshot} from '@techlab/protocol';
import {buildExercises,buildBoundaryExercises,type ExerciseCase} from '../apps/server/practice/exercises.ts';
import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import {PracticeSimulator,contentHash} from '../apps/server/practice/simulator.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';
import {evaluateIntentFeaturesV3,generateIntentFeaturesV3,INTENT_FEATURE_NAMES,INTENT_FEATURE_VERSION,type IntentResult} from '../scripts/practice/intent-features-v3.ts';

let fixtures:Promise<ExerciseCase[]>|undefined;
async function get(id:string){fixtures??=Promise.all([buildExercises(),buildBoundaryExercises()]).then(([a,b])=>[...a,...b]);return structuredClone((await fixtures).find(c=>c.id===id)!);}
function opts(c:ExerciseCase){return {layouts:c.config.layouts,missionPack:c.config.missionPack,plannerSeed:11};}
function assertSchema(result:IntentResult){
  assert.equal(result.featureVersion,INTENT_FEATURE_VERSION);
  assert.deepEqual(result.featureNames,INTENT_FEATURE_NAMES);
  assert.equal(result.features.length,INTENT_FEATURE_NAMES.length);
  assert.deepEqual(result.features,INTENT_FEATURE_NAMES.map(k=>result.values[k]));
  assert.ok(result.features.every(n=>Number.isFinite(n)&&n>=-1&&n<=1));
}
function measure(c:ExerciseCase,i=0){return evaluateIntentFeaturesV3(c.state,c.seat,c.variants[i].steps[0].action,opts(c));}

test('S07 legal shot proposals distinguish role interference and target priority before actual damage',async()=>{
  const c=await get('S07'),before=contentHash(c.state);
  const one=measure(c,0),two=measure(c,1);
  assertSchema(one);assertSchema(two);
  assert.equal(one.values.attackIntent,1);assert.equal(two.values.attackIntent,1);
  assert.notEqual(one.diagnostics.target,two.diagnostics.target);
  assert.ok(one.values.expectedDamageFraction>0&&two.values.expectedDamageFraction>0);
  assert.ok(one.values.singleTargetRemovalProbability>0&&two.values.singleTargetRemovalProbability>0);
  assert.equal(one.values.singleTargetEstimateAvailable,1);assert.equal(two.values.singleTargetEstimateAvailable,1);
  assert.ok(one.values.targetMissionInterference>two.values.targetMissionInterference,JSON.stringify([one,two]));
  assert.notDeepEqual(one.features,two.features);
  assert.equal(contentHash(c.state),before);
  // In the real engine these commands only propose a shot; no future
  // approval/damage or official VP is exposed as an intent feature.
  for(let i=0;i<2;i++){
    const sim=new PracticeSimulator(c.config,c.state,43);
    const event=await sim.dispatch(c.seat,c.variants[i].steps[0].action);
    assert.equal(event.after.pending?.type,'shot');
    assert.deepEqual(event.after.models?.map(m=>m.wounds),event.before.models?.map(m=>m.wounds));
    assert.deepEqual(event.after.scores,event.before.scores);
  }
});

test('S05 replacement: public prior-holder loss and actual control gain reward the backup',async()=>{
  const c=await get('S05'),dead=c.state.models!.find(m=>m.owner===1&&m.name==='Psychophage')!;
  const backup=c.state.models!.find(m=>m.owner===1&&m.name==='Lictor')!;
  c.state.missions!.players![1].primary='Vital Link';
  // Explicit historical observation in this fixture, not guessed from
  // arbitrary dead models or read from a hidden prior snapshot.
  c.state.previousPhaseObjectiveUnits=c.state.layout!.objectives.map((_,i)=>i===1?[dead.id.split('-').slice(0,2).join('-')]:[]);
  c.state.objectiveState=objectiveControlForState(c.state).map(o=>({controller:o.controller}));
  assert.equal(buildTurnPlan(c.state,1).assignments.find(a=>a.objective===1)?.unit,backup.id.split('-').slice(0,2).join('-'));
  const a=measure(c,0),b=measure(c,1);assertSchema(a);assertSchema(b);
  assert.equal(a.diagnostics.priorHolderLost,true);
  assert.ok(a.values.taskProgress>b.values.taskProgress);
  assert.ok(a.values.assignedObjectiveOCGain>b.values.assignedObjectiveOCGain);
  assert.equal(a.values.replacementProgress,1);assert.equal(b.values.replacementProgress,0);
  assert.equal(a.values.holderCoverageGain,1);assert.equal(b.values.holderCoverageGain,0);
  // Without a public prior-holder record, the same movement still captures,
  // but we do not claim holder replacement merely because a unit is dead.
  const clone=structuredClone(c);delete clone.state.previousPhaseObjectiveUnits;
  const noHistory=measure(clone,0);
  assert.equal(noHistory.values.replacementProgress,0);
  assert.equal(noHistory.values.holderCoverageGain,1);
});

test('S02 objective staging and B04 objective edge show different task/control rather than just movement distance',async()=>{
  const c=await get('S02');
  c.state.missions!.players![1].primary='Vital Link';
  const a=measure(c),b=measure(c,1);assertSchema(a);assertSchema(b);
  assert.equal(a.values.movementIntent,1);assert.equal(a.values.attackIntent,0);
  assert.ok(a.values.taskProgress>b.values.taskProgress);
  assert.ok(a.values.weightedControlGain>b.values.weightedControlGain);
  assert.ok(a.values.combatOpportunityGain>=b.values.combatOpportunityGain);
  const edge=await get('B04');edge.state.missions!.players![1].primary='Vital Link';
  const held=measure(edge),abandoned=measure(edge,1);
  assertSchema(held);assertSchema(abandoned);
  assert.equal(held.values.holdingRisk,0);assert.equal(abandoned.values.holdingRisk,1);
  assert.ok(held.values.assignedObjectiveOCGain>abandoned.values.assignedObjectiveOCGain);
});

test('CP cost and reserve exposure use legal preview; zero-CP illegal control produces no vector',async()=>{
  const c=await get('S08');
  const conserve=measure(c),reroll=measure(c,1);
  assertSchema(conserve);assertSchema(reroll);
  assert.equal(conserve.values.cpSpent,0);
  assert.ok(reroll.values.cpSpent>0);
  assert.equal(reroll.values.resourceIntent,1);
  assert.ok(reroll.values.reserveShortfallGain>conserve.values.reserveShortfallGain);
  const illegal=await get('B08');
  assert.throws(()=>measure(illegal,1));
});

test('all generated legal alternatives finite, deterministic; legal selected action agrees with standalone preview',async()=>{
  const c=await get('S07'),before=contentHash(c.state);
  const options={...opts(c),maxCandidates:16,maxEngineProbes:64};
  const a=generateIntentFeaturesV3(c.state,1,options),b=generateIntentFeaturesV3(c.state,1,options);
  assert.ok(a.some(x=>x.action.type==='proposeShot'));assert.ok(a.some(x=>x.action.type==='request'));
  assert.deepEqual(a,b);
  for(const x of a){
    assertSchema(x.result);
    assert.deepEqual(x.result,evaluateIntentFeaturesV3(c.state,1,x.action,opts(c)));
  }
  const attacks=a.filter(x=>x.action.type==='proposeShot');
  assert.ok(new Set(attacks.map(x=>x.result.diagnostics.target)).size>=2);
  assert.equal(contentHash(c.state),before);
});

test('same observation with different opponent sealed choices and match RNG yields identical intent vectors',async()=>{
  const c=await get('S02'),a=structuredClone(c.state),b=structuredClone(c.state);
  a.missions!.privateChoices={2:{disposition:'Take and Hold',mode:'tactical',fixed:[]}};
  b.missions!.privateChoices={2:{disposition:'Disruption',mode:'fixed',fixed:['assassination','bring-it-down']}};
  a.setup!.privateFormations={2:{reserves:[],passengers:[]}};
  b.setup!.privateFormations={2:{reserves:[0],passengers:[]}};
  const simA=new PracticeSimulator(c.config,a,43),simB=new PracticeSimulator(c.config,b,773);
  assert.deepEqual(simA.observe(1),simB.observe(1));
  const da=contentHash(a),db=contentHash(b),action=c.variants[0].steps[0].action;
  const one=evaluateIntentFeaturesV3(a,1,action,opts(c)),two=evaluateIntentFeaturesV3(b,1,action,opts(c));
  assert.deepEqual(one,two);assertSchema(one);
  assert.equal(contentHash(a),da);assert.equal(contentHash(b),db);
  assert.throws(()=>evaluateIntentFeaturesV3(a,2,action,opts(c)),/does not own/);
  assert.deepEqual(observePlayer(a,1),observePlayer(b,1));
});

test('rejection controls and admin edits are not encoded as loser examples',async()=>{
  for(const id of ['B01','B02','B06','B08']){
    const c=await get(id);
    assert.throws(()=>measure(c,1));
  }
  const c=await get('S02');
  assert.throws(()=>evaluateIntentFeaturesV3(c.state,1,{type:'setWounds',id:c.state.models![0].id,wounds:0},opts(c)),/not an automated practice action/);
});

test('legal mission action declares intent without fabricating VP or replacing an engine scoring window',async()=>{
  const c=await get('S04');
  // Current scoring window on the central objective. Declare a legal
  // Cleanse by the existing holder; the action is not an awarded result.
  c.state.phase=2;c.state.phaseOpening=`${c.state.round}:1:2`;
  c.state.missions!.players![1].active=['cleanse'];
  c.state.objectiveState=objectiveControlForState(c.state).map(o=>({controller:o.controller}));
  const before=contentHash(c.state);
  const candidates=generateIntentFeaturesV3(c.state,1,{...opts(c),maxCandidates:24,maxEngineProbes:96});
  const clean=candidates.find(x=>x.action.type==='beginCleanse');
  assert.ok(clean);assertSchema(clean.result);
  assert.equal(clean.result.values.missionIntent,1);
  assert.equal(clean.result.values.missionActionStarted,1);
  assert.equal(clean.result.values.attackIntent,0);
  assert.equal(clean.result.values.cpSpent,0);
  const sim=new PracticeSimulator(c.config,c.state,43);
  const event=await sim.dispatch(1,clean.action);
  assert.equal(event.after.scores![1].secondary,event.before.scores![1].secondary);
  assert.equal(contentHash(c.state),before);
});
