import {readFile,writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
import {contrasts,trainEffects,estimateEffect} from '../../apps/server/practice/paired-value.ts';
import {contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import type {Example} from './counterfactual.ts';

const fixtures=[[701,11],[797,10],[887,9],[997,11],[1103,9],[1151,10],[1201,11],[1259,9],[1301,10],[1361,11],[1423,9],[1481,10],[1531,11],[1601,9],[1663,10],[1723,11],[1789,9],[1823,10],[1877,11],[1931,9],[1993,11]];
const validation=fixtures.slice(16).map(([seed])=>seed);
const dir='.practice-artifacts/counterfactual/';
if(process.argv.includes('--generate')){
  const queue=fixtures.slice();
  await Promise.all(Array.from({length:6},async()=>{
    while(queue.length){
      const [seed,page]=queue.shift()!;
      await promisify(execFile)(process.execPath,['scripts/practice/counterfactual-data.ts',String(seed),String(page)]);
    }
  }));
}
const rows:Example[]=[];
for(const [seed,page] of fixtures){
  const base:Tape=JSON.parse(await readFile('.practice-artifacts/consequences/control-'+seed+'-'+page+'-1.json','utf8')).tape;
  const group:Example[]=JSON.parse(await readFile(dir+seed+'.json','utf8'));
  assert.ok(group.length>0&&new Set(group.map(x=>x.version)).size===group.length);
  for(const r of group){
    const branch:{row:Example;tape:Tape}=JSON.parse(await readFile(dir+seed+'-'+r.version+'.json','utf8'));
    const i=r.version-1;
    assert.equal(r.seed,seed);
    assert.deepEqual(branch.row,r);
    assert.equal(r.before,base.entries[i-1].digest);
    assert.equal(contentHash(base.entries.slice(0,i)),contentHash(branch.tape.entries.slice(0,i)));
    assert.equal(base.entries[i].actor,r.seat);
    assert.equal(branch.tape.entries[i].actor,r.seat);
    assert.deepEqual(base.entries[i].action,r.original);
    assert.deepEqual(branch.tape.entries[i].action,r.alternative);
    assert.notDeepEqual(r.original,r.alternative);
    assert.equal(r.result-r.baseline,r.delta);
    rows.push(r);
  }
}
const model=trainEffects(rows,validation);
const stable=trainEffects(rows.map(r=>({...r,x:contrasts(r.x)})),validation,true);
const examples=rows.map(({seed,seat,version,kind,round,x,delta})=>({
  seed,seat,version,kind,round,x,delta,predicted:estimateEffect(model,x).gain,contrast:estimateEffect(stable,contrasts(x)).gain
}));
function metrics(validationSet:boolean,key:"predicted"|"contrast"="predicted"){
  const group=examples.filter(r=>validation.includes(r.seed)===validationSet);
  const selected=group.filter(r=>key==='predicted'?r.predicted>0:
    r.contrast>=.5&&estimateEffect(stable,contrasts(r.x)).minimum>0);
  return {count:group.length,nullMAE:group.reduce((n,r)=>n+Math.abs(r.delta),0)/group.length,
    mae:group.reduce((n,r)=>n+Math.abs(r.delta-r[key]),0)/group.length,
    selected:selected.length,positive:selected.filter(r=>r.delta>0).length,negative:selected.filter(r=>r.delta<0).length,
    selectedDelta:selected.reduce((n,r)=>n+r.delta,0)};
}
const result={model,stable,train:metrics(false),validation:metrics(true),contrastValidation:metrics(true,"contrast"),examples};
console.log(result.train,result.validation,result.contrastValidation,stable.weights);
await writeFile('scripts/practice/paired-model.json',JSON.stringify(result,null,2)+'\n');
