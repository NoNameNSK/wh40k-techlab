import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {missionPack} from '@techlab/protocol';
import {assignActive,assignPair,centreReward,missionPlan,pairCoverage} from '../apps/server/practice/mission-planning.ts';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash} from '../apps/server/practice/simulator.ts';

const pack=missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
const choice=(unit:string,value:number)=>({units:[unit],value});
test('reserve a flexible runner for a second task, including group tasks',()=>{
  const a=assignPair([choice('fast',5),choice('scout',4)],[choice('fast',5)]);
  assert.deepEqual(a.first.units,['scout']);
  assert.equal(a.value,9);
  assert.equal(assignPair([{units:['a','b'],value:5}],[choice('b',4)]).value,5);
  assert.equal(assignPair([],[]).value,0);
});
test('later draws can displace an earlier assignment without using any unit twice',()=>{
  const result=assignActive(['a','b','c','d'],{
    a:[choice('runner',3),choice('holder',2)],b:[choice('scout',3)],c:[],d:[choice('runner',5)]
  });
  assert.deepEqual(result.units,[['holder'],['scout'],[],['runner']]);
  assert.equal(result.value,10);
});
test('use actual deck exclusions, fixed cards and redraw opportunity',()=>{
  assert.equal(pairCoverage(pack,[],[],false,1,{}).count,136);
  assert.equal(pairCoverage(pack,[],[],false,2,{}).count,153);
  assert.equal(pairCoverage(pack,[],['beacon'],false,1,{}).count,120);
  const scores={'centre-ground':[choice('scout',5)]};
  assert.equal(pairCoverage(pack,['centre-ground','beacon'],[],true,1,scores).value,5);
  const cards=pack.secondary.filter(c=>['behind-enemy-lines','centre-ground','beacon'].includes(c.id));
  assert.equal(pairCoverage({...pack,secondary:cards},[],[],false,1,scores).value,5);
});
test('centre access accounts for footprints, enemy denial, shock and aircraft',()=>{
  type Figure=Parameters<typeof centreReward>[0][number];
  const model=(x:number)=>({position:{x,y:22},shape:'round',width:25.4,length:25.4,diameter:25.4,angle:0,keywords:[]} as unknown as Figure);
  assert.equal(centreReward([model(30)],[model(38)]),5);
  assert.equal(centreReward([model(30)],[model(35)]),3);
  assert.equal(centreReward([model(30)],[model(32)]),0);
  assert.equal(centreReward([{...model(30),battleShocked:true}],[]),0);
  assert.equal(centreReward([{...model(30),keywords:['AIRCRAFT']}],[]),0);
});
test('the published deployment model is fitted on distinct games and contains both initiatives',()=>{
  const model=JSON.parse(readFileSync('scripts/practice/mission-model.json','utf8'));
  const data=JSON.parse(readFileSync('docs/ai/mission-samples.json','utf8'));
  assert.equal(model.hash,contentHash(data.rows));
  assert.equal(new Set([...model.training,...model.validation]).size,data.rows.length);
  assert.equal(new Set(data.rows.map((r:{first:boolean})=>r.first)).size,2);
  assert.ok(model.weights.every(Number.isFinite));
});
test('no assignments before a roster and layout exist',async()=>{
  const sc=await loadPracticeScenario();
  const sim=new PracticeSimulator(sc.config,undefined,523);
  assert.equal(missionPlan(sim.observe(1),1),undefined);
});

test('a real pre-roll player observation yields a deterministic plan for both initiatives without mutations',()=>{
  const {observation,seat}=JSON.parse(readFileSync('tests/fixtures/practice-deployment-zone-real.json','utf8')).rows[0];
  const hash=contentHash(observation);
  assert.equal(observation.firstPlayer,undefined);
  const plan=missionPlan(observation,seat);
  assert.ok(plan);
  assert.equal(plan.pairs,136);
  assert.equal(Object.keys(plan.first).length,18);
  assert.ok(plan.features.every(Number.isFinite));
  assert.ok(plan.roles.length>1);
  assert.ok(plan.features[0]>=plan.features[1]);
  assert.deepEqual(plan,missionPlan(observation,seat));
  assert.equal(contentHash(observation),hash);
});
