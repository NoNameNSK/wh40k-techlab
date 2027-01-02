import {readFile,writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
import {contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {rankPlans,selectArm,type CounterModel} from '../../apps/server/practice/turn-choice.ts';
import {sources,pilot,final} from './fork-cases.ts';
import * as mass from './mass-cases.ts';
import {forecast,replyFeatures} from '../../apps/server/practice/reply-model.ts';
import type {MatchReport} from './consequence-match.ts';

const replyMode=process.argv.includes('--reply');
const pilots=replyMode?mass.pilot:pilot;
const cases=[...pilots,...(replyMode?mass.final:final)];
const variants=replyMode?['replyTurn']:['counterTurn','robustTurn'];
const match='scripts/practice/consequence-match.ts';
async function batch(jobs:(string|number)[][]){
  await Promise.all(Array.from({length:6},async()=>{
    while(jobs.length)await promisify(execFile)(process.execPath,jobs.shift()!.map(String));
  }));
}
if(replyMode&&process.argv.includes('--train')){
  const selected=mass.games.slice(0,93);
  await batch(selected.map(([s,p,l])=>[match,'control',s,p,1,l]));
  await batch(selected.map((_,i)=>['scripts/practice/mass-forks.ts',i]));
  await batch([['scripts/practice/train-reply.ts']]);
}else if(process.argv.includes('--train')){
  await batch(sources.map(([s,p,l])=>[match,'control',s,p,1,l]));
  await batch(sources.map(a=>['scripts/practice/turn-forks.ts',...a]));
  await batch([['scripts/practice/train-turn-choice.ts']]);
}
if(process.argv.includes('--run'))await batch(cases.flatMap(([s,p,l])=>[
  [match,'control',s,p,1,l],...variants.flatMap(v=>[1,2].map(i=>[match,v,s,p,i,l]))]));
const reply:CounterModel|undefined=replyMode?JSON.parse(await readFile('scripts/practice/reply-model.json','utf8')):undefined;
const robust:CounterModel=JSON.parse(await readFile('scripts/practice/turn-choice-robust.json','utf8'));
const original:CounterModel=JSON.parse(await readFile('scripts/practice/turn-choice-model.json','utf8'));
type Row={stage:string;name:string;variant:string;lineup:number;seat:number;points:number[];margin:number;
  delta:number;primary:number;secondary:number;fallback:number;plans:NonNullable<MatchReport['plans']>;
  changes:NonNullable<MatchReport['adjustments']>};
const rows:Row[]=[];
for(const [seed,page,lineup] of cases){
  assert.ok(reply?!reply.seeds.includes(seed):!original.seeds.includes(seed)&&!robust.seeds.includes(seed));
  const load=async(variant:string,seat:number)=>{
    const name=[variant,seed,page,seat].join('-')+(lineup?'-'+lineup:'');
    const {report:r,tape:t}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
    assert.ok(r.name===name&&r.variant===variant&&r.seed===seed&&r.lineup===lineup&&r.seat===seat&&r.page===String(page));
    assert.ok(r.finished&&r.round===5&&r.replay&&!r.illegal&&!r.failure&&r.commands===t.entries.length&&r.digest===t.entries.at(-1)?.digest,name);
    return {r,t};
  };
  const base=await load('control',1);
  for(const seat of [1,2])for(const variant of ['control',...variants]){
    const {r,t}=variant==='control'?base:await load(variant,seat);
    assert.ok(r.first===base.r.first&&r.layout===base.r.layout);
    const changes=r.adjustments??[],plans=r.plans??[];
    if(variant!=='control'){
      const model=reply??(variant==='robustTurn'?robust:original);
      assert.equal(r.chooserHash,contentHash(model));
      assert.deepEqual(plans.map(p=>p.round),[2,3,4]);
      for(const p of plans){
        if(replyMode){
          const prediction=forecast(replyFeatures(p.x,seat,lineup,page),model.reply!);
          assert.equal(p.baseline,prediction.baseline);
          assert.deepEqual(p.rank,prediction.rank);
        }else assert.deepEqual(p.rank,rankPlans(p.x,model.weights!,model.streams));
        assert.equal(p.arm,selectArm(p.rank,variant==='robustTurn'));
      }
    }
    for(const c of changes){
      assert.deepEqual(t.entries[c.version-1].action,c.selected);
      assert.equal(t.entries[c.version-1].actor,seat);
      assert.notEqual(plans.find(p=>p.round===c.round)?.arm,'v5');
      assert.notDeepEqual(c.original,c.selected);
    }
    if(changes.length){
      const i=changes[0].version-1;
      assert.deepEqual(t.entries.slice(0,i),base.t.entries.slice(0,i));
      assert.deepEqual(changes[0].original,base.t.entries[i].action);
    }else assert.equal(r.digest,base.r.digest);
    const total=(category:string)=>t.entries.flatMap(e=>e.vp??[]).filter(v=>v.category===category&&v.player===seat).reduce((n,v)=>n+v.delta,0);
    const margin=r.points[seat-1]-r.points[2-seat];
    rows.push({name:r.name,variant,seat,lineup,stage:pilots.some(a=>a[0]===seed)?'pilot':'final',points:r.points,margin,
      delta:margin-base.r.points[seat-1]+base.r.points[2-seat],primary:total('primary'),secondary:total('secondary'),fallback:r.fallback,changes,plans});
  }
}
const summary=['pilot','final'].flatMap(stage=>['control',...variants].map(variant=>{
  const g=rows.filter(r=>r.stage===stage&&r.variant===variant);
  const sum=(k:'margin'|'primary'|'secondary'|'fallback')=>g.reduce((n,r)=>n+r[k],0);
  return {stage,variant,wins:g.filter(r=>r.margin>0).length,losses:g.filter(r=>r.margin<0).length,draws:g.filter(r=>!r.margin).length,
    margin:sum('margin'),primary:sum('primary'),secondary:sum('secondary'),active:g.flatMap(r=>r.plans).filter(p=>p.arm!=='v5').length,
    changes:g.flatMap(r=>r.changes).length,changed:g.filter(r=>r.changes.length).length,fallback:sum('fallback')};
}));
console.table(summary);
await writeFile(replyMode?'docs/ai/reply-results.json':'docs/ai/fork-results.json',JSON.stringify({summary,rows},null,2)+'\n');
