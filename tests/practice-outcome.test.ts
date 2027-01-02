import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {acceptOutcome,probability,controlOdds,heads,type Head} from '../apps/server/practice/mission-outcome.ts';
import {loadPracticeScenario,bootstrapPractice} from '../apps/server/practice/scenarios.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {training,validation,pilot,final} from '../scripts/practice/outcome-cases.ts';

test('probability and mutually exclusive control events stay bounded',()=>{
  assert.equal(probability([0],[1]),.5);
  assert.throws(()=>probability([1],[]));
  for(const z of [-10000,0,10000]){
    const p=probability([z],[1]);
    assert.ok(p>=0&&p<=1);
  }
  assert.deepEqual(controlOdds(.3,.1),{hold:.3,retake:.1});
  assert.deepEqual(controlOdds(.8,.8),{hold:.5,retake:.5});
});
test('independent game partitions cover three lineups',()=>{
  const all=[...training,...validation,...pilot,...final];
  assert.equal(new Set(all.map(a=>a[0])).size,all.length);
  for(const group of [training,validation,pilot,final])assert.equal(new Set(group.map(a=>a[2])).size,3);
});
test('catalogue lineups have distinct compositions accepted by simulator',async()=>{
  const armies=new Set<string>();
  for(const i of [0,1,2] as const){
    const scenario=await loadPracticeScenario(i);
    await bootstrapPractice(scenario,11);
    for(const army of Object.values(scenario.seats))armies.add(army.roster.map(u=>u.name).sort().join(','));
  }
  assert.equal(armies.size,6);
});
test('model matches replay data with valid labels and no future in round five',()=>{
  const read=(path:string)=>JSON.parse(readFileSync(path,'utf8'));
  const games=read('docs/ai/outcome-samples.json'),model=read('scripts/practice/outcome-model.json');
  assert.equal(contentHash(games),model.hash);
  assert.deepEqual(model.seeds,[...training,...validation].map(a=>a[0]));
  for(const h of heads)assert.ok(model.weights[h].every(Number.isFinite));
  for(const game of games)for(const row of game.rows){
    assert.ok(row.round+row.horizon<=5&&[0,1].includes(row.y));
    assert.equal(row.head==='card',row.horizon===0);
    assert.ok(Number.isFinite(probability(model.weights[row.head as Head],row.x)));
  }
});

test('projected control alone cannot displace an offensive trade',()=>{
  assert.equal(acceptOutcome(1.6,0,true),false);
  assert.equal(acceptOutcome(1.6,0,false),true);
  assert.equal(acceptOutcome(2.5,2,true),true);
  assert.equal(acceptOutcome(1,4,true),false);
});
