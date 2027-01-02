import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitStreams,streamDecision,streamEstimate,summarizePairs,type Intervention} from '../apps/server/practice/stream-value.ts';

const outcomes=[{stream:1,base:1,alternative:-9},{stream:2,base:-7,alternative:3},{stream:3,base:0,alternative:0}];
const x=[1,0,0,1,0,1,0,-1,0,0,0];
const rows:Intervention[]=[1,2,3,4].map(seed=>({seed,version:100,x,kind:'reformUnit',outcomes}));

test('paired rate denominators count draws and losses of ten VP, not only decisive games',()=>{
  assert.deepEqual(summarizePairs(outcomes),{mean:0,sd:10,winBase:1/3,winAlternative:1/3,downside:1/3,upside:1/3,mixed:true});
  assert.equal(summarizePairs(outcomes.map(o=>({...o,base:12,alternative:12}))).sd,0);
});
test('repeated streams and invalid or unbalanced pairs are rejected',()=>{
  assert.throws(()=>summarizePairs([outcomes[0],outcomes[0]]));
  assert.throws(()=>summarizePairs(outcomes.slice(0,1)));
  assert.throws(()=>summarizePairs([...outcomes,{stream:4,base:0,alternative:NaN}]));
  assert.throws(()=>fitStreams([...rows,rows[0]],[]));
  assert.throws(()=>fitStreams([...rows,{...rows[0],version:200,outcomes:outcomes.slice(1)}],[]));
});
test('all branches from a held-out seed stay out of both policy and neighbourhood',()=>{
  const model=fitStreams(rows,[4]);
  const extra={...rows[3],version:500,outcomes:outcomes.map(p=>({...p,alternative:99}))};
  assert.deepEqual(fitStreams([...rows,extra],[4]),model);
  assert.equal(model.neighbours.length,3);
  assert.equal(streamEstimate(model,'rollCharge',x),undefined);
  const prediction=streamEstimate(model,'reformUnit',x);
  assert.ok(prediction);
  assert.equal(prediction.support,3);
  assert.equal(prediction.spread,10);
  assert.equal(prediction.gain,0);
  assert.equal(streamDecision(model,'streams','reformUnit',x)?.changed,false);
});
test('opposite rolls cancel before fitting and do not multiply the weight of a position',()=>{
  const positive=rows.map(r=>({...r,outcomes:r.outcomes.map(o=>({...o,alternative:o.base+3}))}));
  const model=fitStreams(positive,[]);
  const e=streamEstimate(model,'reformUnit',x)!;
  assert.ok(e.minimum>0&&e.gain>0);
  assert.equal(e.localGain,3);
  assert.equal(streamDecision(model,'risk','reformUnit',x)?.changed,true);
  for(const n of model.neighbours)n.mean=-1;
  assert.equal(streamDecision(model,'risk','reformUnit',x)?.reason,'no-local-support');
  for(const n of model.neighbours)n.downside=.5;
  assert.equal(streamDecision(model,'risk','reformUnit',x)?.reason,'risk');
  assert.deepEqual(model.value,fitStreams(positive.map(r=>({...r,outcomes:r.outcomes.slice(1)})),[]).value);
});
