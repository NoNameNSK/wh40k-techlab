import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {PracticeSimulator,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import type {MatchReport} from './consequence-match.ts';
import type {Example} from './counterfactual.ts';

const [seed,page]=process.argv.slice(2).map(Number);
const sc=await loadPracticeScenario();
const load=async(name:string)=>{
  const {report:r,tape:t}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
  assert.ok(r.name===name&&r.finished&&r.replay&&!r.failure&&!r.illegal&&r.round===5);
  return {r,t};
};
const rows=[];
const setup=(t:Tape,r:MatchReport)=>new PracticeSimulator({...sc.config,layouts:sc.layouts.filter(l=>l.id===r.layout)},t.initial,seed);
if(seed<2000){
  const {t,r}=await load('control-'+seed+'-'+page+'-1');
  const sim=setup(t,r);
  const forks:Example[]=JSON.parse(await readFile('.practice-artifacts/counterfactual/'+seed+'.json','utf8'));
  const {samples}=JSON.parse(await readFile('docs/ai/stream-samples.json','utf8'));
  for(const e of t.entries){
    const fork=forks.find(f=>f.version===sim.version);
    if(fork){
      assert.equal(fork.before,contentHash(sim.snapshot()));
      assert.deepEqual(fork.original,e.action);
      const sample=samples.find((a:Example)=>a.seed===seed&&a.version===sim.version);
      assert.equal(sample.outcomes[0].alternative-sample.outcomes[0].base,fork.delta);
      const {version,seat,original,alternative}=fork;
      assert.equal(e.actor,seat);
      await sim.fork().dispatch(seat,alternative);
      rows.push({seed,version,seat,original,alternative,s:sim.observe(seat),outcomes:sample.outcomes});
    }
    const event=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
    assert.equal(contentHash(event.after),e.digest);
    if(rows.length===forks.length)break;
  }
  assert.equal(rows.length,forks.length);
}else{
  const seen=new Set<string>();
  for(const seat of [1,2] as const){
    const suffix='-'+seed+'-'+page+'-'+seat;
    const {t,r}=await load('mission'+suffix);
    for(const variant of ['steward',seed<6100?'anticipate':'sentinel']){
      const alt=await load(variant+suffix);
      const i=t.entries.findIndex((e,j)=>e.digest!==alt.t.entries[j]?.digest);
      if(i<0)continue;
      const original=t.entries[i].action,alternative=alt.t.entries[i].action;
      if(original.type!=='reformUnit'||alternative.type!=='reformUnit'||original.id!==alternative.id)continue;
      const key=contentHash([i,seat,alternative]);
      if(seen.has(key))continue;
      seen.add(key);
      assert.equal(t.entries[i].actor,seat);
      assert.deepEqual(t.entries.slice(0,i),alt.t.entries.slice(0,i));
      const sim=setup(t,r);
      for(const e of t.entries.slice(0,i))await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
      assert.equal(contentHash(sim.snapshot()),t.entries[i-1].digest);
      const margin=(p:number[])=>p[seat-1]-p[2-seat];
      rows.push({seed,version:i+1,seat,original,alternative,s:sim.observe(seat),
        outcomes:[{stream:seed,base:margin(r.points),alternative:margin(alt.r.points)}]});
    }
  }
}
await mkdir('.practice-artifacts/trades',{recursive:true});
await writeFile('.practice-artifacts/trades/'+seed+'.json',JSON.stringify(rows));
console.log(seed,rows.length);
