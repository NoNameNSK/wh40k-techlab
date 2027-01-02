import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile} from 'node:fs/promises';
import {contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {unitKey} from '../../apps/server/practice/mission-outcome.ts';
import {utility,type TeamModel} from '../../apps/server/practice/team-position.ts';
import {training,validation} from './outcome-cases.ts';
import type {MatchReport} from './consequence-match.ts';

const pilot=[[8609,9,0],[8633,10,1],[8657,11,2]];
const final=[[8681,10,0],[8705,11,1],[8729,9,2],[8753,11,0],[8777,9,1],[8801,10,2]];
const cases=[...pilot,...final];
const regression=[[8633,10,1,1],[8657,11,2,2]];
const variants=['closing','squad','coordinated'];
async function batch(jobs:(string|number)[][]){
  await Promise.all(Array.from({length:6},async()=>{
    while(jobs.length)await promisify(execFile)(process.execPath,jobs.shift()!.map(String));
  }));
}
if(process.argv.includes('--train')){
  const data=[...training,...validation];
  await batch(data.map(([s,p,l])=>['scripts/practice/consequence-match.ts','control',s,p,1,l]));
  await batch(data.map(a=>['scripts/practice/team-data.ts',...a]));
  await batch([['scripts/practice/train-teams.ts']]);
}
if(process.argv.includes('--run'))await batch(cases.flatMap(([s,p,l])=>variants.flatMap(v=>
  [1,2].map(i=>['scripts/practice/consequence-match.ts',v,s,p,i,l]))));
if(process.argv.includes('--run'))await batch(regression.map(a=>['scripts/practice/consequence-match.ts','linked',...a]));
const model:TeamModel=JSON.parse(await readFile('scripts/practice/team-model.json','utf8'));
type Row={name:string;stage:string;variant:string;lineup:number;seat:number;points:number[];margin:number;
  delta:number;primary:number;secondary:number;tried:number;count:number;fallback:number;
  plan?:NonNullable<MatchReport['teams']>[number];firstChange?:number};
const rows:Row[]=[];
for(const [seed,page,lineup] of cases)for(const seat of [1,2]){
  assert.ok(!model.seeds.includes(seed));
  let control:{report:MatchReport;tape:Tape}|undefined;
  for(const variant of variants){
    const name=[variant,seed,page,seat].join('-')+(lineup?'-'+lineup:'');
    const {report:r,tape:t}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
    assert.ok(r.name===name&&r.variant===variant&&r.seed===seed&&r.lineup===lineup&&r.seat===seat&&r.page===String(page));
    assert.ok(r.finished&&r.round===5&&r.replay&&!r.illegal&&!r.failure&&r.commands===t.entries.length&&r.digest===t.entries.at(-1)?.digest,name);
    if(!control)control={report:r,tape:t};
    const b=control.report;
    assert.ok(r.first===b.first&&r.layout===b.layout&&r.outcomeHash===b.outcomeHash&&r.tradeHash===b.tradeHash);
    if(variant!=='closing')assert.ok(r.teams&&r.teamHash===contentHash(model));
    const traces=r.teams??[],plans=traces.filter(f=>f.accepted);
    assert.ok(plans.length<=1);
    for(const {pair} of traces){
      assert.equal(utility(model.weights,pair.best.x)-utility(model.weights,pair.base.x),pair.gain);
      assert.notEqual(unitKey(pair.best.first.id),unitKey(pair.best.second.id));
    }
    const plan=plans[0];
    const diff=t.entries.findIndex((e,i)=>e.digest!==control!.tape.entries[i]?.digest);
    if(plan){
      const {version,pair,executed,fire}=plan;
      assert.deepEqual(t.entries.slice(0,version-1),control.tape.entries.slice(0,version-1));
      assert.deepEqual(control.tape.entries[version-1].action,pair.base.first);
      assert.deepEqual(t.entries[version-1].action,pair.best.first);
      if(executed){
        assert.equal(executed,version+1);
        assert.deepEqual(t.entries[executed-1].action,pair.best.second);
        assert.equal(t.entries[executed-1].actor,seat);
      }else assert.ok(plan.cancelled);
      if(fire)assert.deepEqual(t.entries[fire.version-1].action,fire.selected);
    }else assert.equal(r.digest,b.digest);
    const total=(category:string)=>t.entries.flatMap(e=>e.vp??[]).filter(v=>v.category===category&&v.player===seat).reduce((n,v)=>n+v.delta,0);
    const margin=r.points[seat-1]-r.points[2-seat];
    rows.push({name,variant,seat,lineup,stage:pilot.some(a=>a[0]===seed)?'pilot':'final',points:r.points,margin,
      delta:margin-b.points[seat-1]+b.points[2-seat],primary:total('primary'),secondary:total('secondary'),
      tried:traces.length,count:traces.reduce((n,t)=>n+t.pair.count,0),fallback:r.fallback,plan,firstChange:diff<0?undefined:diff+1});
  }
}
const summary=['pilot','final'].flatMap(stage=>variants.map(variant=>{
  const g=rows.filter(r=>r.stage===stage&&r.variant===variant);
  const sum=(k:'delta'|'margin'|'primary'|'secondary'|'count'|'fallback')=>g.reduce((n,r)=>n+r[k],0);
  return {stage,variant,wins:g.filter(r=>r.margin>0).length,losses:g.filter(r=>r.margin<0).length,draws:g.filter(r=>!r.margin).length,
    margin:sum('margin'),delta:sum('delta'),primary:sum('primary'),secondary:sum('secondary'),pairs:sum('count'),
    executed:g.filter(r=>r.plan?.executed).length,changed:g.filter(r=>r.firstChange).length,
    fire:g.filter(r=>r.plan?.fire).length,fallback:sum('fallback')};
}));
console.table(summary);
const repeats=[];
for(const [seed,page,seat,lineup] of regression){
  const read=async(v:string)=>JSON.parse(await readFile('.practice-artifacts/consequences/'+[v,seed,page,seat,lineup].join('-')+'.json','utf8')) as {report:MatchReport;tape:Tape};
  const old=await read('coordinated'),{report:r,tape}=await read('linked');
  const previous=old.report.teams?.find(t=>t.accepted),pair=r.teams?.find(t=>t.accepted);
  assert.ok(r.finished&&r.replay&&!r.illegal&&!r.failure&&r.round===5&&r.teamHash===contentHash(model));
  assert.ok(previous?.cancelled&&pair?.executed===previous.version+1);
  assert.deepEqual(old.tape.entries.slice(0,previous.version),tape.entries.slice(0,previous.version));
  assert.deepEqual(tape.entries[previous.version].action,previous.pair.best.second);
  repeats.push({name:r.name,before:old.report.points,after:r.points,interruption:old.tape.entries[previous.version].action.type,
    version:pair.executed,unit:pair.pair.best.second.id});
}
console.table(repeats);
await writeFile('docs/ai/team-results.json',JSON.stringify({summary,rows,repeats},null,2)+'\n');
