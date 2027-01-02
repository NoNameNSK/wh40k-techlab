import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {tradeGain,comparable,contrast,fields,mixture,type Trade} from '../apps/server/practice/strategic-trade.ts';
import {predict} from '../apps/server/practice/specialists.ts';

const empty:Trade={primary:0,secondary:0,denied:0,ownMaterial:0,enemyMaterial:0,future:0};
const sacrifice={...empty,secondary:5,denied:3,ownMaterial:-1,future:-2};
const weights=[1,1,1,2,2,.5];

test('a sacrifice can be worth more than survival only with compensation',()=>{
  assert.ok(predict(weights,contrast(empty,sacrifice))>0);
  assert.ok(predict(weights,contrast(empty,{...sacrifice,secondary:0,denied:0}))<0);
  assert.equal(predict(weights,contrast(empty,sacrifice)),-predict(weights,contrast(sacrifice,empty)));
  assert.equal(predict(weights,contrast(empty,empty)),0);
});
test('success and failure are mixed once, with no VP on a failed attempt',()=>{
  assert.deepEqual(mixture(empty,sacrifice,0),empty);
  assert.deepEqual(mixture(empty,sacrifice,1),sacrifice);
  assert.equal(mixture(empty,sacrifice,.25).denied,.75);
  assert.throws(()=>mixture(empty,sacrifice,1.01));
  assert.throws(()=>mixture(empty,sacrifice,NaN));
});
test('a trade cannot silently change the unit or substitute a multi-charge',()=>{
  const a={type:'rollCharge' as const,id:'1-1-0-0',targets:['2-1']};
  assert.ok(comparable(a,{...a,targets:['2-2']}));
  assert.ok(!comparable(a,{...a,id:'1-2-0-0'}));
  assert.ok(!comparable(a,{...a,targets:['2-1','2-2']}));
});
test('model and samples retain the same semantics and independent splits',()=>{
  const rows=JSON.parse(readFileSync('docs/ai/trade-samples.json','utf8'));
  const model=JSON.parse(readFileSync('scripts/practice/trade-model.json','utf8'));
  assert.equal(model.hash,contentHash(rows));
  assert.deepEqual(fields,model.fields);
  assert.equal(model.valueHash,contentHash(JSON.parse(readFileSync('scripts/practice/preservation-model.json','utf8'))));
  assert.ok(model.weights.every((n:number)=>Number.isFinite(n)&&n>0));
  for(const row of rows){
    assert.notEqual(model.training.includes(row.seed),model.validation.includes(row.seed));
    assert.equal(new Set(row.outcomes.map((o:{stream:number})=>o.stream)).size,model.training.includes(row.seed)?3:1);
    assert.equal(row.x.length,fields.length);
  }
});

test('revised trades reject pure avoidance and recognize a paid sacrifice',()=>{
  const retreat={...empty,ownMaterial:.5,future:5};
  assert.ok(tradeGain(empty,retreat,weights,false)>1);
  assert.equal(tradeGain(empty,retreat,weights,true),0);
  assert.ok(tradeGain(empty,sacrifice,weights,true)>1);
  assert.equal(tradeGain(empty,{...sacrifice,primary:-10},weights,true),0);
  assert.ok(tradeGain(empty,{...empty,enemyMaterial:2,ownMaterial:-1},weights,true)>1);
});
