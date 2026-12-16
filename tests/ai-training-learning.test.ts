import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, type Snapshot } from '@techlab/protocol';
import { classify, diagnose, eligible, groups, outcome, policyVariant, seedsFor, trainingOpponents, visibleFrame } from '../scripts/training/learning.ts';
import { activeTacticalPolicy as base, fitMovementWeights, movementFeatures } from '../apps/server/ai-tactical-policy.ts';

test('positive and negative signals from a decision window',()=>{
  const clean={round:4,lost:false,home:false,secondary:false,margin:-1};
  assert.deepEqual(classify(clean),[]);
  for(const [key,tag] of [['lost','control'],['home','home'],['secondary','secondary']])
    assert.deepEqual(classify({...clean,[key]:true}),[tag]);
  assert.deepEqual(classify({...clean,round:5}),['endgame']);
  assert.deepEqual(classify({...clean,round:5,margin:2}),[]);
});

test('paired comparisons use visible views, matched seeds and separate reward components',()=>{
  const state={...initial,setup:{privateFormations:{2:{}}}} as unknown as Snapshot;
  const frame=visibleFrame(state,[],1);
  assert.equal(frame.state.setup?.privateFormations,undefined);
  assert.equal(frame.turnStart.setup?.privateFormations,undefined);
  assert.ok(state.setup?.privateFormations);
  assert.deepEqual(seedsFor(123),[6544,8261,9978]);
  assert.deepEqual(outcome(17,5,-150),{seed:17,vp:5,materialDelta:-150,reward:3.5});
});

test('generating and ranking alternatives are separate problems',()=>{
  const first={expanded:true,reward:2};
  assert.equal(diagnose([first,{...first,reward:2.02}]),'tie');
  assert.equal(diagnose([first,{expanded:false,reward:4}]),'generation');
  assert.equal(diagnose([first,{expanded:true,reward:4}]),'evaluation');
  assert.equal(diagnose([first,{expanded:true,reward:1}]),'best');
});

test('training needs four positions, two independent files, three seeds and improvement',()=>{
  const example={complete:true,changed:true,train:4,seeds:3,
    independent:[-.05,0,0,.2].map((delta,i)=>({before:1,after:1+delta,replay:String(i%2)}))};
  assert.ok(eligible(example));
  for(const invalid of [{seeds:2},{train:3},{complete:false},{changed:false},
      {independent:example.independent.slice(1)},{independent:example.independent.map(r=>({...r,replay:'one'}))},
      {independent:example.independent.map(r=>({...r,after:1}))},
      {independent:example.independent.map((r,i)=>i?r:{...r,after:0.949})}]) assert.ok(!eligible({...example,...invalid}));
});

test('each of six movement features can be fitted, pressure changes are isolated',()=>{
  for(const feature of movementFeatures) {
    const features={mission:0,concealment:0,safety:0,territory:0,role:0,nextTurn:0};
    const weights=fitMovementWeights([[{reward:0,movement:{fixed:1.1,features}},
      {reward:5,movement:{fixed:0,features:{...features,[feature]:1}}}]],{});
    assert.ok(weights[feature]!>1.1);
  }
  const deployment=policyVariant(base,groups[1],0.2);
  const pressure=policyVariant(base,groups[2],0.3);
  assert.equal(deployment.attackPressure,base.attackPressure);
  assert.equal(pressure.deploymentPressure,base.deploymentPressure);
  assert.throws(()=>policyVariant(base,groups[2],4));
  assert.equal(trainingOpponents(pressure,base,deployment).length,3);
  assert.equal(trainingOpponents(pressure,base,base).length,2);
});
