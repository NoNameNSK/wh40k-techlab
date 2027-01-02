import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildExercises,evaluateVariant} from '../apps/server/practice/exercises.ts';
import {contentHash,PracticeSimulator} from '../apps/server/practice/simulator.ts';
import {flankProposal,routeDecision} from '../scripts/practice/flank-proposal.ts';

test('a free replacement can take the vacant marker without accessing hidden state',async()=>{
  const c=(await buildExercises()).find(e=>e.id==='S05')!;
  const view=new PracticeSimulator(c.config,c.state,c.seed).observe(c.seat);
  const before=contentHash(view);
  const retreat=c.variants[1].steps[0].action;
  const choice=flankProposal(view,c.seat,retreat);
  assert.ok(choice);
  assert.equal(choice.objective,c.goal);
  assert.ok(choice.gap<choice.originalGap);
  assert.equal(contentHash(view),before);
  const outcome=await evaluateVariant(c,{id:'policy',steps:[{seat:c.seat,action:choice.action}]},'balanced');
  assert.ok(outcome.completed);
  assert.equal(outcome.metric,1);
  assert.equal(flankProposal(view,c.seat,c.variants[0].steps[0].action),undefined);
  assert.equal(flankProposal({...view,round:4},c.seat,retreat),undefined);
  assert.equal(flankProposal(view,2,retreat),undefined);
});

test('preserve the holder when another goal would cost existing control',async()=>{
  const c=(await buildExercises()).find(e=>e.id==='S04')!;
  assert.equal(flankProposal(c.state,c.seat,c.variants[0].steps[0].action,false),undefined);
});

test('route policy respects protected orders, accepts a legal capture and preserves the input',async()=>{
  const c=(await buildExercises()).find(e=>e.id==='S05')!;
  const view=new PracticeSimulator(c.config,c.state,c.seed).observe(c.seat);
  const action=c.variants[1].steps[0].action;
  const plan=buildTurnPlan(view,c.seat);
  const assigned=plan.assignments.find(a=>a.unit==='1-1')!;
  for(const task of ['hold','mission','deliver'] as const){
    assigned.task=task;
    assert.equal(routeDecision(view,1,{action,plan}),undefined);
  }
  assigned.task='capture';
  const before=contentHash({view,action,plan});
  const change=routeDecision(view,1,{action,plan});
  assert.ok(change?.legal&&change.flank&&change.flank.gap<=3);
  assert.equal(contentHash({view,action,plan}),before);
  const result=await evaluateVariant(c,{id:'policy',steps:[{seat:1,action:change.action}]},'balanced');
  assert.equal(result.metric,1);
});
