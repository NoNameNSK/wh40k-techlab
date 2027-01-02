import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import type {Snapshot,Seat} from '@techlab/protocol';
import {contentHash,type Action} from '../../apps/server/practice/simulator.ts';
import type {TurnPlan} from '../../apps/server/practice/strategy.ts';
import {adaptivePair,fitSpecialist,predict,tactics,type Specialists,type Trial} from '../../apps/server/practice/specialists.ts';
import {tacticalPair} from './tactical.ts';

const sources=[[701,11],[797,10],[887,9],[997,11],[1103,9],[1151,10],[1201,11],[1259,9],[1301,10],[1361,11],[1423,9],[1481,10],[1531,11],[1601,9],[1663,10],[1723,11],[1789,9],[1823,10],[1877,11],[1931,9],[1993,11],[2027,9],[2081,10],[2131,11],[2213,9],[2267,10],[2311,11],[2411,9],[2467,10],[2521,11],[2609,9],[2671,10],[2731,11],[2801,9],[2851,10],[2903,11],[3001,9],[3061,10],[3121,11],[3203,9],[3251,10],[3301,11],[3371,9],[3449,10],[3491,11],[3541,9],[3613,10],[3671,11]];
const training=sources.slice(0,-6).map(([seed])=>seed),validation=sources.slice(-6).map(([seed])=>seed);
const dir='.practice-artifacts/tactical/';
const teacher=JSON.parse(await readFile('scripts/practice/v5-model.json','utf8')).calibrated;
type Fork={s:Snapshot;seat:Seat;original:Action;alternative:Action;plan:TurnPlan;version:number;seed:number};
async function extract(seed:number){
  const forks:Fork[]=JSON.parse(await readFile(dir+seed+'.json','utf8'));
  const rows:Trial[]=[];
  for(const {s,seat,original,alternative,plan,version,seed:source} of forks){
    assert.equal(seed,source);
    const id=contentHash([s.layout?.id,s.round,s.phase,seat,s.firstPlayer,s.scores,
      s.models?.map(m=>[m.id,m.position,m.wounds,!!m.battleShocked])]);
    const pair=tacticalPair(s,seat,plan,original,alternative,teacher);
    if(!pair?.samples||!pair.x.some(v=>Math.abs(v)>1e-8))continue;
    const {kind,x,samples}=pair;
    const stats=adaptivePair(parseInt(id.slice(0,8),16),samples[0],samples[1]);
    rows.push({seed,version,id,kind,x,...stats});
  }
  await writeFile(dir+seed+'.trials',JSON.stringify(rows));
  console.log(seed,forks.length,rows.length,...tactics.map(t=>rows.filter(r=>r.kind===t).length));
}

if(process.argv[2]==='extract'){
  for(const seed of process.argv.slice(3).map(Number))await extract(seed);
}else{
  const seen=new Set<string>(),rows:Trial[]=[];
  if(process.argv.includes('--refit')){
    rows.push(...JSON.parse(await readFile('docs/ai/tactical-samples.json','utf8')));
  }else for(const [seed] of sources){
    if(!process.argv.includes('--cached'))await extract(seed);
    const trials:Trial[]=JSON.parse(await readFile(dir+seed+'.trials','utf8'));
    let moves=0;
    for(const row of trials.sort((a,b)=>a.id.localeCompare(b.id))){
      assert.equal(row.seed,seed);
      if(seen.has(row.id))continue;
      seen.add(row.id);
      if(row.kind==='reformUnit'&&moves++>=18)continue;
      rows.push(row);
    }
  }
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  assert.ok(rows.every(r=>[...training,...validation].includes(r.seed)&&tactics.includes(r.kind)&&
    [16,32,64,128,256].includes(r.n)&&[r.mean,r.se,...r.x].every(Number.isFinite)));
  const selected=rows.filter(r=>training.includes(r.seed));
  assert.ok(selected.length>=500&&selected.length<=1000,String(selected.length));
  const model:Specialists={training,validation,weights:{reformUnit:[],rollCharge:[],proposeShot:[]}};
  const metrics=tactics.map(kind=>{
    const train=selected.filter(r=>r.kind===kind);
    const test=rows.filter(r=>validation.includes(r.seed)&&r.kind===kind);
    assert.ok(test.length);
    const w=model.weights[kind]=fitSpecialist(train);
    const mae=(weights:number[])=>test.reduce((sum,r)=>sum+Math.abs(predict(weights,r.x)-r.mean),0)/test.length;
    const repeats:Record<number,number>={};
    for(const r of train)repeats[r.n]=(repeats[r.n]??0)+1;
    return {kind,train:train.length,test:test.length,repeats,pairs:train.reduce((n,r)=>n+r.n,0),
      mae:mae(w),zero:mae(w.map(()=>0))};
  });
  console.log(metrics,model.weights);
  await writeFile('scripts/practice/tactical-model.json',JSON.stringify({model,metrics,sources,hash:contentHash(rows)},null,2)+'\n');
  if(!process.argv.includes('--refit'))await writeFile('docs/ai/tactical-samples.json','[\n'+rows.map(r=>JSON.stringify(r)).join(',\n')+'\n]\n');
}
