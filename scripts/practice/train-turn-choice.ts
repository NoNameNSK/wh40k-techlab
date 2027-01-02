import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {styles} from '../../apps/server/practice/full-turn.ts';
import {arms,inputs,rankPlans,selectArm,type Arm,type StrategyWeights} from '../../apps/server/practice/turn-choice.ts';
import {contentHash} from '../../apps/server/practice/simulator.ts';
import {utility} from '../../apps/server/practice/team-position.ts';
import {sources} from './fork-cases.ts';
import {validation} from './outcome-cases.ts';

type Result={arm:Arm;stream:number;delta:number;resources:number;flags:number;commands:number;actions:string;end:string};
type Row={seed:number;page:number;lineup:number;round:number;seat:number;x:number[];trials:Result[][];model:string;values:string};
const read=async(path:string)=>JSON.parse(await readFile(path,'utf8'));
const file='docs/ai/fork-training.json';
const rows:Row[]=process.argv.includes('--refit')?await read(file):
  await Promise.all(sources.map(([s,,,r,i])=>read('.practice-artifacts/turn-forks/'+[s,r,i].join('-')+'.json')));
assert.deepEqual(rows.map(r=>[r.seed,r.page,r.lineup,r.round,r.seat]),sources);
const seeds=rows.map(r=>r.seed);
assert.equal(new Set(seeds).size,seeds.length);
const model=contentHash(await read('scripts/practice/turn-model.json'));
const values=contentHash(await read('scripts/practice/preservation-model.json'));
for(const r of rows){
  assert.ok(r.model===model&&r.values===values&&r.x.length===inputs.length&&r.x.every(Number.isFinite));
  assert.ok(r.trials.length>=2&&new Set(r.trials.map(t=>t[0].stream)).size===r.trials.length);
  for(const trial of r.trials){
    assert.deepEqual(trial.map(t=>t.arm),arms);
    for(const t of trial)assert.ok(t.stream===trial[0].stream&&t.commands>0&&t.end&&t.actions&&
      [t.delta,t.resources,t.flags].every(Number.isFinite));
  }
}
const held=(r:Row)=>validation.some(a=>a[0]===r.seed);
const train=rows.filter(r=>!held(r)),test=rows.filter(held);
assert.ok(train.length&&test.length);
const value=(t:Result)=>t.delta+1.5*t.resources+t.flags;
const effect=(row:Row,arm:Arm,groups=row.trials)=>groups.reduce((n,t)=>{
  const paired=value(t[arms.indexOf(arm)])-value(t[0]);
  return n+Math.min(15,Math.max(-15,paired));
},0)/groups.length;
function fit(stream?:number){
  const weights={} as StrategyWeights;
  // Each start has one vote, regardless of the number of dice streams.
  for(const style of styles){
    const w=inputs.map(()=>0) as number[];
    for(let pass=0;pass<100;pass++)for(let j=0;j<w.length;j++){
      let xx=12,xy=0;
      for(const r of train){
        xx+=r.x[j]**2;
        xy+=r.x[j]*(effect(r,style,stream===undefined?r.trials:[r.trials[stream]])-utility(w,r.x)+w[j]*r.x[j]);
      }
      w[j]=xy/xx;
    }
    weights[style]=w;
  }
  return weights;
}
const weights=fit();
const streamCount=train[0].trials.length;
assert.ok(train.every(r=>r.trials.length===streamCount));
for(const robust of [false,true]){
  const streams=robust?Array.from({length:streamCount},(_,i)=>fit(i)):undefined;
  const audit=test.map(r=>{
    const rank=rankPlans(r.x,weights,streams);
    const choice=selectArm(rank,robust);
    return {seed:r.seed,choice,predicted:choice==='v5'?0:rank[0].gain,effect:effect(r,choice),
      best:Math.max(...arms.map(a=>effect(r,a)))};
  });
  const errors=test.flatMap(r=>rankPlans(r.x,weights,streams).map(t=>({actual:effect(r,t.style),predicted:t.gain})));
  const mae=(zero:boolean)=>errors.reduce((n,e)=>n+Math.abs(e.actual-(zero?0:e.predicted)),0)/errors.length;
  const metrics={train:train.length,test:test.length,mae:mae(false),zero:mae(true),audit};
  console.log(metrics);
  if(!robust&&!process.argv.includes('--refit'))await writeFile(file,'['+rows.map(r=>JSON.stringify(r)).join(',\n')+']\n');
  await writeFile(robust?'scripts/practice/turn-choice-robust.json':'scripts/practice/turn-choice-model.json',JSON.stringify({streams,weights,inputs,seeds,model,values,metrics,hash:contentHash(rows)},null,2)+'\n');
}
