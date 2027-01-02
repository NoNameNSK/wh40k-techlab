import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {heads,probability,type Signal,type Head} from '../../apps/server/practice/mission-outcome.ts';
import {contentHash} from '../../apps/server/practice/simulator.ts';
import {training,validation} from './outcome-cases.ts';

type Row=Signal&{y:number;version:number;unit:string};
type Game={seed:number;page:number;lineup:number;rows:Row[]};
const cases=[...training,...validation];
const file='docs/ai/outcome-samples.json';
const games:Game[]=process.argv.includes('--refit')?JSON.parse(await readFile(file,'utf8')):
  await Promise.all(cases.map(async ([s])=>JSON.parse(await readFile('.practice-artifacts/outcomes/'+s+'.json','utf8'))));
assert.deepEqual(games.map(g=>[g.seed,g.page,g.lineup]),cases);
assert.equal(new Set(games.map(g=>g.seed)).size,games.length);
if(!process.argv.includes('--refit'))await writeFile(file,'['+games.map(g=>JSON.stringify(g)).join(',\n')+']\n');
const weights={} as Record<Head,number[]>;
const metrics=[];
for(const head of heads){
  const data=(group:Game[])=>group.flatMap(g=>g.rows.filter(r=>r.head===head));
  const train=data(games.slice(0,training.length)),test=data(games.slice(training.length));
  assert.ok(train.length&&test.length);
  const w=Array(train[0].x.length).fill(0) as number[];
  for(const r of [...train,...test])assert.ok(r.x.length===w.length&&r.x.every(Number.isFinite)&&[0,1].includes(r.y));
  const rate=train.reduce((n,r)=>n+r.y,0)/train.length;
  for(let step=0;step<450;step++){
    const grad=w.map((v,i)=>i?2*v:0);
    for(const {x,y} of train){
      const err=probability(w,x)-y;
      for(let i=0;i<w.length;i++)grad[i]+=err*x[i];
    }
    for(let i=0;i<w.length;i++)w[i]-=.6*grad[i]/train.length;
  }
  weights[head]=w;
  for(const subset of [test,...(head==='card'?[test.filter(r=>r.points)]:[])]){
    const brier=(fn:(r:Row)=>number)=>subset.reduce((n,r)=>n+(fn(r)-r.y)**2,0)/subset.length;
    metrics.push({head:subset===test?head:'payable',train:train.length,test:subset.length,actual:subset.reduce((n,r)=>n+r.y,0),
      brier:brier(r=>probability(w,r.x)),constant:brier(()=>rate),...(head==='card'?{immediate:brier(r=>Number(!!r.points))}:{})});
  }
}
console.table(metrics);
await writeFile('scripts/practice/outcome-model.json',JSON.stringify({weights,metrics,seeds:games.map(g=>g.seed),hash:contentHash(games)},null,2)+'\n');
