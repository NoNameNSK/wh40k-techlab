import {prior,fit} from './fit-position.ts';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {training,validation} from './outcome-cases.ts';
import {formation,fields,utility} from '../../apps/server/practice/team-position.ts';
import {contentHash} from '../../apps/server/practice/simulator.ts';
import type {Snapshot} from '@techlab/protocol';

const file='docs/ai/team-samples.json';
const cases=[...training,...validation];
type Row={seed:number;lineup:number;version:number;x:number[];y:number};
const rows:Row[]=[];
if(process.argv.includes('--refit'))rows.push(...JSON.parse(await readFile(file,'utf8')));
else{
  for(const [seed,page,lineup] of cases){
    const game=JSON.parse(await readFile('.practice-artifacts/teams/'+seed+'.json','utf8'));
    assert.deepEqual([game.seed,game.page,game.lineup],[seed,page,lineup]);
    for(const {s,start,version,y} of game.rows as {s:Snapshot;start:Snapshot;version:number;y:number}[]){
      const {x,roles}=formation(s,s.active,start);
      if(roles.length>=2)rows.push({seed,lineup,version,x,y});
    }
  }
  await writeFile(file,'['+rows.map(r=>JSON.stringify(r)).join(',\n')+']\n');
}
const seeds=cases.map(a=>a[0]);
assert.deepEqual([...new Set(rows.map(r=>r.seed))],seeds);
for(const row of rows)assert.ok(row.x.length===fields.length&&[...row.x,row.y].every(Number.isFinite));
const train=rows.filter(r=>training.some(a=>a[0]===r.seed)),test=rows.filter(r=>validation.some(a=>a[0]===r.seed));
const weights=fit(train);
const mae=(w:number[])=>test.reduce((n,r)=>n+Math.abs(r.y-utility(w,r.x)),0)/test.length;
const metrics={train:train.length,test:test.length,mae:mae(weights),prior:mae(prior),zero:mae(prior.map(()=>0))};
console.log(metrics,weights);
await writeFile('scripts/practice/team-model.json',JSON.stringify({fields,seeds,weights,prior,metrics,hash:contentHash(rows)},null,2)+'\n');
