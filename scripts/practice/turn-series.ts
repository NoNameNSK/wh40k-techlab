import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {styles} from '../../apps/server/practice/full-turn.ts';
import {training,validation} from './outcome-cases.ts';
import type {MatchReport} from './consequence-match.ts';

const pilot=[[9103,9,0],[9121,10,1],[9139,11,2]];
const final=[[9157,10,0],[9175,11,1],[9193,9,2],[9211,11,0],[9229,9,1],[9265,10,2]];
const variants=['squad','turn','adaptiveTurn'];
const cases=[...pilot,...final];
const policies=(seed:number)=>final.slice(-3).some(a=>a[0]===seed)?[...variants,'selectiveTurn']:variants;
async function batch(jobs:(string|number)[][]){
  await Promise.all(Array.from({length:6},async()=>{
    while(jobs.length)await promisify(execFile)(process.execPath,jobs.shift()!.map(String));
  }));
}
if(process.argv.includes('--train')){
  const source=[...training,...validation];
  await batch(source.map(([s,p,l])=>['scripts/practice/consequence-match.ts','control',s,p,1,l]));
  await batch(source.map(a=>['scripts/practice/team-data.ts',...a,'--turn']));
  await batch([['scripts/practice/train-turn.ts']]);
}
if(process.argv.includes('--run'))await batch(cases.flatMap(([s,p,l])=>policies(s).flatMap(v=>
  [1,2].map(i=>['scripts/practice/consequence-match.ts',v,s,p,i,l]))));
const model=JSON.parse(await readFile('scripts/practice/turn-model.json','utf8'));
const adaptive=JSON.parse(await readFile('scripts/practice/turn-adaptive.json','utf8'));
type Row={name:string;stage:string;variant:string;lineup:number;seat:number;points:number[];margin:number;delta:number;
  primary:number;secondary:number;fallback:number;changes:NonNullable<MatchReport['turnChanges']>;
  revisions:number;reactions:number;evaluated:number[];styles:string[];phases:number[]};
const rows:Row[]=[];
for(const [seed,page,lineup] of cases)for(const seat of [1,2]){
  assert.ok(!model.seeds.includes(seed));
  let control:{report:MatchReport;tape:Tape}|undefined;
  for(const variant of policies(seed)){
    const name=[variant,seed,page,seat].join('-')+(lineup?'-'+lineup:'');
    const {report:r,tape:t}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
    assert.ok(r.name===name&&r.variant===variant&&r.seed===seed&&r.lineup===lineup&&r.seat===seat&&r.page===String(page));
    assert.ok(r.finished&&r.round===5&&r.replay&&!r.illegal&&!r.failure&&r.commands===t.entries.length&&r.digest===t.entries.at(-1)?.digest,name);
    if(!control)control={report:r,tape:t};
    const b=control.report;
    assert.ok(r.first===b.first&&r.layout===b.layout&&r.outcomeHash===b.outcomeHash&&r.teamHash===b.teamHash);
    const changes=r.turnChanges??[],revisions=r.turns??[];
    if(variant==='selectiveTurn')assert.equal(r.generalHash,contentHash(adaptive));
    if(variant!=='squad')assert.ok(r.turnHash===contentHash(variant==='adaptiveTurn'?adaptive:model)&&revisions.length);
    for(const entry of revisions){
      assert.ok(Number.isFinite(entry.forecast));
      if(entry.scenarios)assert.deepEqual(entry.scenarios.map(c=>c.style),styles);
    }
    for(const c of changes){
      assert.deepEqual(t.entries[c.version-1].action,c.selected);
      assert.equal(t.entries[c.version-1].actor,seat);
      assert.notDeepEqual(c.original,c.selected);
    }
    if(changes.length){
      const i=changes[0].version-1;
      assert.deepEqual(t.entries.slice(0,i),control.tape.entries.slice(0,i));
      assert.deepEqual(changes[0].original,control.tape.entries[i].action);
    }else assert.equal(r.digest,b.digest);
    const total=(category:string)=>t.entries.flatMap(e=>e.vp??[]).filter(v=>v.category===category&&v.player===seat).reduce((n,v)=>n+v.delta,0);
    const margin=r.points[seat-1]-r.points[2-seat];
    rows.push({name,variant,seat,lineup,stage:variant==='selectiveTurn'?'repeat':pilot.some(a=>a[0]===seed)?'pilot':'final',points:r.points,margin,
      delta:margin-b.points[seat-1]+b.points[2-seat],primary:total('primary'),secondary:total('secondary'),fallback:r.fallback,
      changes,revisions:revisions.length,reactions:revisions.filter(t=>t.reason==='reaction').length,evaluated:r.turnEvaluated??[],
      styles:revisions.filter(t=>t.scenarios).map(t=>t.style),phases:[...new Set(revisions.map(t=>t.phase))]});
  }
}
const summary=['pilot','final','repeat'].flatMap(stage=>(stage==='repeat'?['selectiveTurn']:variants).map(variant=>{
  const g=rows.filter(r=>r.stage===stage&&r.variant===variant);
  const sum=(k:'delta'|'margin'|'primary'|'secondary'|'revisions'|'reactions'|'fallback')=>g.reduce((n,r)=>n+r[k],0);
  return {stage,variant,wins:g.filter(r=>r.margin>0).length,losses:g.filter(r=>r.margin<0).length,draws:g.filter(r=>!r.margin).length,
    margin:sum('margin'),delta:sum('delta'),primary:sum('primary'),secondary:sum('secondary'),revisions:sum('revisions'),
    reactions:sum('reactions'),changes:g.flatMap(r=>r.changes).length,changed:g.filter(r=>r.changes.length).length,fallback:sum('fallback')};
}));
console.table(summary);
await writeFile('docs/ai/turn-results.json',JSON.stringify({summary,rows},null,2)+'\n');
