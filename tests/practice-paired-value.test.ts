import assert from 'node:assert/strict';
import {test} from 'node:test';
import {acceptEffect,contrasts,trainEffects,estimateEffect,type Pair} from '../apps/server/practice/paired-value.ts';

const feature=(value:number)=>[value,...Array(10).fill(0)];
const rows:Pair[]=[1,2,3,4,5,6].map(seed=>({seed,x:feature(seed%2?1:-1),delta:seed%2?4:-4}));

test('all interventions from a held-out game stay out of every fitted model',()=>{
  const before=trainEffects(rows,[6]);
  const after=trainEffects([...rows,{seed:6,x:feature(100),delta:-100}],[6]);
  assert.deepEqual(before,after);
  assert.deepEqual(before.training,[1,2,3,4,5]);
  assert.equal(before.omissions.length,5);
  for(const [i,seed] of before.training.entries()){
    assert.deepEqual(before.omissions[i],trainEffects(rows,[seed,6]).weights);
  }
});

test('paired gain changes sign for a reversed feature difference and zero is neutral',()=>{
  const model=trainEffects(rows,[]);
  const positive=estimateEffect(model,feature(1));
  assert.ok(positive.gain>0&&positive.minimum>0);
  assert.equal(estimateEffect(model,feature(-1)).gain,-positive.gain);
  assert.equal(estimateEffect(model,feature(0)).gain,0);
});
test('unchanged predictions are neutral and context cannot reward a target swap alone',()=>{
  const context=[0,1,0,1,.4];
  const neutral=contrasts([...context,0,0,0,0,0,0]);
  assert.ok(neutral.every(x=>x===0));
  const a=contrasts([...context,1,-1,2,1,2,.25]);
  const b=contrasts([...context,-1,1,-2,-1,-2,-.25]);
  assert.ok(a.every((v,i)=>v===-b[i]));
  const negative=rows.map(row=>({...row,x:contrasts([...context,0,0,0,0,0,-row.x[0]])}));
  const m=trainEffects(negative,[],true);
  assert.equal(m.weights[4],0);
  assert.ok(m.omissions.every(w=>w[4]>=0));
});

test('guarded routes need more than lower threat and keep the stability requirement',()=>{
  const x=contrasts([1,0,0,0,.1,0,0,-1.41,0,0,0]);
  assert.ok(acceptEffect('stable','reformUnit',x,2.6,.4));
  assert.ok(!acceptEffect('guarded','reformUnit',x,2.6,.4));
  x[5]=.06;
  assert.ok(acceptEffect('guarded','reformUnit',x,.7,.4));
  assert.ok(!acceptEffect('guarded','reformUnit',x,.7,-.2));
  assert.ok(!acceptEffect('guarded','reformUnit',x,.4,.1));
  assert.ok(acceptEffect('guarded','rollCharge',feature(0),.6,.1));
});

test('reject invalid samples and incompatible artifacts',()=>{
  assert.throws(()=>trainEffects(rows.slice(0,1),[]));
  assert.throws(()=>trainEffects([...rows,{seed:42,x:feature(0),delta:NaN}],[]));
  const model=trainEffects(rows,[]);
  assert.throws(()=>estimateEffect(model,[0]));
  assert.throws(()=>estimateEffect(model,feature(Infinity)));
  assert.throws(()=>estimateEffect({...model,omissions:[]},feature(1)));
});
