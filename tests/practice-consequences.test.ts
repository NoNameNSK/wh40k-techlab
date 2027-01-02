import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildExercises} from '../apps/server/practice/exercises.ts';
import {challenger} from '../scripts/practice/consequence-bot.ts';
import {compareConsequences,selectBranch,needsMorePairs} from '../apps/server/practice/consequences.ts';
import {PracticeSimulator,contentHash} from '../apps/server/practice/simulator.ts';

import {readFile} from 'node:fs/promises';
import {learnedValue,replyClass,type LearnedModel} from '../apps/server/practice/opponent.ts';
import {positionFeatures} from '../apps/server/practice/strategy.ts';

const cases=await buildExercises();
const {model}:{model:LearnedModel}=JSON.parse(await readFile('scripts/practice/v5-model.json','utf8'));
function fixture(id:string){
  const c=cases.find(c=>c.id===id)!;
  const sim=new PracticeSimulator(c.config,c.state,c.seed);
  const [good,bad]=c.variants.map(v=>v.steps[0].action);
  return {view:sim.observe(c.seat),seat:c.seat,good,bad,sim};
}

test('value predicts remaining VP from public features and respects model bounds',()=>{
  const {view,seat}=fixture('S06');
  const f=positionFeatures(view,seat);
  assert.equal(learnedValue({...model,weights:model.weights.map(()=>0)},view,seat,f),f.margin);
  const huge={...model,weights:model.weights.map((_,i)=>i===0?1000:0)};
  assert.equal(Math.abs(learnedValue(huge,view,seat,f)-f.margin),30);
  assert.throws(()=>learnedValue({...model,weights:[]},view,seat,f),/feature count/);
  assert.equal(model.training.some(seed=>model.validation.includes(seed)),false);
  const charge={type:'rollCharge' as const,id:'1-0-0-0',targets:['2-0']};
  assert.equal(replyClass({...view,round:3},charge),'rollCharge-early');
  assert.equal(replyClass({...view,round:4},charge),'rollCharge-late');
});

test('learned rollouts isolate observations and preserve terminal scores',async()=>{
  for(const id of ['S06','S10']){
    const {view,seat,bad,good,sim}=fixture(id);
    const before=contentHash(view);
    const result=await compareConsequences(view,seat,bad,good,2,120,undefined,false,model);
    assert.ok(result&&!result.failure);
    assert.equal(result.samples.length,2);
    for(const pair of result.samples)for(const arm of [pair.base,pair.candidate]){
      assert.ok(arm.modeled!==undefined&&arm.overrides!==undefined&&arm.modeled>=arm.overrides);
      for(const p of arm.checkpoints){
        if(p.terminal)assert.equal(p.utility,Math.sign(p.margin)*100+p.margin/100);
        else assert.ok(Math.abs(p.utility-p.margin)<=30.000001);
      }
    }
    assert.equal(contentHash(view),before);
    assert.equal(sim.events().length,0);
  }
});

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
  const robust={...trailing,robust:true};
  const lucky=[sample(4.7,5),sample(0,0),sample(-.7,0),sample(-1.4,0),sample(.9,0)];
  assert.equal(selectBranch(lucky,retry,trailing).change,true);
  assert.equal(selectBranch(lucky,retry,robust).reason,'single-outlier');
  const leading={...robust,protect:true};
  const route=[sample(10,5,1),sample(-.1,0,.2),sample(-1,0),sample(2.7,0,1),sample(-.2,0,1)];
  assert.equal(selectBranch(route,move,leading).reason,'protect-lead');
  assert.equal(selectBranch(route,retry,leading).reason,'protect-lead');
  assert.equal(selectBranch([...route,sample(1,-1)],move,leading).reason,'protect-lead');
  assert.equal(selectBranch([...route,sample(1,0,-.1)],move,leading).reason,'protect-lead');
  const late={...robust,lateMove:true};
  assert.equal(selectBranch([sample(.6,0),sample(2,0),sample(1,0),sample(.7,0)],move,late).reason,'no-late-impact');
  assert.equal(selectBranch([sample(1,0,.4),sample(2,0),sample(1,0),sample(.7,0)],move,late).change,true);
  assert.throws(()=>selectBranch([],retry));
});

test('adaptive sampling stops on clear gains, losses and ties, extends noisy decisions and caps work',()=>{
  assert.ok(needsMorePairs([1]));
  assert.ok(!needsMorePairs([3,4]));
  assert.ok(needsMorePairs([3,4],true));
  assert.ok(needsMorePairs([3,4,5],true));
  assert.ok(!needsMorePairs([3,4,5,4],true));
  assert.ok(!needsMorePairs([-2,-2],true));
  assert.ok(!needsMorePairs([-2,-2]));
  assert.ok(!needsMorePairs([0,0]));
  assert.ok(needsMorePairs([.12,.24]));
  assert.ok(needsMorePairs([-1,4,0,1]));
  assert.ok(!needsMorePairs([-1,4,0,1,-3]));
});

test('ranked challengers preserve acting unit and require distinct targets or routes',()=>{
  const shot={type:'proposeShot' as const,attacker:'1-1-0-0',target:'2-1-0-0',weapon:0};
  const other={...shot,target:'2-2-0-0'};
  assert.equal(challenger(shot,[{...shot,target:'2-1-0-1'},{...other,attacker:'1-2-0-0'},other]),other);
  const charge={type:'rollCharge' as const,id:shot.attacker,targets:['2-1']};
  const next={...charge,targets:['2-2']};
  assert.equal(challenger(charge,[charge,{...next,id:'1-2-0-0'},next]),next);
  const route=(x:number)=>({type:'reformUnit' as const,id:shot.attacker,moves:[{id:shot.attacker,position:{x,y:3},angle:0}]});
  assert.deepEqual(challenger(route(0),[route(1),route(2)]),route(2));
  assert.equal(challenger(route(0),[route(1)]),undefined);
});
