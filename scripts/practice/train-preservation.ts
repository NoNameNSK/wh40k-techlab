import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {contentHash} from '../../apps/server/practice/simulator.ts';
import {responseVotes,type Reply,type ValueRow} from '../../apps/server/practice/preservation.ts';
import {predict} from '../../apps/server/practice/specialists.ts';

const sources=[[701,11,1],[797,10,2],[887,9,1],[997,11,2],[1103,9,1],[1151,10,2],[1201,11,1],[1259,9,2],[1301,10,1],[1361,11,2],[1423,9,1],[1481,10,2],[1531,11,1],[1601,9,2],[1663,10,1],[1723,11,2],[1789,9,1],[1823,10,2],[1877,11,1],[1931,9,2],[1993,11,1],[2027,9,2],[2081,10,1],[2131,11,2],[2213,9,1],[2267,10,2],[2311,11,1],[2411,9,2],[2467,10,1],[2521,11,2],[2609,9,1],[2671,10,2],[2731,11,1],[2801,9,2],[2851,10,1],[2903,11,2]];
const training=sources.slice(0,30).map(r=>r[0]),validation=sources.slice(30).map(r=>r[0]);
const path='docs/ai/preservation-samples.json';
const samples:{values:ValueRow[];replies:Reply[]}={values:[],replies:[]};
if(process.argv.includes('--refit'))Object.assign(samples,JSON.parse(await readFile(path,'utf8')));
else{
  for(const [seed] of sources){
    const rows=JSON.parse(await readFile('.practice-artifacts/preservation/'+seed+'.json','utf8'));
    assert.equal(rows.values.length,8);
    samples.values.push(...rows.values);
    samples.replies.push(...rows.replies);
  }
  await writeFile(path,JSON.stringify(samples)+'\n');
}
const train=samples.values.filter(r=>training.includes(r.seed)),test=samples.values.filter(r=>validation.includes(r.seed));
assert.equal(train.length,240);
assert.equal(test.length,48);
const weights=train[0].x.map(()=>0);
// Non-negative ridge: missing a capability cannot improve its option value.
for(let pass=0;pass<300;pass++)for(let j=0;j<weights.length;j++){
  let xy=0,xx=12;
  for(const r of train){
    const x=r.x[j];
    xy+=x*(r.remaining-predict(weights,r.x)+weights[j]*x);
    xx+=x*x;
  }
  weights[j]=Math.max(0,xy/xx);
}
const mae=(w:number[])=>test.reduce((n,r)=>n+Math.abs(predict(w,r.x)-r.remaining),0)/test.length;
const replies=samples.replies.filter(r=>training.includes(r.seed));
let count=0,known=0,unit=0,within=0,exact=0;
for(const r of samples.replies.filter(r=>validation.includes(r.seed)&&r.positions.length)){
  count++;
  const top=responseVotes(r,replies)[0]?.action;
  if(!top)continue;
  known++;
  if(top.id!==r.action.id)continue;
  unit++;
  if(Math.hypot(top.position.x-r.action.position.x,top.position.y-r.action.position.y)<=2)within++;
  if(contentHash(top)===contentHash(r.action))exact++;
}
const metrics={count,known,unit,within,exact,mae:mae(weights),zero:mae(weights.map(()=>0))};
console.log(weights,metrics);
await writeFile('scripts/practice/preservation-model.json',JSON.stringify({training,validation,weights,replies,metrics,
  hash:contentHash(samples),sources})+'\n');

// Exclude consecutive placements by the same player. Compare to identical
// neighbours and voting rules with distances to placed models switched off.
const alternating=samples.replies.filter((r,i)=>validation.includes(r.seed)&&r.positions.length>0&&
  r.action.id.split('-')[0]!==samples.replies[i-1].action.id.split('-')[0]);
const hits=(spatial:boolean)=>alternating.filter(r=>{
  const choice=responseVotes(spatial?r:{...r,positions:[]},replies)[0];
  return choice&&contentHash(choice.action)===contentHash(r.action);
}).length;
console.log({alternating:alternating.length,spatial:hits(true),withoutPositions:hits(false)});
