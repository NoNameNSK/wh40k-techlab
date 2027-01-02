import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {contentHash,PracticeSimulator,type Tape} from '../../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {missionPlan} from '../../apps/server/practice/mission-planning.ts';
import {predict} from '../../apps/server/practice/specialists.ts';
import type {MatchReport} from './consequence-match.ts';

const sources=[[701,11,1],[797,10,2],[887,9,1],[997,11,2],[1103,9,1],[1151,10,2],[1201,11,1],[1259,9,2],[1301,10,1],[1361,11,2],[1423,9,1],[1481,10,2],[1531,11,1],[1601,9,2],[1663,10,1],[1723,11,2],[1789,9,1],[1823,10,2],[1877,11,1],[1931,9,2],[1993,11,1],[2027,9,2],[2081,10,1],[2131,11,2],[2213,9,1],[2267,10,2],[2311,11,1],[2411,9,2],[2467,10,1],[2521,11,2],[2609,9,1],[2671,10,2],[2731,11,1],[2801,9,2],[2851,10,1],[2903,11,2]] as const;
type Row={seed:number;seat:number;page:number;version:number;first:boolean;delta:number;early:number;secondary:number;x:number[]};
const path='docs/ai/mission-samples.json';
const rows:Row[]=[],skipped:number[]=[];
if(process.argv.includes('--refit')){
  const data=JSON.parse(await readFile(path,'utf8'));
  rows.push(...data.rows);skipped.push(...data.skipped);
}else{
  const sc=await loadPracticeScenario();
  for(const [seed,page,seat] of sources){
    const load=async(name:string)=>JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
    const base=await load('control-'+seed+'-'+page+'-1'),alt=await load('explore-'+seed+'-'+page+'-'+seat);
    if(!alt.report.finished){skipped.push(seed);continue;}
    for(const {report:r,tape:t} of [base,alt]){
      assert.ok(r.seed===seed&&r.replay&&r.finished&&r.round===5&&!r.illegal&&!r.failure&&r.digest===t.entries.at(-1)?.digest);
    }
    const i=base.tape.entries.findIndex((e,j)=>e.digest!==alt.tape.entries[j]?.digest);
    if(i<0){skipped.push(seed);continue;}
    assert.equal(contentHash(base.tape.entries.slice(0,i)),contentHash(alt.tape.entries.slice(0,i)));
    const layouts=sc.layouts.filter(l=>l.id===base.report.layout);
    const sim=new PracticeSimulator({...sc.config,layouts},base.tape.initial,seed);
    for(const e of base.tape.entries.slice(0,i))await sim.dispatch(e.actor,e.action,{human:true});
    const results=[];
    for(const {report:r,tape:t} of [base,alt]){
      const e=t.entries[i],branch=sim.fork();
      assert.ok(e.actor===seat&&e.action.type==='deployGrid');
      const step=await branch.dispatch(seat,e.action,{human:true});
      assert.equal(contentHash(step.after),e.digest);
      const plan=missionPlan(branch.observe(seat),seat);
      assert.ok(plan);
      const secondary=(end:number)=>t.entries.flatMap(event=>event.vp??[]).filter(v=>v.player===seat&&v.category==='secondary'&&v.round<=end)
        .reduce((n,v)=>n+v.delta,0);
      results.push({margin:r.points[seat-1]-r.points[2-seat],early:secondary(2),secondary:secondary(5),features:plan.features});
    }
    const [a,b]=results;
    rows.push({seed,page,seat,version:i+1,first:base.report.first===seat,delta:b.margin-a.margin,
      early:b.early-a.early,secondary:b.secondary-a.secondary,x:b.features.map((n,k)=>n-a.features[k])});
  }
  await writeFile(path,JSON.stringify({rows,skipped},null,2)+'\n');
}
// Ridge around conservative opening priors. Preserve monotonicity even
// on small datasets where a few large final score swings dominate.
const prior=[1,1,.5,.3,.3,-1,.4,.6],weights=[...prior];
const train=rows.filter(r=>r.seed<2609),test=rows.filter(r=>r.seed>=2609);
assert.ok(train.length>=16&&test.length>=3);
const target=(r:Row)=>r.early*.5+r.secondary*.25+Math.max(-4,Math.min(4,r.delta*.1));
for(let pass=0;pass<100;pass++){
  for(let j=0;j<weights.length;j++){
    let xy=4*prior[j],xx=4;
    for(const r of train){
      const x=r.x[j];
      xy+=x*(target(r)-predict(weights,r.x)+weights[j]*x);
      xx+=x*x;
    }
    weights[j]=j===5?Math.min(-.1,xy/xx):Math.max(.1,xy/xx);
  }
}
const mae=(w:number[])=>test.reduce((n,r)=>n+Math.abs(predict(w,r.x)-target(r)),0)/test.length;
const model={weights,prior,training:train.map(r=>r.seed),validation:test.map(r=>r.seed),
  mae:mae(weights),priorMAE:mae(prior),zeroMAE:mae(weights.map(()=>0)),sources,skipped,hash:contentHash(rows)};
console.log(weights,train.length,test.length,skipped,model.mae,model.priorMAE,model.zeroMAE);
await writeFile('scripts/practice/mission-model.json',JSON.stringify(model,null,2)+'\n');
