import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {fields,utility} from '../../apps/server/practice/team-position.ts';
import {contentHash} from '../../apps/server/practice/simulator.ts';
import {fit,prior} from './fit-position.ts';
import {training,validation} from './outcome-cases.ts';

type Row={seed:number;lineup:number;phase:number;round:number;seat:number;version:number;x:number[];y:number};
const cases=[...training,...validation];
const path='docs/ai/turn-samples.json';
const data:Row[]=[];
if(process.argv.includes('--refit'))data.push(...JSON.parse(await readFile(path,'utf8')));
else{
  for(const [seed,page,lineup] of cases){
    const g=JSON.parse(await readFile('.practice-artifacts/full-turn/'+seed+'.json','utf8'));
    assert.equal(g.format,1);
    assert.deepEqual([g.seed,g.page,g.lineup],[seed,page,lineup]);
    for(const r of g.rows)data.push({...r,seed,lineup});
  }
}
const seeds=cases.map(a=>a[0]);
assert.deepEqual([...new Set(data.map(r=>r.seed))],seeds);
for(const r of data)assert.ok(r.x.length===fields.length&&[...r.x,r.y].every(Number.isFinite)&&r.phase>=0&&r.phase<=4);
const train=data.filter(r=>training.some(a=>a[0]===r.seed));
const pooled=fit(train);
const phases=Array.from({length:5},(_,phase)=>{
  const rows=train.filter(r=>r.phase===phase);
  const test=data.filter(r=>r.phase===phase&&validation.some(a=>a[0]===r.seed));
  assert.ok(rows.length&&test.length);
  const weights=fit(rows);
  const mae=(w:number[])=>test.reduce((n,r)=>n+Math.abs(utility(w,r.x)-r.y),0)/test.length;
  return {phase,train:rows.length,test:test.length,weights,mae:mae(weights),pooled:mae(pooled),prior:mae(prior),zero:mae(prior.map(()=>0))};
});
console.table(phases.map(({weights,...stats})=>stats));
if(!process.argv.includes('--refit'))await writeFile(path,'['+data.map(r=>JSON.stringify(r)).join(',\n')+']\n');
await writeFile('scripts/practice/turn-model.json',JSON.stringify({seeds,fields,phases,hash:contentHash(data)},null,2)+'\n');

const adaptive=phases.map(p=>({
  phase:p.phase,source:p.pooled<p.mae?'pooled':'phase',weights:p.pooled<p.mae?pooled:p.weights
}));
await writeFile('scripts/practice/turn-adaptive.json',JSON.stringify({seeds,fields,phases:adaptive,hash:contentHash(data)},null,2)+'\n');
