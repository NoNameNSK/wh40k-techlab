import assert from 'node:assert/strict';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import {contentHash} from '../../apps/server/practice/simulator.ts';
import {arms,inputs} from '../../apps/server/practice/turn-choice.ts';
import {forecast,replyFeatures,type Heads,type ReplyModel} from '../../apps/server/practice/reply-model.ts';
import {styles} from '../../apps/server/practice/full-turn.ts';
import {games} from './mass-cases.ts';
import {more,value,type Outcome} from './mass-budget.ts';

type Row={seed:number;seat:number;lineup:number;page:number;round:number;x:number[];start:string;
  trials:Outcome[][];streams:number[];model:string;values:string};
const read=async(path:string)=>JSON.parse(await readFile(path,'utf8'));
const dir='.practice-artifacts/mass/',file='docs/ai/reply-data.json.gz';
const preview=process.argv.includes('--preview'),refit=process.argv.includes('--refit');
const rows:Row[]=refit?JSON.parse(gunzipSync(await readFile(file)).toString()):
  await Promise.all((await readdir(dir)).filter(n=>n.endsWith('.json')).sort().map(n=>read(dir+n)));
const model=contentHash(await read('scripts/practice/turn-model.json'));
const values=contentHash(await read('scripts/practice/preservation-model.json'));
const seen=new Set<string>(),starts=new Set<string>();
for(const r of rows){
  const key=[r.seed,r.round,r.seat].join('-');
  assert.ok(!seen.has(key)&&!starts.has(r.start),key);
  seen.add(key);starts.add(r.start);
  assert.ok(games.some(([s,p,l])=>r.seed===s&&r.page===p&&r.lineup===l));
  assert.ok(r.model===model&&r.values===values&&r.x.length===inputs.length&&r.x.every(Number.isFinite));
  assert.ok([4,8,12].includes(r.trials.length)&&new Set(r.streams).size===r.trials.length&&r.streams.length===r.trials.length);
  assert.ok(!more(r.trials));
  for(const [i,g] of r.trials.entries()){
    assert.ok(more(r.trials.slice(0,i)));
    assert.equal(r.streams[i],(Math.imul(r.seed,65537)+r.round*101+r.seat*13+Math.imul(i,0x9e3779b9))>>>0);
    assert.deepEqual(g.map(o=>o.arm),arms);
    for(const o of g){
      assert.ok(o.commands>0&&o.actions&&Number.isFinite(value(o))&&Number.isFinite(o.reply)&&o.reply>=0);
      if(!o.changes)assert.equal(o.actions,g[0].actions);
      if(o.actions===g[0].actions)assert.deepEqual([value(o),o.reply],[value(g[0]),g[0].reply]);
    }
  }
}
const held=(r:Row)=>games.slice(0,9).some(([seed])=>seed===r.seed);
const train=rows.filter(r=>!held(r)),test=rows.filter(held);
const mean=(xs:number[])=>xs.reduce((a,b)=>a+b,0)/xs.length;
const features=(r:Row)=>replyFeatures(r.x,r.seat,r.lineup,r.page);
const histogram=(rs:Row[])=>[4,8,12].map(n=>rs.filter(r=>r.trials.length===n).length);
const distribution=(rs:Row[])=>[0,1,2].map(n=>rs.filter(r=>r.lineup===n).length);
console.log('counts',train.length,test.length,histogram(rows),distribution(train));
if(!preview){
  assert.ok(train.length>=500&&train.length<=1000&&test.length>=48);
  assert.ok(distribution(train).every(n=>n>=60)&&distribution(test).every(n=>n>0));
}
if(!train.length||!test.length)process.exit(0);
const matrix=train.map(features);
// Regularize all but the intercept. Each position has unit weight.
function fit(label:(r:Row)=>number,lambda:number){
  const y=train.map(label),w=matrix[0].map(()=>0);
  for(let pass=0;pass<200;pass++)for(let j=0;j<w.length;j++){
    let xy=0,xx=j===0?0:lambda;
    for(let i=0;i<matrix.length;i++){
      const a=matrix[i][j];xx+=a*a;xy+=a*(y[i]+a*w[j]);
    }
    const next=xy/xx;
    for(let i=0;i<matrix.length;i++)y[i]-=matrix[i][j]*(next-w[j]);
    w[j]=next;
  }
  return w;
}
const reply:ReplyModel={baseline:fit(r=>mean(r.trials.map(g=>g[0].reply)),8),before:{} as Heads,extra:{} as Heads};
const actual=(r:Row,i:number)=>mean(r.trials.map(g=>value(g[i])-value(g[0])));
const opponent=(r:Row,i:number)=>mean(r.trials.map(g=>g[i].reply));
for(const style of styles){
  const i=arms.indexOf(style);
  const extra=(r:Row)=>opponent(r,i)-opponent(r,0);
  reply.extra[style]=fit(extra,32);
  reply.before[style]=fit(r=>actual(r,i)+extra(r),32);
}
const constant=mean(train.map(r=>opponent(r,0)));
const audit=test.flatMap(r=>{
  const {rank,baseline}=forecast(features(r),reply);
  return [{style:'v5' as const,reply:baseline,gain:0},...rank].map(p=>{
    const i=arms.indexOf(p.style);
    return {seed:r.seed,round:r.round,seat:r.seat,...p,target:opponent(r,i),effect:actual(r,i)};
  });
});
const plans=audit.filter(a=>a.style!=='v5');
const metrics={train:train.length,test:test.length,distribution:distribution(train),histogram:histogram(rows),
  replyMAE:mean(audit.map(a=>Math.abs(a.reply-a.target))),constantMAE:mean(audit.map(a=>Math.abs(constant-a.target))),
  gainMAE:mean(plans.map(a=>Math.abs(a.gain-a.effect))),zeroMAE:mean(plans.map(a=>Math.abs(a.effect)))};
console.log(metrics);
if(!preview){
  if(!refit)await writeFile(file,gzipSync(JSON.stringify(rows),{level:9}));
  const data={reply,inputs,seeds:[...new Set(rows.map(r=>r.seed))],model,values,metrics,hash:contentHash(rows)};
  await writeFile('scripts/practice/reply-model.json',JSON.stringify(data,null,2)+'\n');
}
