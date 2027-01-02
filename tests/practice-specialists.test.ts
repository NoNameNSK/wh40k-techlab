import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {acceptTactic,tactics,type Specialists,adaptivePair,fitSpecialist,predict,type Trial} from '../apps/server/practice/specialists.ts';

test('paired outcomes share random percentiles and leave no cursor between positions',()=>{
  const a:number[]=[],b:number[]=[];
  const result=adaptivePair(723,u=>{a.push(u);return u;},u=>{b.push(u);return u+3;});
  assert.deepEqual(a,b);
  assert.equal(new Set(a).size,16);
  assert.deepEqual(result,{mean:3,se:0,n:16});
  assert.deepEqual(adaptivePair(723,u=>u,u=>u+3),result);
});

test('budget grows for ambiguous decisions, stays bounded and rejects bad outcomes',()=>{
  const sample=(u:number)=>u<.5?-1:1;
  const result=adaptivePair(701,()=>0,sample);
  assert.equal(result.n,256);
  assert.deepEqual(result,adaptivePair(701,()=>0,sample));
  assert.notEqual(result.mean,adaptivePair(702,()=>0,sample).mean);
  assert.equal(adaptivePair(5,sample,sample).n,64);
  assert.throws(()=>adaptivePair(5,()=>NaN,sample));
});

test('specialists use one vote per position, no action bias or cross-tactic fit',()=>{
  const row:Trial={id:'a',seed:1,version:15,kind:'rollCharge',x:[1,0],mean:3,se:0,n:16};
  const second={...row,id:'b',x:[0,1],mean:-2};
  const w=fitSpecialist([row,second]);
  assert.deepEqual(w,fitSpecialist([{...row,n:256},second]));
  assert.ok(predict(w,[1,0])>0&&predict(w,[0,1])<0);
  assert.equal(predict(w,[1,-1]),-predict(w,[-1,1]));
  assert.equal(predict(w,[0,0]),0);
  assert.throws(()=>predict(w,[1]));
  assert.throws(()=>fitSpecialist([row,{...second,kind:'proposeShot'}]));
  assert.throws(()=>fitSpecialist([]));
});

test('published specialists reproduce from disjoint, deduplicated tactical samples',async()=>{
  const rows:Trial[]=JSON.parse(await readFile('docs/ai/tactical-samples.json','utf8'));
  const {model,hash}:{model:Specialists;hash:string}=JSON.parse(await readFile('scripts/practice/tactical-model.json','utf8'));
  assert.equal(contentHash(rows),hash);
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  assert.ok(!model.training.some(n=>model.validation.includes(n)));
  const train=rows.filter(r=>model.training.includes(r.seed));
  assert.ok(train.length>=500&&train.length<=1000);
  for(const kind of tactics){
    const sample=train.filter(r=>r.kind===kind);
    assert.ok(new Set(sample.map(r=>r.n)).size>1);
    assert.deepEqual(fitSpecialist(sample),model.weights[kind]);
    assert.ok(rows.some(r=>model.validation.includes(r.seed)&&r.kind===kind));
  }
});

test('preserve priority fire unless expected primary scoring improves',()=>{
  const x=[1,.32,.32,.27,0,-.08];
  assert.equal(acceptTactic('proposeShot',x,.74,false),true);
  assert.equal(acceptTactic('proposeShot',x,.74,true),false);
  assert.equal(acceptTactic('rollCharge',x,.74,true),true);
  x[4]=1;
  assert.equal(acceptTactic('proposeShot',x,.74,true),true);
  assert.equal(acceptTactic('proposeShot',x,.35,true),false);
});

test('require a measurable movement benefit beyond staging and threat proxies',()=>{
  const x=[0,0,-.13,-2.2,0,0,0,0];
  assert.equal(acceptTactic('reformUnit',x,.69,true),true);
  assert.equal(acceptTactic('reformUnit',x,.69,true,true),false);
  x[1]=8.881784197001252e-16;
  assert.equal(acceptTactic('reformUnit',x,1.12,true,true),false);
  x[5]=-.2;
  assert.equal(acceptTactic('reformUnit',x,.69,true,true),true);
});
