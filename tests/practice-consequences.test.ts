import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildExercises} from '../apps/server/practice/exercises.ts';
import {compareConsequences,selectBranch} from '../apps/server/practice/consequences.ts';
import {PracticeSimulator,contentHash} from '../apps/server/practice/simulator.ts';

const cases=await buildExercises();
function fixture(id:string){
  const c=cases.find(c=>c.id===id)!;
  const sim=new PracticeSimulator(c.config,c.state,c.seed);
  const [good,bad]=c.variants.map(v=>v.steps[0].action);
  return {view:sim.observe(c.seat),seat:c.seat,good,bad,sim};
}

test('one turn and two turns share the same first boundary, with actual opponent commands on the second',async()=>{
  const {view,seat,good,bad,sim}=fixture('S06');
  const before=contentHash(view),seed=sim.seed;
  const short=await compareConsequences(view,seat,bad,good,1);
  const deep=await compareConsequences(view,seat,bad,good,2);
  assert.ok(short&&deep);
  assert.equal(short.samples.length,2);
  assert.equal(deep.samples.length,2);
  for(const [i,pair] of deep.samples.entries())for(const arm of ['base','candidate'] as const){
    const first:typeof pair.base=short.samples[i][arm];
    assert.equal(first.checkpoints.length,1);
    assert.equal(first.replies,0);
    assert.deepEqual(first.checkpoints[0],pair[arm].checkpoints[0]);
    assert.equal(pair[arm].checkpoints.length,2);
    assert.ok(pair[arm].replies>0);
    assert.ok(pair[arm].commands>first.commands);
  }
  assert.equal(contentHash(view),before);
  assert.equal(sim.seed,seed);
  assert.equal(sim.events().length,0);
});

test('a terminal victory takes priority and does not invent another opponent turn',async()=>{
  const {view,seat,good,bad}=fixture('S10');
  const result=await compareConsequences(view,seat,bad,good);
  assert.ok(result);
  assert.deepEqual(result.action,good);
  for(const {base,candidate} of result.samples){
    assert.equal(candidate.checkpoints.length,1);
    assert.ok(candidate.checkpoints[0].terminal);
    assert.ok(candidate.checkpoints[0].margin>0&&base.checkpoints[0].margin<0);
  }
  const reverse=await compareConsequences(view,seat,good,bad);
  assert.deepEqual(reverse?.action,good);
  assert.deepEqual(result.samples.map(x=>x.base),reverse?.samples.map(x=>x.candidate));
});

test('unavailable, identical and incomplete rollouts cannot override the incumbent',async()=>{
  const {view,seat,good,bad}=fixture('S06');
  assert.equal(await compareConsequences(view,seat,good,structuredClone(good)),undefined);
  assert.equal(await compareConsequences(view,seat===1?2:1,good,bad),undefined);
  const result=await compareConsequences(view,seat,bad,good,2,1);
  assert.equal(result?.reason,'incomplete');
  assert.deepEqual(result?.action,bad);
  assert.match(result?.failure??'',/command limit/);
});

test('a good mean cannot hide a losing branch or a wasted reroll when protecting a lead',()=>{
  function sample(gain:number,margin:number,resources=0){
    const before={utility:0,margin:0,resources:0,objectives:0,cp:0,threat:0,terminal:false};
    return {gain,base:{checkpoints:[before]},candidate:{checkpoints:[{...before,utility:gain,margin,resources}]}};
  }
  const move=fixture('S05').good;
  const paid={protect:true,paid:true};
  const retry={type:'rerollCharge' as const,id:'1-0-0-0'};
  const unstable=[sample(-1.62,0),sample(4.34,0)];
  assert.equal(selectBranch(unstable,retry).change,true);
  assert.equal(selectBranch(unstable,retry,paid).reason,'protect-lead');
  assert.equal(selectBranch([sample(1,0),sample(1,0)],retry,paid).reason,'save-cp');
  assert.equal(selectBranch([sample(1,0),sample(1,0)],retry,{...paid,paid:false}).change,true);
  const trailing={protect:false,paid:false};
  assert.equal(selectBranch([sample(.47,0,-.4),sample(9.27,8,.6)],move,trailing).change,true);
  assert.equal(selectBranch([sample(-.47,0,-.4),sample(9.27,8,.6)],move,trailing).reason,'exposed-move');
  assert.equal(selectBranch([sample(7,7),sample(6,5)],retry,paid).change,true);
  assert.throws(()=>selectBranch([],retry));
});
