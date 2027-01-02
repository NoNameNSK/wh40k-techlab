import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {arms,armedPlanner,inputs,rankPlans,selectArm,type StrategyWeights} from '../apps/server/practice/turn-choice.ts';
import {sources,pilot,final} from '../scripts/practice/fork-cases.ts';

const load=(file:string)=>JSON.parse(readFileSync(file,'utf8'));
test('one executor per arm, no shared mutable plan across forks',()=>{
  const m=load('scripts/practice/turn-model.json');
  assert.equal(armedPlanner(m,'v5'),undefined);
  for(const style of arms){
    if(style==='v5')continue;
    const a=armedPlanner(m,style)!,b=armedPlanner(m,style)!;
    assert.equal(a.forced,style);
    assert.notEqual(a.queue,b.queue);
    assert.notEqual(a.changes,b.changes);
  }
});
test('rank by predicted paired advantage, stable tie order',()=>{
  const w:StrategyWeights={aggressive:[1,-1],control:[0,2],missions:[1,0],defensive:[0,0]};
  assert.equal(rankPlans([1,1],w)[0].style,'control');
  assert.equal(rankPlans([1,0],w)[0].style,'aggressive');
  assert.throws(()=>rankPlans([0],w));
});
test('conservative chooser requires a positive margin on every dice stream',()=>{
  const a:StrategyWeights={aggressive:[2],control:[.25],missions:[0],defensive:[0]};
  const b={...a,aggressive:[-1]};
  assert.equal(selectArm(rankPlans([1],a),false),'aggressive');
  assert.equal(selectArm(rankPlans([1],a,[a,b]),true),'v5');
  assert.equal(selectArm(rankPlans([1],a,[a,a]),true),'aggressive');
});
test('paired data and held-out games have different seeds and balanced lineup coverage',()=>{
  const all=[...sources,...pilot,...final];
  assert.equal(new Set(all.map(a=>a[0])).size,all.length);
  for(const group of [sources,pilot,final])assert.equal(new Set(group.map(a=>a[2])).size,3);
  const rows=load('docs/ai/fork-training.json'),m=load('scripts/practice/turn-choice-model.json');
  const robust=load('scripts/practice/turn-choice-robust.json');
  assert.equal(m.hash,contentHash(rows));
  assert.equal(robust.hash,m.hash);
  assert.deepEqual(robust.weights,m.weights);
  assert.equal(robust.streams.length,rows[0].trials.length);
  for(const model of [m,robust])for(const audit of model.metrics.audit){
    const row=rows.find((r:{seed:number})=>r.seed===audit.seed);
    assert.equal(selectArm(rankPlans(row.x,model.weights,model.streams),!!model.streams),audit.choice);
  }
  assert.deepEqual(m.inputs,inputs);
  assert.equal(m.model,contentHash(load('scripts/practice/turn-model.json')));
  assert.equal(m.values,contentHash(load('scripts/practice/preservation-model.json')));
  assert.deepEqual(m.seeds,sources.map(a=>a[0]));
  for(const row of rows){
    assert.equal(row.x.length,inputs.length);
    assert.ok(row.trials.length>=2);
    const seeds=new Set<number>();
    for(const group of row.trials){
      assert.deepEqual(group.map((e:{arm:string})=>e.arm),arms);
      seeds.add(group[0].stream);
      for(const item of group){
        assert.equal(item.stream,group[0].stream);
        assert.ok(item.commands>0&&Number.isFinite(item.delta));
        if(!item.changes)assert.equal(item.actions,group[0].actions);
      }
    }
    assert.equal(row.trials.length,seeds.size);
    assert.ok(rankPlans(row.x,m.weights).every(t=>Number.isFinite(t.gain)));
  }
});
