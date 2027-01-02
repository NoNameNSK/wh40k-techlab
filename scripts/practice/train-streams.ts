import {readFile,writeFile} from 'node:fs/promises';
import {promisify,parseArgs} from 'node:util';
import {execFile} from 'node:child_process';
import assert from 'node:assert/strict';
import {contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {fitStreams,summarizePairs,type Intervention} from '../../apps/server/practice/stream-value.ts';
import {contrasts,estimateEffect,type EffectModel} from '../../apps/server/practice/paired-value.ts';
import type {Example} from './counterfactual.ts';

const {values}=parseArgs({options:{generate:{type:'boolean'},count:{type:'string',default:'3'}}});
const count=Number(values.count);
assert.ok(Number.isInteger(count)&&count>=2&&count<=100);
const fixtures=[[701,11],[797,10],[887,9],[997,11],[1103,9],[1151,10],[1201,11],[1259,9],[1301,10],[1361,11],[1423,9],[1481,10],[1531,11],[1601,9],[1663,10],[1723,11],[1789,9],[1823,10],[1877,11],[1931,9],[1993,11]];
const validation=fixtures.slice(16).map(([seed])=>seed);
if(values.generate){
  const queue=fixtures.slice();
  await Promise.all(Array.from({length:6},async()=>{
    while(queue.length){
      const [seed,page]=queue.shift()!;
      await promisify(execFile)(process.execPath,['scripts/practice/stream-data.ts',String(seed),String(page),String(count)]);
    }
  }));
}
const rows:Intervention[]=[];
const rejected:{seed:number;version:number;replica:number;reason:string}[]=[];
const {stable}:{stable:EffectModel}=JSON.parse(await readFile('scripts/practice/paired-model.json','utf8'));
assert.deepEqual(stable.validation,validation);
assert.deepEqual(stable.training,fixtures.slice(0,16).map(([seed])=>seed));
for(const [seed,page] of fixtures){
  const dir='.practice-artifacts/';
  const {tape,report}=JSON.parse(await readFile(dir+'consequences/control-'+seed+'-'+page+'-1.json','utf8'));
  assert.ok(report.replay&&report.finished&&report.round===5&&!report.failure);
  const group:Example[]=JSON.parse(await readFile(dir+'counterfactual/'+seed+'.json','utf8'));
  assert.ok(group.length>0&&new Set(group.map(x=>x.version)).size===group.length);
  for(const r of group){
    const {row,tape:alt}=JSON.parse(await readFile(dir+'counterfactual/'+seed+'-'+r.version+'.json','utf8'));
    const i=r.version-1;
    assert.deepEqual(r,row);
    assert.equal(r.seed,seed);
    assert.equal(r.before,tape.entries[i-1].digest);
    assert.equal(contentHash(tape.entries.slice(0,i)),contentHash(alt.entries.slice(0,i)));
    assert.deepEqual(tape.entries[i].action,r.original);
    assert.deepEqual(alt.entries[i].action,r.alternative);
    assert.notDeepEqual(r.original,r.alternative);
    assert.equal(r.baseline,report.points[r.seat-1]-report.points[2-r.seat]);
    assert.equal(r.result-r.baseline,r.delta);
    // Stream zero starts at the original game seed; later streams start at the fork.
    const outcomes=[{stream:seed,base:r.baseline,alternative:r.result}];
    for(let replica=1;replica<count;replica++){
      const record=JSON.parse(await readFile(dir+'streams/'+seed+'-'+r.version+'-'+replica+'.json','utf8'));
      assert.equal(record.before,r.before);
      const retries:string[]=record.rejected??[];
      assert.ok(retries.length<5);
      for(const reason of retries)rejected.push({seed,version:r.version,replica,reason});
      assert.equal(record.stream,Number.parseInt(contentHash([seed,r.version,replica,'paired-v1',...(retries.length?[retries.length]:[])]).slice(0,8),16));
      for(const [arm,first] of [[record.base,r.original],[record.alt,r.alternative]]){
        const steps:Tape['entries']=arm.steps;
        assert.ok(steps.length&&steps.at(-1)?.digest);
        assert.equal(steps[0].actor,r.seat);
        assert.deepEqual(steps[0].action,first);
      }
      outcomes.push({stream:record.stream,base:record.base.margin,alternative:record.alt.margin});
    }
    rows.push({seed,version:r.version,kind:r.kind,x:r.x,outcomes});
  }
}
const model=fitStreams(rows,validation);
const samples=rows.map(r=>({...r,...summarizePairs(r.outcomes)}));
const held=samples.filter(r=>validation.includes(r.seed));
// Use only new streams as the evaluation target for both models.
function mae(value?:EffectModel){
  return held.reduce((n,r)=>{
    const future=r.outcomes.slice(1).reduce((sum,p)=>sum+p.alternative-p.base,0)/(count-1);
    const estimate=value?estimateEffect(value,contrasts(r.x)).gain:0;
    return n+Math.abs(future-estimate);
  },0)/held.length;
}
const summary={positions:rows.length,train:rows.length-held.length,held:held.length,pairs:count*rows.length,
  mixed:samples.filter(r=>r.mixed).length,zeroMAE:mae(),singleMAE:mae(stable),streamMAE:mae(model.value)};
console.log(summary);
await writeFile('scripts/practice/stream-model.json',JSON.stringify({model,summary},null,2)+'\n');
await writeFile('docs/ai/stream-samples.json',JSON.stringify({summary,rejected,samples},null,2)+'\n');
