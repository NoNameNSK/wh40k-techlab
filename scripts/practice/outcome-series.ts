import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {acceptOutcome} from '../../apps/server/practice/mission-outcome.ts';
import {contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import type {MatchReport} from './consequence-match.ts';
import {training,validation,pilot,final} from './outcome-cases.ts';


const variants=['exchange','forecast','verified'];
const cases=[...pilot,...final];
async function batch(jobs:(string|number)[][]){
  await Promise.all(Array.from({length:6},async()=>{
    while(jobs.length){
      const job=jobs.shift()!;
      await promisify(execFile)(process.execPath,job.map(String));
    }
  }));
}
if(process.argv.includes('--train')){
  const data=[...training,...validation];
  await batch(data.map(([s,p,l])=>['scripts/practice/consequence-match.ts','control',s,p,1,l]));
  await batch(data.map(a=>['scripts/practice/outcome-data.ts',...a]));
  await batch([['scripts/practice/train-outcomes.ts']]);
  process.exit(0);
}
const model=JSON.parse(await readFile('scripts/practice/outcome-model.json','utf8'));
if(process.argv.includes('--run'))await batch(cases.flatMap(([s,p,l])=>variants.flatMap(v=>
  [1,2].map(i=>['scripts/practice/consequence-match.ts',v,s,p,i,l]))));
const rows:{name:string;variant:string;stage:string;lineup:number;seat:number;first:boolean;points:number[];
  margin:number;delta:number;primary:number;secondary:number;fallback:number;corrections?:number[];
  count:number;changed:NonNullable<MatchReport['forecasts']>}[]=[];
for(const [seed,page,lineup] of cases)for(const seat of [1,2]){
  assert.ok(!model.seeds.includes(seed));
  let base:{report:MatchReport;tape:Tape}|undefined;
  for(const variant of variants){
    const name=[variant,seed,page,seat].join('-')+(lineup?'-'+lineup:'');
    const {report:r,tape:t}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
    assert.ok(r.name===name&&r.variant===variant&&r.lineup===lineup&&r.seat===seat&&r.seed===seed&&r.page===String(page));
    assert.ok(r.finished&&r.round===5&&r.replay&&!r.illegal&&!r.failure&&r.digest===t.entries.at(-1)?.digest&&r.commands===t.entries.length);
    if(!base)base={report:r,tape:t};
    assert.ok(r.first===base.report.first&&r.layout===base.report.layout&&r.tradeHash===base.report.tradeHash);
    if(variant!=='exchange')assert.equal(r.outcomeHash,contentHash(model));
    const decisions=r.forecasts??[];
    const changed=decisions.filter(f=>f.changed);
    assert.ok(changed.length<=1);
    for(const f of decisions){
      assert.deepEqual(t.entries[f.version-1].action,f.selected);
      assert.equal(t.entries[f.version-1].actor,seat);
      assert.equal(f.best.score-f.base.score,f.gain);
      assert.equal(f.changed,acceptOutcome(f.gain,f.best.secondary-f.base.secondary,!!f.protectedAttack));
    }
    const first=Math.min(changed[0]?.version??Infinity,...r.correctedMoves??[]);
    if(Number.isFinite(first)){
      assert.equal(contentHash(t.entries.slice(0,first-1)),contentHash(base.tape.entries.slice(0,first-1)));
      if(first===changed[0]?.version)assert.deepEqual(changed[0].original,base.tape.entries[first-1].action);
    }else assert.equal(r.digest,base.report.digest);
    const margin=r.points[seat-1]-r.points[2-seat];
    const score=(category:string)=>t.entries.flatMap(e=>e.vp??[]).filter(v=>v.player===seat&&v.category===category).reduce((n,v)=>n+v.delta,0);
    rows.push({name,variant,stage:pilot.some(a=>a[0]===seed)?'pilot':'final',lineup,seat,first:r.first===seat,
      points:r.points,margin,delta:margin-base.report.points[seat-1]+base.report.points[2-seat],
      primary:score('primary'),secondary:score('secondary'),fallback:r.fallback,corrections:r.correctedMoves,
      count:decisions.length,changed});
  }
}
const summary=['pilot','final'].flatMap(stage=>variants.map(variant=>{
  const group=rows.filter(r=>r.stage===stage&&r.variant===variant);
  const sum=(k:'margin'|'delta'|'primary'|'secondary'|'count'|'fallback')=>group.reduce((n,r)=>n+r[k],0);
  return {stage,variant,wins:group.filter(r=>r.margin>0).length,draws:group.filter(r=>!r.margin).length,
    losses:group.filter(r=>r.margin<0).length,margin:sum('margin'),delta:sum('delta'),primary:sum('primary'),
    secondary:sum('secondary'),count:sum('count'),changed:group.filter(r=>r.changed.length).length,fallback:sum('fallback')};
}));
console.table(summary);
await writeFile('docs/ai/outcome-results.json',JSON.stringify({summary,rows},null,2)+'\n');

if(process.argv.includes('--closing')){
  const checks=[];
  const jobs=final.slice(-3).flatMap(([s,p,l])=>[1,2].map(i=>['scripts/practice/consequence-match.ts','closing',s,p,i,l]));
  if(process.argv.includes('--run'))await batch(jobs);
  for(const [,,seed,page,seat,lineup] of jobs){
    const read=async(v:string)=>JSON.parse(await readFile('.practice-artifacts/consequences/'+[v,seed,page,seat].join('-')+
      (lineup?'-'+lineup:'')+'.json','utf8')) as {report:MatchReport;tape:Tape};
    const old=await read('verified'),{report:r,tape}=await read('closing');
    assert.ok(r.finished&&r.round===5&&r.replay&&!r.illegal&&!r.failure&&r.outcomeHash===contentHash(model));
    const veto=r.forecasts?.find(f=>f.primaryDelta!==undefined&&!f.changed);
    if(veto){
      assert.equal(veto.round,5);
      assert.deepEqual(tape.entries.slice(0,veto.version-1),old.tape.entries.slice(0,veto.version-1));
      assert.deepEqual(tape.entries[veto.version-1].action,veto.original);
    }else assert.equal(old.report.digest,r.digest);
    checks.push({name:r.name,previous:old.report.points,points:r.points,veto});
  }
  assert.ok(checks.some(c=>c.name==='closing-8255-9-1-1'&&c.veto?.version===262));
  await writeFile('docs/ai/outcome-closing.json',JSON.stringify(checks,null,2)+'\n');
}
