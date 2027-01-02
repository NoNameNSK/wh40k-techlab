import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {predict} from '../../apps/server/practice/specialists.ts';
import type {MatchReport} from './consequence-match.ts';

const pilot=[[4801,9],[4889,10],[4931,11]];
const final=[[5003,9],[5051,10],[5101,11],[5171,9],[5231,10],[5281,11]];
const fresh=[[5347,9],[5413,10],[5483,11]];
const model=JSON.parse(await readFile('scripts/practice/mission-model.json','utf8'));
const cases=[...pilot,...final,...fresh];
const variants=['mission','prepared'];
const jobs=cases.flatMap(([seed,page])=>['control',...variants].flatMap(variant=>
  (variant==='control'?[1]:[1,2]).map(seat=>[variant,seed,page,seat].join('-'))));
if(process.argv.includes('--run')){
  const queue=jobs.slice();
  await Promise.all(Array.from({length:6},async()=>{
    while(queue.length){
      const name=queue.shift()!;
      await promisify(execFile)(process.execPath,['scripts/practice/consequence-match.ts',...name.split('-')]);
    }
  }));
}

async function load(name:string){
  const {report:r,tape:t}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
  assert.ok(r.name===name&&r.finished&&r.round===5&&r.replay&&!r.illegal&&!r.failure&&r.commands===t.entries.length&&
    r.digest===t.entries.at(-1)?.digest&&[r.variant,r.seed,r.page,r.seat].join('-')===name,name);
  return {r,t};
}
function stats(t:Tape,seat:number){
  const awards=t.entries.flatMap(e=>e.vp??[]).filter(v=>v.player===seat);
  const points=(category:string,end=5)=>awards.filter(v=>v.category===category&&v.round<=end).reduce((n,v)=>n+v.delta,0);
  const cards:Record<string,number>={};
  for(const a of awards)if(a.category==='secondary'&&a.source)cards[a.source]=(cards[a.source]??0)+a.delta;
  return {cards,primary:points('primary'),secondary:points('secondary'),early:points('secondary',2)};
}
type Row={name:string;variant:string;phase:string;seat:number;first:boolean;points:number[];baseline:number[];
  margin:number;delta:number;actual:ReturnType<typeof stats>;control:ReturnType<typeof stats>;
  early:number;secondary:number;primary:number;fallback:number;commands:number;openings:NonNullable<MatchReport['openings']>;
  moves:NonNullable<MatchReport['assignments']>;plans:number};
const rows:Row[]=[];
for(const [seed,page] of cases){
  assert.ok(!model.sources.some(([id]:number[])=>seed===id));
  const base=await load('control-'+seed+'-'+page+'-1');
  for(const variant of variants)for(const seat of [1,2]){
    const {r,t}=await load([variant,seed,page,seat].join('-'));
    assert.equal(r.modelHash,contentHash(model));
    assert.ok(r.first===base.r.first&&r.layout===base.r.layout&&r.openings?.length);
    const openings=r.openings.filter(o=>o.changed);
    assert.ok(openings.length<=1);
    for(const o of r.openings){
      assert.equal(o.gain,predict(model.weights,o.features)-predict(model.weights,o.base));
      const e=t.entries[o.version-1];
      assert.ok(e.actor===seat&&e.action.type==='deployGrid');
      assert.deepEqual(e.action.position,o.changed?o.selected:o.original);
    }
    const assignments=r.assignments??[],moves=assignments.filter(m=>m.changed);
    for(const m of assignments){
      assert.equal(m.assignments.length,m.cards.length);
      assert.equal(new Set(m.assignments.flat()).size,m.assignments.flat().length);
      assert.ok(!m.changed||m.projected>m.score);
    }
    const index=(openings[0]?.version??moves[0]?.version??t.entries.length+1)-1;
    assert.equal(contentHash(t.entries.slice(0,index)),contentHash(base.t.entries.slice(0,index)),r.name);
    if(index===t.entries.length)assert.equal(r.digest,base.r.digest);
    else assert.notDeepEqual(t.entries[index].action,base.t.entries[index].action);
    const margin=(p:number[])=>p[seat-1]-p[2-seat];
    const actual=stats(t,seat),control=stats(base.t,seat);
    rows.push({name:r.name,variant,phase:pilot.some(([n])=>n===seed)?'pilot':fresh.some(([n])=>n===seed)?'fresh':'final',seat,first:r.first===seat,
      points:r.points,baseline:base.r.points,margin:margin(r.points),delta:margin(r.points)-margin(base.r.points),
      actual,control,early:actual.early-control.early,secondary:actual.secondary-control.secondary,primary:actual.primary-control.primary,
      fallback:r.fallback,commands:r.commands,openings:r.openings,moves,plans:assignments.length});
  }
}
const summary=['pilot','final','fresh'].flatMap(phase=>variants.map(variant=>{
  const group=rows.filter(r=>r.variant===variant&&r.phase===phase);
  const sum=(key:'delta'|'early'|'primary'|'secondary')=>group.reduce((n,r)=>n+r[key],0);
  return {phase,variant,games:group.length,wins:group.filter(r=>r.margin>0).length,draws:group.filter(r=>!r.margin).length,
    losses:group.filter(r=>r.margin<0).length,deploy:group.filter(r=>r.openings.some(a=>a.changed)).length,
    moves:group.reduce((n,r)=>n+r.moves.length,0),delta:sum('delta'),primary:sum('primary'),secondary:sum('secondary'),early:sum('early')};
}));
if(process.argv.includes('--json'))console.log(JSON.stringify({summary,rows},null,2));
else console.table(summary);
