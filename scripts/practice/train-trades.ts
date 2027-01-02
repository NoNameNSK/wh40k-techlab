import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import type {Seat,Snapshot} from '@techlab/protocol';
import {contentHash,type Action} from '../../apps/server/practice/simulator.ts';
import {comparable,contrast,tradeEvaluator,fields} from '../../apps/server/practice/strategic-trade.ts';
import {predict} from '../../apps/server/practice/specialists.ts';

const sources=[[701,11],[797,10],[887,9],[997,11],[1103,9],[1151,10],[1201,11],[1259,9],[1301,10],[1361,11],[1423,9],[1481,10],[1531,11],[1601,9],[1663,10],[1723,11],[1789,9],[1823,10],[1877,11],[1931,9],[1993,11],[5521,9],[5573,10],[5641,11],[5701,9],[5779,10],[5839,11],[5897,9],[6073,10],[6011,11],[6131,9],[6197,10],[6257,11],[6311,9],[6373,10],[6421,11]];
type Outcome={stream:number;base:number;alternative:number};
type Fork={seed:number;version:number;seat:Seat;s:Snapshot;original:Action;alternative:Action;outcomes:Outcome[]};
type Row={seed:number;version:number;seat:Seat;kind:string;x:number[];outcomes:Outcome[]};
const value=JSON.parse(await readFile('scripts/practice/preservation-model.json','utf8'));
const path='docs/ai/trade-samples.json';
const rows:Row[]=[];
if(process.argv.includes('--refit'))rows.push(...JSON.parse(await readFile(path,'utf8')));
else{
  for(const [seed] of sources){
    const data:Fork[]=JSON.parse(await readFile('.practice-artifacts/trades/'+seed+'.json','utf8'));
    for(const {s,version,seat,original,alternative,outcomes} of data){
      assert.ok(comparable(original,alternative),seed+' '+version);
      const evaluate=tradeEvaluator(s,seat,value.weights);
      const a=evaluate(original),b=evaluate(alternative);
      assert.ok(a&&b,seed+' '+version+' '+original.type);
      rows.push({seed,version,seat,kind:original.type,x:contrast(a,b),outcomes});
    }
  }
  await writeFile(path,JSON.stringify(rows,null,2)+'\n');
}
const train=rows.filter(r=>r.seed<2000),test=rows.filter(r=>r.seed>=2000);
assert.ok(train.length===69&&test.length>0);
for(const r of rows)assert.ok(r.x.length===fields.length&&r.x.every(Number.isFinite)&&
  new Set(r.outcomes.map(o=>o.stream)).size===(r.seed<2000?3:1));
// One vote per position. Bound extreme late dice swings and give extra
// importance to turning a loss into a win.
const target=(r:Row)=>r.outcomes.reduce((n,o)=>n+Math.max(-15,Math.min(15,o.alternative-o.base))+
  2*(Math.sign(o.alternative)-Math.sign(o.base)),0)/r.outcomes.length;
const prior=[1,1,1,2,2,.5],weights=prior.slice();
for(let pass=0;pass<200;pass++)for(let j=0;j<weights.length;j++){
  let xx=24,xy=24*prior[j];
  for(const r of train){
    const x=r.x[j];
    xx+=x*x;
    xy+=x*(target(r)-predict(weights,r.x)+x*weights[j]);
  }
  weights[j]=Math.max(.05,xy/xx);
}
const mae=(w:number[])=>test.reduce((n,r)=>n+Math.abs(predict(w,r.x)-target(r)),0)/test.length;
const metrics={train:train.length,test:test.length,mae:mae(weights),prior:mae(prior),zero:mae(prior.map(()=>0))};
console.log(weights,metrics);
const model={weights,prior,metrics,fields,sources,training:sources.slice(0,21).map(a=>a[0]),validation:sources.slice(21).map(a=>a[0]),
  valueHash:contentHash(value),hash:contentHash(rows)};
await writeFile('scripts/practice/trade-model.json',JSON.stringify(model,null,2)+'\n');
